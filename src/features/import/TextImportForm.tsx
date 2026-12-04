import { useState, type KeyboardEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { describeError } from "../../lib/errors";
import { queryKeys } from "../../lib/queryClient";
import { pushToast } from "../../lib/toast";

export type TextDraft = { title: string; body: string; tags: string };

type Props = {
  draft: TextDraft;
  onChange: (draft: TextDraft) => void;
  onSaved: () => void;
};

const TEXT_LIMIT = 10_000;

/** 「文字」标签页容器：直接新建文本素材，保存后弹 Toast 并通知关闭弹窗。 */
export function TextImportForm({ draft, onChange, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveText = async () => {
    const body = draft.body.trim();
    if (body.length === 0) {
      setError("请输入正文后再保存");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createTextItem(
        draft.title.trim() || null,
        body,
        draft.tags
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.items });
      void queryClient.invalidateQueries({ queryKey: ["items-filtered"] });
      pushToast("文字已添加到素材库");
      onSaved();
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  const submitWithKeyboard = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!busy && draft.body.trim().length > 0) void saveText();
    }
  };

  return (
    <div className="import-tab-pane import-text-form">
      <label>
        <span>标题（可选）</span>
        <input
          className="import-input"
          value={draft.title}
          maxLength={200}
          disabled={busy}
          onChange={(event) => onChange({ ...draft, title: event.target.value })}
          placeholder="为这段文字命名"
        />
      </label>
      <label>
        <span>正文</span>
        <textarea
          className="import-textarea"
          value={draft.body}
          maxLength={TEXT_LIMIT}
          disabled={busy}
          onChange={(event) => onChange({ ...draft, body: event.target.value })}
          onKeyDown={submitWithKeyboard}
          placeholder="输入要保存和检索的文字"
          rows={8}
          autoFocus
        />
      </label>
      <div className="import-text-meta">
        <span className="mono">
          {draft.body.length.toLocaleString()} / {TEXT_LIMIT.toLocaleString()}
        </span>
        <span>Ctrl+Enter 保存</span>
      </div>
      <label>
        <span>标签（可选，用逗号分隔）</span>
        <input
          className="import-input"
          value={draft.tags}
          disabled={busy}
          onChange={(event) => onChange({ ...draft, tags: event.target.value })}
          placeholder="例如：灵感, 读书笔记"
        />
      </label>
      {error !== null && <p className="import-error" role="alert">{error}</p>}
      <div className="import-footer">
        <span>正文最多 10,000 字符</span>
        <button
          type="button"
          className="btn primary"
          disabled={busy || draft.body.trim().length === 0}
          onClick={() => void saveText()}
        >
          {busy ? "正在保存…" : "保存文字"}
        </button>
      </div>
    </div>
  );
}
