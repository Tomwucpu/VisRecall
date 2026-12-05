import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { api, type ModelConfigDto, type ProbeOutcomeDto } from "../../lib/api";
import { errorMessage } from "../../lib/errors";
import { queryKeys } from "../../lib/queryClient";
import {
  emptyDraft,
  fromConfig,
  newModelId,
  protocolLabel,
  toInput,
  validateDraft,
  type ModelDraft,
  type ModelSnapshot,
} from "../../lib/modelConfig";
import { pushToast } from "../../lib/toast";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { ModelForm } from "./ModelForm";

type Editor = { mode: "new" | "edit"; draft: ModelDraft } | null;

/** 探测结果的三态文案（成功 / 失败 / 未探测）。 */
function probeText(probe: ProbeOutcomeDto | null, probing: boolean): string {
  if (probing) {
    return "正在测试连接…";
  }
  if (probe === null) {
    return "";
  }
  if (!probe.ok) {
    return `测试失败：${probe.message ?? "连接不可用"}`;
  }
  return `连通 ${probe.latencyMs}ms · ${probe.vision ? "视觉可用" : "仅文本"}`;
}

/**
 * 「模型」pane：自定义模型配置与云端解析开关。
 *
 * 密钥纪律：密码框只写不读——后端只回 `hasApiKey`，整表保存成功后由后端视图
 * 重建草稿，界面任何时刻都不回显密钥（包括错误信息与日志）。
 */
export function ModelSettingsPane() {
  const queryClient = useQueryClient();
  const config = useQuery({
    queryKey: queryKeys.modelConfig,
    queryFn: api.getModelConfig,
  });
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: api.getSettings,
  });

  const [snapshot, setSnapshot] = useState<ModelSnapshot | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [probe, setProbe] = useState<ProbeOutcomeDto | null>(null);
  const [probing, setProbing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [togglingCloudImage, setTogglingCloudImage] = useState(false);
  const [togglingCloudText, setTogglingCloudText] = useState(false);
  const [retryFailedCount, setRetryFailedCount] = useState<number | null>(null);
  const [retryingFailed, setRetryingFailed] = useState(false);

  const promptRetryFailedIfNeeded = async () => {
    try {
      const count = await api.countFailedItems();
      if (count > 0) {
        setRetryFailedCount(count);
      }
    } catch {
      // 计数读取失败不干扰模型保存主流程。
    }
  };

  const confirmRetryFailed = async () => {
    if (retryingFailed) {
      return;
    }
    setRetryingFailed(true);
    try {
      const report = await api.reparseFailedItems();
      setRetryFailedCount(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.items });
      void queryClient.invalidateQueries({ queryKey: ["items-filtered"] });
      if (report.queued > 0) {
        const suffix =
          report.skipped + report.failed > 0
            ? `，${report.skipped + report.failed} 项已跳过`
            : "";
        pushToast(`已将 ${report.queued} 项失败素材加入解析队列${suffix}`);
      } else {
        pushToast("没有可重试的失败素材");
      }
    } catch (error) {
      pushToast(`重试失败：${errorMessage(error)}`, "error");
    } finally {
      setRetryingFailed(false);
    }
  };

  const view: ModelSnapshot = snapshot ?? fromConfig(config.data);
  const active =
    view.entries.find((entry) => entry.id === view.activeId) ?? view.entries[0] ?? null;
  const locked = busy;

  const commit = async (
    entries: ModelDraft[],
    activeId: string | null,
    toast?: string,
  ): Promise<ModelConfigDto | null> => {
    setBusy(true);
    try {
      const saved = await api.setModelConfig({
        entries: entries.map(toInput),
        activeId,
      });
      setSnapshot(fromConfig(saved));
      queryClient.setQueryData(queryKeys.modelConfig, saved);
      if (toast !== undefined) {
        pushToast(toast);
      }
      return saved;
    } catch (error) {
      pushToast(errorMessage(error), "error");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const openNew = () => {
    setEditor({ mode: "new", draft: { ...emptyDraft(), id: newModelId() } });
    setFormError(null);
    setProbe(null);
  };

  const openEdit = (entry: ModelDraft) => {
    setEditor({
      mode: "edit",
      draft: { ...entry, apiKey: "", clearApiKey: false },
    });
    setFormError(null);
    setProbe(null);
  };

  const saveEditor = async () => {
    if (editor === null || locked) {
      return;
    }
    const problem = validateDraft(editor.draft);
    if (problem !== null) {
      setFormError(problem);
      return;
    }
    const draft: ModelDraft = {
      ...editor.draft,
      name: editor.draft.name.trim(),
      model: editor.draft.model.trim(),
      baseUrl: editor.draft.baseUrl.trim(),
      protocolId: editor.draft.protocolId.trim(),
    };
    const exists = view.entries.some((entry) => entry.id === draft.id);
    const next = exists
      ? view.entries.map((entry) => (entry.id === draft.id ? draft : entry))
      : [...view.entries, draft];
    const nextActive = editor.mode === "new" ? draft.id : (view.activeId ?? draft.id);
    const label = editor.mode === "new" ? "已保存并启用" : "已保存修改";
    const saved = await commit(next, nextActive, `${label}：${draft.name}`);
    if (saved !== null) {
      setEditor(null);
      setFormError(null);
      setProbe(null);
      void promptRetryFailedIfNeeded();
    }
  };

  const selectModel = async (id: string) => {
    if (locked || id === view.activeId) {
      return;
    }
    const target = view.entries.find((entry) => entry.id === id);
    const saved = await commit(view.entries, id, `已选用 ${target?.name ?? id}`);
    if (saved !== null) {
      setProbe(null);
      void promptRetryFailedIfNeeded();
    }
  };

  const removeModel = async (id: string) => {
    if (locked) {
      return;
    }
    const target = view.entries.find((entry) => entry.id === id);
    const next = view.entries.filter((entry) => entry.id !== id);
    const nextActive = view.activeId === id ? (next[0]?.id ?? null) : view.activeId;
    const saved = await commit(next, nextActive, `已删除模型：${target?.name ?? id}`);
    if (saved !== null) {
      setProbe(null);
      if (editor?.draft.id === id) {
        setEditor(null);
        setFormError(null);
      }
    }
  };

  const testConnection = async () => {
    if (active === null) {
      setProbe({
        ok: false,
        latencyMs: 0,
        vision: false,
        message: "请先添加并保存一个模型",
      });
      return;
    }
    setProbing(true);
    setProbe(null);
    try {
      const outcome = await api.probeModel(active.id);
      setProbe(outcome);
      if (outcome.ok) {
        void promptRetryFailedIfNeeded();
      }
    } catch (error) {
      setProbe({
        ok: false,
        latencyMs: 0,
        vision: false,
        message: errorMessage(error),
      });
    } finally {
      setProbing(false);
    }
  };

  const text = probeText(probe, probing);
  const cloudImageAi = settings.data?.cloudImageAi ?? false;
  const cloudTextAi = settings.data?.cloudTextAi ?? false;

  const toggleCloudImageAi = async () => {
    if (togglingCloudImage) {
      return;
    }
    const next = !cloudImageAi;
    setTogglingCloudImage(true);
    try {
      await api.setCloudImageAi(next);
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      pushToast(
        next
          ? "已开启：新添加的图片会生成云端摘要与标签"
          : "已关闭：图片只在本地 OCR 与索引，不再上传",
      );
    } catch (error) {
      pushToast(`保存失败：${errorMessage(error)}`, "error");
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
    } finally {
      setTogglingCloudImage(false);
    }
  };

  const toggleCloudTextAi = async () => {
    if (togglingCloudText) {
      return;
    }
    const next = !cloudTextAi;
    setTogglingCloudText(true);
    try {
      await api.setCloudTextAi(next);
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      pushToast(
        next
          ? "已开启：新添加的文本会生成云端摘要与标签"
          : "已关闭：文本只在本地解析，不再上传",
      );
    } catch (error) {
      pushToast(`保存失败：${errorMessage(error)}`, "error");
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
    } finally {
      setTogglingCloudText(false);
    }
  };

  return (
    <div className="pane">
      <section className="settings-section" aria-label="模型配置">
        <div className={`mc-head${editor !== null ? " mc-hidden" : ""}`}>
          <h3 className="settings-section-title">
            已配置模型<span className="mc-count mono">({view.entries.length})</span>
          </h3>
          <button type="button" className="mini-btn" disabled={locked} onClick={openNew}>
            + 新建模型
          </button>
        </div>

        <div className={`model-cards${editor !== null ? " mc-hidden" : ""}`}>
          {view.entries.length === 0 ? (
            <div className="mc-empty">
              <strong>还没有配置 AI 模型</strong>
              <span>点击右上角「+ 新建模型」添加自己的接口，支持 OpenAI、Anthropic 与本地 Ollama。</span>
            </div>
          ) : (
            view.entries.map((entry) => {
              const isActive = entry.id === active?.id;
              const meta = [
                entry.model,
                protocolLabel(entry.protocol),
                entry.baseUrl || "未填接口",
                entry.hasApiKey ? "密钥已配置" : "无密钥",
              ].join(" · ");
              return (
                <div
                  key={entry.id}
                  className={`mc${isActive ? " on" : ""}`}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isActive}
                  title={isActive ? "当前使用中的模型" : "点击选用此模型"}
                  onClick={() => void selectModel(entry.id)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) {
                      return;
                    }
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      void selectModel(entry.id);
                    }
                  }}
                >
                  <div className="mc-main">
                    <span className="mc-dot" />
                    <div className="mc-info">
                      <div className="mc-name">
                        <span>{entry.name}</span>
                        {isActive && <span className="mc-active">使用中</span>}
                      </div>
                      <div className="mc-meta mono">{meta}</div>
                    </div>
                  </div>
                  <div className="mc-ops">
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={locked}
                      onClick={(event) => {
                        event.stopPropagation();
                        openEdit(entry);
                      }}
                    >
                      修改
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={locked}
                      onClick={(event) => {
                        event.stopPropagation();
                        void removeModel(entry.id);
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {editor !== null && (
          <ModelForm
            mode={editor.mode}
            draft={editor.draft}
            error={formError}
            busy={busy}
            onChange={(patch) => {
              setEditor({ ...editor, draft: { ...editor.draft, ...patch } });
              setFormError(null);
            }}
            onCancel={() => {
              setEditor(null);
              setFormError(null);
            }}
            onSave={() => void saveEditor()}
          />
        )}

        <div className="settings-card">
          <div className="row">
            <div className="row-main">
              <div className="row-t">模型连接测试</div>
              <div className="row-d">
                向当前选中的模型发送一次测试请求，检查接口地址、密钥和图片识别是否可用。
              </div>
              {text !== "" && (
                <p
                  className={`model-probe${probe !== null && !probe.ok ? " is-error" : ""}`}
                  role="status"
                >
                  {text}
                </p>
              )}
            </div>
            <div className="row-r">
              <button
                type="button"
                className="btn"
                disabled={locked || probing || active === null}
                onClick={() => void testConnection()}
              >
                {probing ? "测试中…" : "测试连接"}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="settings-section" aria-label="云端解析与隐私">
        <h3 className="settings-section-title">云端解析与隐私</h3>
        <p className="section-intro">
          本地文字识别与搜索始终离线运行；仅在开启下方开关后，新内容才会发送给当前模型生成摘要与标签。
        </p>
        <div className="settings-card">
          <div className="row">
            <div className="row-main">
              <div className="row-t">图片上传云端解析</div>
              <div className="row-d">
                开启后，新截图和图片会上传给当前模型生成摘要与标签；关闭时只做本地文字识别。
              </div>
            </div>
            <div className="row-r">
              <button
                type="button"
                className={`switch${cloudImageAi ? " on" : ""}`}
                role="switch"
                aria-checked={cloudImageAi}
                aria-label="图片上传云端解析"
                title={cloudImageAi ? "当前允许上传图片" : "当前禁止上传图片"}
                disabled={settings.isPending || togglingCloudImage}
                onClick={() => void toggleCloudImageAi()}
              >
                <i />
              </button>
            </div>
          </div>

          <div className="row">
            <div className="row-main">
              <div className="row-t">文本上传云端解析</div>
              <div className="row-d">
                开启后，新导入的文字片段会上传给当前模型提炼摘要与标签；关闭时仅保留本地原文。
              </div>
            </div>
            <div className="row-r">
              <button
                type="button"
                className={`switch${cloudTextAi ? " on" : ""}`}
                role="switch"
                aria-checked={cloudTextAi}
                aria-label="文本上传云端解析"
                title={cloudTextAi ? "当前允许上传文本" : "当前禁止上传文本"}
                disabled={settings.isPending || togglingCloudText}
                onClick={() => void toggleCloudTextAi()}
              >
                <i />
              </button>
            </div>
          </div>

          <div className="row">
            <div className="row-main">
              <div className="row-t">
                本地模型模式
                <span className="pill-soon">V1.0 推出</span>
              </div>
              <div className="row-d">完全离线运行摘要与标签生成，数据不出本机。</div>
            </div>
            <div className="row-r">
              <button
                type="button"
                className="switch"
                disabled
                title="V1.0 提供"
                aria-label="本地模型模式（V1.0 提供）"
              >
                <i />
              </button>
            </div>
          </div>
        </div>
      </section>

      {retryFailedCount !== null && (
        <ConfirmDialog
          title="重新解析失败素材？"
          description={`当前有 ${retryFailedCount} 项素材解析失败，是否立即重新解析？`}
          confirmLabel={retryingFailed ? "正在提交…" : "立即重试"}
          cancelLabel="暂不"
          onConfirm={() => void confirmRetryFailed()}
          onCancel={() => {
            if (!retryingFailed) {
              setRetryFailedCount(null);
            }
          }}
        />
      )}
    </div>
  );
}
