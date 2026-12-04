import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type DirectorySelectionDto,
  type FileSelectionDto,
  type ImportTaskDto,
} from "../../lib/api";
import { pushToast } from "../../lib/toast";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { DirectoryImportPanel } from "./DirectoryImportPanel";
import { FileImportTab } from "./FileImportTab";
import { ImportTaskPanel } from "./ImportTaskPanel";
import { TextImportForm, type TextDraft } from "./TextImportForm";

type Tab = "files" | "directory" | "text";

type Props = {
  searching: boolean;
  onShowAll: () => void;
  onClose: () => void;
};

const EMPTY_TEXT: TextDraft = { title: "", body: "", tags: "" };

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "files", label: "文件" },
  { id: "directory", label: "目录" },
  { id: "text", label: "文字" },
];

/** 主动导入弹窗薄壳：统一管理焦点/关闭守卫、三段式标签页切换、原生拖放分发与任务态。 */
export function ImportDialog({ searching, onShowAll, onClose }: Props) {
  const [tab, setTab] = useState<Tab>("files");
  const [fileSelection, setFileSelection] = useState<FileSelectionDto | null>(null);
  const [directorySelection, setDirectorySelection] = useState<DirectorySelectionDto | null>(null);
  const [textDraft, setTextDraft] = useState<TextDraft>(EMPTY_TEXT);
  const [activeTask, setActiveTask] = useState<ImportTaskDto | null>(null);
  const [dropHovered, setDropHovered] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    return () => previous?.focus();
  }, []);

  // 在弹窗层统一订阅原生拖放：文件归「文件」页，单文件夹直达「目录」页。
  useEffect(() => {
    if (activeTask !== null) {
      setDropHovered(false);
      return;
    }
    return api.subscribeImportDrop({
      onReady: (selection) => {
        setFileSelection(selection);
        setTab("files");
      },
      onDirectory: (selection) => {
        setDirectorySelection(selection);
        setTab("directory");
      },
      onHover: setDropHovered,
    });
  }, [activeTask]);

  const taskRunning =
    activeTask !== null && (activeTask.status === "running" || activeTask.status === "pending");
  const textDirty =
    textDraft.title.length > 0 || textDraft.body.length > 0 || textDraft.tags.length > 0;
  const dirty = activeTask === null && (fileSelection !== null || textDirty);

  const requestClose = useCallback(() => {
    if (taskRunning) {
      pushToast("导入已转入后台，可在状态栏查看进度");
      onClose();
      return;
    }
    if (dirty) {
      setConfirmClose(true);
      return;
    }
    void api.discardImportSelection().catch(() => undefined);
    onClose();
  }, [taskRunning, dirty, onClose]);

  const confirmDiscardAndClose = () => {
    setConfirmClose(false);
    void api.discardImportSelection().catch(() => undefined);
    onClose();
  };

  const resetForMore = () => {
    setActiveTask(null);
    setFileSelection(null);
    setDirectorySelection(null);
  };

  return (
    <div className="modal import-modal" onMouseDown={requestClose}>
      <div
        ref={panelRef}
        className="import-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            requestClose();
          }
          if (event.key === "Tab") {
            const focusable = Array.from(
              panelRef.current?.querySelectorAll<HTMLElement>(
                "button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex='0']",
              ) ?? [],
            );
            const first = focusable[0];
            const last = focusable.at(-1);
            if (first === undefined || last === undefined) return;
            if (
              event.shiftKey &&
              (document.activeElement === first || document.activeElement === panelRef.current)
            ) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }
        }}
      >
        <header className="import-head">
          <div className="import-head-copy">
            <h2 id="import-title">{activeTask !== null ? (taskRunning ? "正在导入" : "导入结果") : "添加素材"}</h2>
            {activeTask === null && (
              <div className="import-tabs" role="tablist" aria-label="添加方式">
                {TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    className={tab === item.id ? "is-active" : undefined}
                    onClick={() => setTab(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="关闭添加素材"
            onClick={requestClose}
          >
            <svg width="13" height="13" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        </header>

        <div className="import-body">
          {activeTask !== null ? (
            <ImportTaskPanel task={activeTask} onUpdate={setActiveTask} />
          ) : tab === "files" ? (
            <FileImportTab
              selection={fileSelection}
              dropHovered={dropHovered}
              onSelectionChange={setFileSelection}
              onStarted={setActiveTask}
            />
          ) : tab === "directory" ? (
            <DirectoryImportPanel
              selection={directorySelection}
              dropHovered={dropHovered}
              onSelectionChange={setDirectorySelection}
              onStarted={setActiveTask}
            />
          ) : (
            <TextImportForm
              draft={textDraft}
              onChange={setTextDraft}
              onSaved={() => {
                setTextDraft(EMPTY_TEXT);
                onClose();
              }}
            />
          )}
        </div>

        {activeTask !== null && !taskRunning && (
          <footer className="import-result-footer">
            <button type="button" className="btn" onClick={resetForMore}>
              继续添加
            </button>
            {searching && (
              <button type="button" className="btn" onClick={onShowAll}>
                查看全部素材
              </button>
            )}
            <button type="button" className="btn primary" onClick={onClose}>
              完成
            </button>
          </footer>
        )}
      </div>

      {confirmClose && (
        <ConfirmDialog
          title="放弃未提交的内容？"
          description="待导入文件或文字草稿尚未提交，关闭后将丢失这些内容。"
          confirmLabel="放弃并关闭"
          danger
          onConfirm={confirmDiscardAndClose}
          onCancel={() => setConfirmClose(false)}
        />
      )}
    </div>
  );
}
