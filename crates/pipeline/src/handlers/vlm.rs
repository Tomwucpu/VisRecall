//! `vlm` handler（stage 二）：VLM/文本 Provider 增强 → 写 insights → 自动标签 → 重建索引。
//!
//! 关键语义：
//! - **同一 content_hash 复用**：同画面二次捕获且已有完整 AI 结果（`ready` + `vlm`）不再调模型；
//! - **自动标签过滤 `tag_suppressions`**：用户删过的自动标签不得回贴；
//! - **开关关闭回退**：任务排队期间若用户关闭云端开关，执行前重检并置 `unparsed`（未 AI 解析）；
//! - **来源离线 / 配置错误 / 熔断 / 终态失败**：均置 `failed`（解析失败），配置类错误触发熔断，
//!   队列中后续任务不再发请求直接置 `failed`，可重试错误在退避期间保持 `parsing`（待解析）；
//! - **revision**：`bump_revision` 与入队 `index` 同事务（design §7.6）。

use visrecall_domain::insight::{Insight, SummarySource};
use visrecall_domain::providers::VisionInsight;
use visrecall_domain::{now_millis, AppError, ItemKind, ItemStatus};

use crate::handlers::{read_original_bytes, read_original_text};
use crate::worker::{JobCtx, JobHandler};
use crate::PRIORITY_NEW;

/// stage 二：云端增强。
#[derive(Debug, Default, Clone, Copy)]
pub struct VlmHandler;

impl JobHandler for VlmHandler {
    fn stage(&self) -> &'static str {
        crate::STAGE_VLM
    }

    fn run(&self, ctx: &JobCtx<'_>) -> Result<(), AppError> {
        let item = ctx
            .library
            .get_item(ctx.item_id())?
            .ok_or(AppError::NotFound)?;

        // 链接设计上不走云端：直接收口为 ready。
        if item.kind == ItemKind::Link {
            if item.status == ItemStatus::Parsing {
                ctx.library
                    .update_status(&item.id, ItemStatus::Ready, None)?;
                ctx.events.item_status_changed(&item.id);
            }
            return Ok(());
        }

        // 执行前重新校验开关：任务排队期间用户可能已关闭云端开关 → 置为「未 AI 解析」。
        if !ctx.library.cloud_switch_enabled(item.kind) {
            tracing::debug!(
                item = %item.id,
                "cloud switch disabled while queued; marking unparsed"
            );
            if item.status == ItemStatus::Parsing {
                ctx.library
                    .update_status(&item.id, ItemStatus::Unparsed, None)?;
                ctx.events.item_status_changed(&item.id);
            }
            return Ok(());
        }

        // 外部引用来源离线：按解析失败落盘，由详情页按 `source_offline` 展示原因。
        if !ctx.library.cloud_source_available(&item.id)? {
            tracing::warn!(
                item = %item.id,
                "external reference source offline; marking failed"
            );
            mark_failed(ctx, &item.id);
            return Err(AppError::FileMissing("source_offline".into()));
        }

        let now = now_millis();
        let mut insight = ctx
            .library
            .insight_get(&item.id)?
            .unwrap_or_else(|| Insight::empty(&item.id, now));

        // 1) content_hash 复用：同画面的另一条素材已有完整 AI 解析（ready + vlm）→ 拷贝字段、跳过模型调用
        let mut tags: Vec<String> = Vec::new();
        let mut reused = false;
        if let Some(other) = ctx
            .library
            .insight_by_content_hash(&item.content_hash, &item.id)?
        {
            if other.summary_source == SummarySource::Vlm {
                copy_model_fields(&mut insight, &other);
                tags = ctx
                    .library
                    .tags_for_item(&other.item_id)?
                    .into_iter()
                    .map(|tag| tag.tag.name)
                    .collect();
                reused = true;
                tracing::info!(
                    item = %item.id,
                    reused_from = %other.item_id,
                    "reusing insight from identical content hash"
                );
            }
        }

        if !reused {
            // 2) 配置类错误熔断：已熔断时不再发请求也不读盘，直接标解析失败。
            if let Some(reason) = ctx.deps.cloud_breaker.tripped_reason() {
                mark_failed(ctx, &item.id);
                tracing::debug!(
                    item = %item.id,
                    %reason,
                    "vlm circuit breaker open; marking item failed without request"
                );
                return Err(AppError::ProviderConfig(reason));
            }

            // 3) 开关已开但未配置可用模型：立即熔断并标失败，避免读盘或静默标正常。
            if let Some(reason) = provider_unavailable_reason(ctx, &item) {
                ctx.deps.cloud_breaker.trip(reason.clone());
                mark_failed(ctx, &item.id);
                tracing::warn!(
                    item = %item.id,
                    %reason,
                    "cloud provider unavailable; circuit tripped and item marked failed"
                );
                return Err(AppError::ProviderConfig(reason));
            }

            let analyzed: Result<(VisionInsight, String), AppError> = match item.kind {
                ItemKind::Image => read_original_bytes(ctx.library, &item).and_then(|png| {
                    ctx.deps
                        .runtime
                        .block_on(ctx.deps.vision.analyze(&png))
                        .map(|result| (result, ctx.deps.vision.id().to_string()))
                }),
                ItemKind::Text => read_original_text(ctx.library, &item).and_then(|text| {
                    ctx.deps
                        .runtime
                        .block_on(ctx.deps.text.summarize(&text))
                        .map(|result| {
                            (
                                VisionInsight {
                                    summary: result.summary,
                                    tags: result.tags,
                                    confidence: result.confidence,
                                    ..VisionInsight::default()
                                },
                                ctx.deps.text.id().to_string(),
                            )
                        })
                }),
                ItemKind::Link => unreachable!("links return before cloud call"),
            };

            match analyzed {
                Ok((result, provider)) => {
                    apply_model_result(&mut insight, &result, &provider, now);
                    tags = result.tags;
                }
                Err(err) => {
                    if err.is_config_error() {
                        let reason = match &err {
                            AppError::ProviderConfig(msg) => msg.clone(),
                            other => other.to_string(),
                        };
                        ctx.deps.cloud_breaker.trip(reason);
                    }
                    // 配置错误、文件缺失或最后一次尝试：素材进 failed；其余可重试错误保持 parsing（待解析）。
                    let terminal = err.is_config_error()
                        || matches!(err, AppError::FileMissing(_))
                        || ctx.is_final_attempt();
                    if terminal {
                        mark_failed(ctx, &item.id);
                        tracing::warn!(
                            item = %item.id,
                            attempts = ctx.attempts(),
                            %err,
                            "vlm failed terminally; item marked failed"
                        );
                    }
                    return Err(err);
                }
            }
        }

        insight.updated_at = now;
        ctx.library.insight_upsert(&insight)?;

        // 自动标签（origin='auto'，过滤 suppressions，同名复用）
        for tag in &tags {
            match ctx.library.tag_add_auto(&item.id, tag) {
                Ok(Some(name)) => tracing::debug!(item = %item.id, tag = %name, "auto tag added"),
                Ok(None) => tracing::debug!(item = %item.id, tag = %tag, "auto tag suppressed"),
                Err(err) => tracing::warn!(item = %item.id, tag = %tag, %err, "auto tag failed"),
            }
        }

        // revision + 入队 index 必须同事务（否则崩溃会留下「revision 变了但没任务」）
        ctx.library
            .bump_revision_and_enqueue(&item.id, crate::STAGE_INDEX, PRIORITY_NEW)?;
        ctx.library
            .update_status(&item.id, ItemStatus::Ready, None)?;
        ctx.events.item_enriched(&item.id);
        Ok(())
    }
}

fn mark_failed(ctx: &JobCtx<'_>, item_id: &str) {
    if let Err(update_err) = ctx
        .library
        .update_status(item_id, ItemStatus::Failed, None)
    {
        tracing::warn!(%update_err, item = item_id, "mark item failed error");
    }
    ctx.events.item_status_changed(item_id);
}

/// 若对应 Provider 不可用，返回配置失败原因；可用返回 `None`。
fn provider_unavailable_reason(ctx: &JobCtx<'_>, item: &visrecall_domain::Item) -> Option<String> {
    match item.kind {
        ItemKind::Image => ctx.deps.vision.unavailable_reason(),
        ItemKind::Text => ctx.deps.text.unavailable_reason(),
        ItemKind::Link => None,
    }
}

/// 把模型结果写进 insight（保留已有 OCR 字段）。
///
/// 用户手工编辑过摘要（`summary_user_edited`）时只更新结构化属性，不覆盖摘要与来源。
fn apply_model_result(insight: &mut Insight, result: &VisionInsight, provider: &str, now: i64) {
    if !insight.summary_user_edited {
        insight.summary = Some(result.summary.trim().to_string());
        insight.summary_source = SummarySource::Vlm;
    }
    insight.content_type = result.content_type.clone();
    insight.primary_color = result.primary_color.clone();
    insight.chart_type = result.chart_type.clone();
    insight.ui_type = result.ui_type.clone();
    insight.entities = result.entities.clone();
    insight.latex = result.latex.clone();
    insight.has_formula = result.has_formula;
    insight.model_provider = Some(provider.to_string());
    insight.confidence = result.confidence;
    insight.updated_at = now;
}

/// content_hash 复用时拷贝模型字段（不动本素材自己的 OCR 文本、不覆盖人工摘要）。
fn copy_model_fields(insight: &mut Insight, other: &Insight) {
    if !insight.summary_user_edited {
        insight.summary = other.summary.clone();
        insight.summary_source = other.summary_source;
    }
    insight.content_type = other.content_type.clone();
    insight.primary_color = other.primary_color.clone();
    insight.chart_type = other.chart_type.clone();
    insight.ui_type = other.ui_type.clone();
    insight.entities = other.entities.clone();
    insight.latex = other.latex.clone();
    insight.has_formula = other.has_formula;
    insight.model_provider = other.model_provider.clone();
    insight.model_name = other.model_name.clone();
    insight.confidence = other.confidence;
}
