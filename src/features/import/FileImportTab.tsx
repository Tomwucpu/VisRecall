import { useState } from "react";
import { api, type FileSelectionDto, type ImportTaskDto } from "../../lib/api";
import { describeError } from "../../lib/errors";
import { ImportDropZone } from "./ImportDropZone";
import { ImportFileList } from "./ImportFileList";

type Props = {
  selection: FileSelectionDto | null;
  dropHovered: boolean;
  onSelectionChange: (next: FileSelectionDto | null) => void;
  onStarted: (task: ImportTaskDto) => void;
};

function selectionNotice(selection: FileSelectionDto | null): string | null {
  if (selection === null) return null;
  const parts: string[] = [];
  if (selection.duplicateCount > 0) {
    parts.push(`已自动忽略 ${selection.duplicateCount} 个重复文件`);
  }
  if (selection.truncatedCount > 0) {
    parts.push(`单批最多 50 个文件，已保留前 50 个（忽略 ${selection.truncatedCount} 个）`);
  }
  return parts.length > 0 ? parts.join("；") : null;
}

/** 「文件」标签页容器：支持拖拽/选文件追加、路径去重与截断提醒、移除与提交导入。 */
export function FileImportTab({ selection, dropHovered, onSelectionChange, onStarted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const supportedFiles = selection?.files.filter((file) => file.supported) ?? [];
  const notice = selectionNotice(selection);
  const hasTextFiles = selection?.files.some((file) => /\.(txt|md)$/i.test(file.fileName)) ?? false;

  const pickFiles = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.pickImportFiles(selection?.token ?? null);
      if (next !== null) onSelectionChange(next);
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  const removeFile = async (entryId: string) => {
    if (selection === null) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api.removeImportSelectionFile(selection.token, entryId);
      onSelectionChange(next);
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  const clearAll = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.discardImportSelection();
    } catch {
      // 令牌过期或已清空不影响前端重置。
    } finally {
      onSelectionChange(null);
      setBusy(false);
    }
  };

  const startImport = async () => {
    if (selection === null || supportedFiles.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const task = await api.startFileImport(
        selection.token,
        supportedFiles.map((file) => file.entryId),
      );
      onSelectionChange(null);
      onStarted(task);
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };

  if (selection === null) {
    return (
      <div className="import-tab-pane">
        <ImportDropZone
          hovered={dropHovered}
          disabled={busy}
          title="拖拽文件到这里，或点击选择"
          hoverTitle="松开添加文件"
          subtitle="支持图片（≤20 MB）、TXT / Markdown（≤500 KB），单批最多 50 个"
          onPick={() => void pickFiles()}
        />
        <p className="import-muted">文件将复制到素材库保存；拖入单个文件夹会自动切至「目录」页。</p>
        {error !== null && <p className="import-error" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <div className="import-tab-pane">
      <ImportDropZone
        compact
        hovered={dropHovered}
        disabled={busy}
        title={`已选 ${selection.files.length} 个文件，可继续拖拽追加`}
        hoverTitle="松开追加到当前清单"
        onPick={() => void pickFiles()}
        onClear={() => void clearAll()}
      />
      {notice !== null && <p className="import-notice" role="status">{notice}</p>}
      <ImportFileList files={selection.files} disabled={busy} onRemove={(id) => void removeFile(id)} />
      {hasTextFiles && <p className="import-muted">TXT / Markdown 仅前 10,000 字符参与检索。</p>}
      {error !== null && <p className="import-error" role="alert">{error}</p>}
      <div className="import-footer">
        <span>将导入 {supportedFiles.length} 个文件</span>
        <button
          type="button"
          className="btn primary"
          disabled={busy || supportedFiles.length === 0}
          onClick={() => void startImport()}
        >
          {busy ? "正在导入…" : "开始导入"}
        </button>
      </div>
    </div>
  );
}
