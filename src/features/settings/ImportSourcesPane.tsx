import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ImportSourceDto, type ImportTaskDto } from "../../lib/api";
import { describeError } from "../../lib/errors";
import { formatAbsoluteTime } from "../../lib/format";
import { queryKeys } from "../../lib/queryClient";
import { pushToast } from "../../lib/toast";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { ImportTaskPanel } from "../import/ImportTaskPanel";

const SOURCE_STATUS: Record<string, string> = {
  available: "可用",
  offline: "离线",
  missing: "目录缺失",
  permission_denied: "无访问权限",
  removed: "已移除",
};

function statusTone(status: string): string {
  if (status === "available") return "is-ok";
  if (status === "offline") return "is-warn";
  return "is-error";
}

/** 设置中的引用来源管理；任何操作都不会修改外部原件。 */
export function ImportSourcesPane() {
  const queryClient = useQueryClient();
  const sources = useQuery({ queryKey: queryKeys.importSources, queryFn: api.listImportSources });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [task, setTask] = useState<ImportTaskDto | null>(null);
  const [removeTarget, setRemoveTarget] = useState<ImportSourceDto | null>(null);
  const [removeItems, setRemoveItems] = useState(false);

  const refresh = async (source: ImportSourceDto) => {
    setBusyId(source.id);
    setError(null);
    try {
      setTask(await api.refreshImportSource(source.id));
      await queryClient.invalidateQueries({ queryKey: queryKeys.importSources });
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusyId(null);
    }
  };

  const relocate = async (source: ImportSourceDto) => {
    setBusyId(source.id);
    setError(null);
    try {
      const selection = await api.pickImportDirectory();
      if (selection !== null) {
        await api.relocateImportSource(source.id, selection.token);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.importSources }),
          queryClient.invalidateQueries({ queryKey: queryKeys.items }),
          queryClient.invalidateQueries({ queryKey: ["items-filtered"] }),
          queryClient.invalidateQueries({ queryKey: ["detail"] }),
        ]);
        pushToast("目录已重新定位，可刷新同步内容");
      }
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (removeTarget === null) return;
    setBusyId(removeTarget.id);
    setError(null);
    try {
      await api.removeImportSource(removeTarget.id, removeItems);
      setRemoveTarget(null);
      setRemoveItems(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.importSources }),
        queryClient.invalidateQueries({ queryKey: queryKeys.items }),
        queryClient.invalidateQueries({ queryKey: ["items-filtered"] }),
        queryClient.invalidateQueries({ queryKey: ["detail"] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.tags }),
        queryClient.invalidateQueries({ queryKey: queryKeys.usage }),
        queryClient.invalidateQueries({ queryKey: queryKeys.orphans }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purgePreview }),
      ]);
      pushToast(removeItems ? "来源及关联索引已移除，外部原件未改动" : "来源已停用，素材索引仍保留");
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="pane import-sources-pane">
      <p className="pane-desc">
        以下文件夹仅以索引方式关联，刷新、重新定位或移除都不会修改你的原始文件。
      </p>

      {sources.isPending && <p className="row-d">正在读取导入目录…</p>}
      {sources.isError && (
        <p className="import-error" role="alert">
          {describeError(sources.error)}
        </p>
      )}
      {sources.data?.length === 0 && (
        <div className="import-sources-empty">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            aria-hidden="true"
          >
            <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
          </svg>
          <strong>还没有关联任何本地目录</strong>
          <span>点击主界面顶部「添加」→「目录」，即可把本地文件夹作为素材来源接入。</span>
        </div>
      )}

      <div className="import-source-list">
        {sources.data?.map((source) => (
          <section className="import-source" key={source.id}>
            <div className="import-source-top">
              <div className="import-source-heading">
                <svg
                  className="import-source-ico"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  aria-hidden="true"
                >
                  <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                </svg>
                <strong title={source.rootPath}>{source.rootPath}</strong>
                <span className={`source-badge ${statusTone(source.status)}`}>
                  {SOURCE_STATUS[source.status] ?? source.status}
                </span>
              </div>
              <div className="import-source-meta">
                <span>{source.itemCount} 项素材</span>
                <span className="meta-dot" aria-hidden="true">·</span>
                <span>
                  上次同步：{source.lastScannedAt == null ? "—" : formatAbsoluteTime(source.lastScannedAt)}
                </span>
              </div>
            </div>
            <div className="import-source-actions">
              <button
                type="button"
                className="mini-btn"
                disabled={busyId !== null}
                onClick={() => void refresh(source)}
              >
                {busyId === source.id ? "处理中…" : "刷新"}
              </button>
              <button
                type="button"
                className="mini-btn"
                disabled={busyId !== null}
                onClick={() => void relocate(source)}
              >
                重新定位
              </button>
              <button
                type="button"
                className="mini-btn danger-text"
                disabled={busyId !== null}
                onClick={() => {
                  setRemoveItems(false);
                  setRemoveTarget(source);
                }}
              >
                移除来源
              </button>
            </div>
          </section>
        ))}
      </div>

      {error !== null && (
        <p className="import-error" role="alert">
          {error}
        </p>
      )}
      {task !== null && (
        <div className="import-source-task">
          <ImportTaskPanel task={task} onUpdate={setTask} />
        </div>
      )}
      {removeTarget !== null && (
        <ConfirmDialog
          title="移除这个导入目录？"
          description={
            removeItems
              ? "关联素材与索引也会删除；外部原件始终保留，此操作不可恢复。"
              : "只停用目录同步，已建立的素材索引继续保留；外部原件不会改动。"
          }
          confirmLabel={removeItems ? "删除索引并移除" : "保留索引并移除"}
          danger={removeItems}
          onConfirm={() => void remove()}
          onCancel={() => setRemoveTarget(null)}
        >
          <label className="import-remove-choice">
            <input
              type="checkbox"
              checked={removeItems}
              onChange={(event) => setRemoveItems(event.target.checked)}
            />
            同时删除 {removeTarget.itemCount} 条关联素材与索引
          </label>
        </ConfirmDialog>
      )}
    </div>
  );
}
