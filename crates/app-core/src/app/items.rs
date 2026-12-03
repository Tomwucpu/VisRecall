//! 素材用例的编排：读取详情、保存编辑、管理标签、删除、重解析和复制原文。

use visrecall_domain::tag::ItemTag;
use visrecall_domain::{AppError, ItemKind};

use super::AppCore;
use crate::detail::{load_detail, ItemDetail};
use crate::events::{
    AppEvent, ContentEvent, ItemEvent, ItemUpdatedEvent, ItemsDeletedEvent, MAX_DELETED_EVENT_IDS,
};

impl AppCore {
    /// 详情聚合（素材本体 + 原文/原图 URL + 标签）。
    pub fn detail(&self, id: &str) -> Result<ItemDetail, AppError> {
        load_detail(self.library_required()?, id)
    }

    /// 保存备注；成功后只发 `item_note_updated`，不惊动列表。
    pub fn set_note(&self, id: &str, text: &str) -> Result<(), AppError> {
        self.library_required()?.set_note(id, text)?;
        self.sink
            .emit(AppEvent::ItemNoteUpdated(ItemEvent { id: id.to_string() }));
        Ok(())
    }

    /// 保存用户编辑的 AI 描述；成功发 `item_content_updated { field: "summary" }`。
    pub fn set_summary(&self, id: &str, text: &str) -> Result<(), AppError> {
        self.library_required()?.set_summary(id, text)?;
        self.emit_content_updated(id, "summary");
        Ok(())
    }

    /// 保存用户编辑的 OCR 文本；成功发 `item_content_updated { field: "ocrText" }`。
    pub fn set_ocr_text(&self, id: &str, text: &str) -> Result<(), AppError> {
        self.library_required()?.set_ocr_text(id, text)?;
        self.emit_content_updated(id, "ocrText");
        Ok(())
    }

    /// 保存文本素材正文；成功发 `item_content_updated { field: "bodyText" }`。
    pub fn set_body_text(&self, id: &str, text: &str) -> Result<(), AppError> {
        self.library_required()?.set_body_text(id, text)?;
        self.emit_content_updated(id, "bodyText");
        Ok(())
    }

    fn emit_content_updated(&self, id: &str, field: &str) {
        self.sink.emit(AppEvent::ItemContentUpdated(ContentEvent {
            id: id.to_string(),
            field: field.to_string(),
        }));
    }

    /// 贴标签；成功发 `item_tags_updated` + `tags_changed`。
    pub fn add_tag(&self, item_id: &str, name: &str) -> Result<ItemTag, AppError> {
        let chip = self.library_required()?.tag_add(item_id, name)?;
        self.emit_item_tags_changed(item_id);
        Ok(chip)
    }

    /// 解除关联；自动标签会写入抑制记录（库层负责）。
    pub fn detach_tag(&self, item_id: &str, tag_id: &str) -> Result<(), AppError> {
        self.library_required()?.tag_detach(item_id, tag_id)?;
        self.emit_item_tags_changed(item_id);
        Ok(())
    }

    /// 重命名标签；只影响标签集合。
    pub fn rename_tag(&self, tag_id: &str, name: &str) -> Result<(), AppError> {
        self.library_required()?.tag_rename(tag_id, name)?;
        self.sink.emit(AppEvent::TagsChanged);
        Ok(())
    }

    /// 删除标签，返回解除的关联条数。
    pub fn delete_tag(&self, tag_id: &str) -> Result<u64, AppError> {
        let removed = self.library_required()?.tag_delete(tag_id)?;
        self.sink.emit(AppEvent::TagsChanged);
        Ok(removed)
    }

    fn emit_item_tags_changed(&self, item_id: &str) {
        self.sink.emit(AppEvent::ItemTagsUpdated(ItemEvent {
            id: item_id.to_string(),
        }));
        self.sink.emit(AppEvent::TagsChanged);
    }

    /// 单条彻底删除；成功后发 `item_deleted`。
    ///
    /// 引用素材（目录导入）只删库内记录、派生缓存与缩略图，外部原文件不动；同时清掉该路径
    /// 的排除记录，保证下次扫描同一目录时还能重新导入删除过的文件。
    pub fn delete_item(&self, id: &str) -> Result<(), AppError> {
        let library = self.library_required()?;
        if let Some(asset) = library.external_asset_for_item(id)? {
            library.clear_source_path_exclusion(&asset.source_id, &asset.relative_path)?;
        }
        library.delete_item(id)?;
        self.sink
            .emit(AppEvent::ItemDeleted(ItemEvent { id: id.to_string() }));
        Ok(())
    }

    /// 保存用户标题（`None` / 空白 = 恢复显示来源标题），发 `item_renamed`。
    ///
    /// 返回更新后的素材，IPC 层据此回填卡片与详情，不必再等一次列表刷新。
    pub fn rename_item(
        &self,
        id: &str,
        title: Option<&str>,
    ) -> Result<visrecall_domain::Item, AppError> {
        let library = self.library_required()?;
        library.set_item_title(id, title)?;
        let item = library.get_item(id)?.ok_or(AppError::NotFound)?;
        self.sink
            .emit(AppEvent::ItemRenamed(ItemEvent { id: id.to_string() }));
        Ok(item)
    }

    /// 批量彻底删除；返回成功/失败条数，并只发一次 `items_deleted`。
    ///
    /// 语义：
    /// - 去重后逐条执行，单条失败不影响其余条目（不回滚整批）；
    /// - `NotFound` 计入「已删除」——用户看到的结果是它没了，重复提交也应幂等；
    /// - 引用素材同样清掉路径排除记录，保证下次扫描还能重新导入。
    pub fn delete_items(&self, ids: &[String]) -> Result<ItemsDeletedEvent, AppError> {
        let library = self.library_required()?;
        let mut seen = std::collections::HashSet::new();
        let mut deleted = 0u64;
        let mut failed = 0u64;
        let mut deleted_ids = Vec::new();

        for id in ids {
            let id = id.trim();
            if id.is_empty() || !seen.insert(id.to_string()) {
                continue;
            }

            let result = (|| -> Result<(), AppError> {
                if let Some(asset) = library.external_asset_for_item(id)? {
                    library.clear_source_path_exclusion(&asset.source_id, &asset.relative_path)?;
                }
                library.delete_item(id).map(|_| ())
            })();

            match result {
                Ok(()) | Err(AppError::NotFound) => {
                    deleted += 1;
                    deleted_ids.push(id.to_string());
                }
                Err(err) => {
                    failed += 1;
                    tracing::warn!(item_id = id, %err, "batch delete failed");
                }
            }
        }

        let event_ids = if deleted_ids.len() <= MAX_DELETED_EVENT_IDS {
            deleted_ids.clone()
        } else {
            Vec::new()
        };
        let report = ItemsDeletedEvent {
            deleted,
            failed,
            deleted_ids,
        };
        self.sink.emit(AppEvent::ItemsDeleted(ItemsDeletedEvent {
            deleted,
            failed,
            deleted_ids: event_ids,
        }));
        Ok(report)
    }

    /// 重新解析：本地链路始终重跑，云端阶段按当前设置决定，成功后发 `item_updated`。
    ///
    /// 先校验原文件可读：外部引用文件已移动/缺失或来源已移除时直接返回错误并同步状态，
    /// 不改 `parsing`、不破坏已有索引与摘要。
    /// `bump_revision` 让进行中的旧任务作废（worker 的 stale 检查），点击立即生效；
    /// 图片从 `ocr` 重跑（handler 视开关接力 index + vlm），文本/链接显式入队 index，
    /// 文本在开关允许时再入队 vlm（`index` handler 不接力 vlm）。旧结果无需清理：
    /// ocr/index/insights 都是覆盖写，vlm 的 content_hash 复用排除了素材自身。
    pub fn reparse_item(&self, id: &str) -> Result<(), AppError> {
        let library = self.library_required()?;
        let item = library.get_item(id)?.ok_or(AppError::NotFound)?;
        if matches!(item.kind, ItemKind::Image | ItemKind::Text) {
            let reader = visrecall_library::AssetReader::new(library);
            if let Some((probe, changed)) = reader.sync_reference_status(id)? {
                if changed {
                    self.sink.emit(AppEvent::ItemUpdated(ItemUpdatedEvent {
                        id: id.to_string(),
                        fields: vec!["referenceStatus".to_string()],
                    }));
                }
                if probe.status != "available" {
                    return Err(match probe.status.as_str() {
                        "permission_denied" => AppError::Io("引用文件无访问权限".into()),
                        "removed" => AppError::FileMissing("引用来源已移除".into()),
                        _ => AppError::FileMissing(probe.relative_path),
                    });
                }
            } else {
                reader.resolve(id)?;
            }
        }
        // 状态回 parsing：卡片/详情立即出现「解析中」反馈，由本地收口或 vlm 结果再翻 Ready/Pending
        library.update_status(id, visrecall_domain::ItemStatus::Parsing, None)?;
        if item.kind == ItemKind::Image {
            library.bump_revision_and_enqueue(
                id,
                visrecall_pipeline::STAGE_OCR,
                visrecall_pipeline::PRIORITY_NEW,
            )?;
        } else {
            let revision = library.bump_revision_and_enqueue(
                id,
                visrecall_pipeline::STAGE_INDEX,
                visrecall_pipeline::PRIORITY_NEW,
            )?;
            if item.kind == ItemKind::Text && library.cloud_parse_allowed(&item)? {
                library.enqueue_stage_at(
                    id,
                    visrecall_pipeline::STAGE_VLM,
                    revision,
                    visrecall_pipeline::PRIORITY_NEW,
                )?;
            }
        }
        self.sink.emit(AppEvent::ItemUpdated(ItemUpdatedEvent {
            id: id.to_string(),
            fields: vec!["status".to_string()],
        }));
        Ok(())
    }

    /// 复制原始内容：图片写 `CF_DIB` + `PNG`，文本/链接写 `CF_UNICODETEXT`。
    ///
    /// 文本读的是**完整原文**（不受详情 20000 字符截断影响）；链接复制的是原始 URL。
    /// 片段若带 HTML（富文本拖拽入库），额外写 `CF_HTML`，粘贴时图片与格式得以还原。
    pub fn copy_original(&self, item_id: &str) -> Result<(), AppError> {
        let library = self.library_required()?;
        let item = library.get_item(item_id)?.ok_or(AppError::NotFound)?;

        match item.kind {
            ItemKind::Image => {
                let (bytes, _mime) = crate::thumbnail::load_original_bytes(library, item_id)?;
                visrecall_shell::clipboard::copy_image_png(&bytes)
            }
            ItemKind::Text => {
                let text = visrecall_library::AssetReader::new(library)
                    .read_text(item_id, crate::import_flow::MAX_TEXT_BYTES)?;
                match library.get_snippet_html(item_id)? {
                    // 旧素材没有 HTML 记录：保持纯文本复制。
                    Some(html) if !html.trim().is_empty() => {
                        visrecall_shell::clipboard::copy_html(&html, &text)
                    }
                    _ => visrecall_shell::clipboard::copy_text(&text),
                }
            }
            ItemKind::Link => match item.source_url.as_deref() {
                Some(url) if !url.is_empty() => visrecall_shell::clipboard::copy_text(url),
                _ => Err(AppError::FileMissing(item.id)),
            },
        }
    }
}
