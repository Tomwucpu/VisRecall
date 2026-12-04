import { useCallback, useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type DirectoryScanOptionsDto,
  type DirectorySelectionDto,
  type ImportTaskDto,
} from "../../lib/api";
import { describeError } from "../../lib/errors";
import { formatBytes } from "../../lib/format";
import { queryKeys } from "../../lib/queryClient";
import { ImportDropZone } from "./ImportDropZone";

type Props = {
  selection: DirectorySelectionDto | null;
  dropHovered: boolean;
  onSelectionChange: (next: DirectorySelectionDto | null) => void;
  onStarted: (task: ImportTaskDto) => void;
};

const DEFAULT_OPTIONS: DirectoryScanOptionsDto = {
  includeSubdirectories: true,
  includeImages: true,
  includeText: true,
};

function isActiveStatus(status: string | undefined): boolean {
  return status === "running" || status === "pending";
}

/** 「目录」标签页容器：选目录/改筛选自动轻量扫描、紧凑统计卡、折叠明细与确认导入。 */
export function DirectoryImportPanel({
  selection,
  dropHovered,
  onSelectionChange,
  onStarted,
}: Props) {
  const queryClient = useQueryClient();
  const [options, setOptions] = useState<DirectoryScanOptionsDto>(DEFAULT_OPTIONS);
  const [scanTask, setScanTask] = useState<ImportTaskDto | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [scanSubmitting, setScanSubmitting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const scanSeqRef = useRef(0);
  const lastScanKeyRef = useRef<string | null>(null);
  const scanTaskRef = useRef<ImportTaskDto | null>(null);
  scanTaskRef.current = scanTask;

  const triggerScan = useCallback(
    async (token: string, nextOptions: DirectoryScanOptionsDto) => {
      const seq = ++scanSeqRef.current;
      const previous = scanTaskRef.current;
      if (previous !== null && isActiveStatus(previous.status)) {
        void api.cancelImportTask(previous.id).catch(() => undefined);
      }
      setScanSubmitting(true);
      setDetailsOpen(false);
      setError(null);
      setScanTask(null);
      try {
        const next = await api.scanImportDirectory(token, nextOptions);
        if (scanSeqRef.current !== seq) return;
        setScanTask(next);
      } catch (reason) {
        if (scanSeqRef.current !== seq) return;
        setError(describeError(reason));
      } finally {
        if (scanSeqRef.current === seq) {
          setScanSubmitting(false);
        }
      }
    },
    [],
  );

  // 选定目录或修改筛选选项后自动轻量扫描；同一组合不重复触发。
  useEffect(() => {
    if (selection === null) {
      lastScanKeyRef.current = null;
      setScanTask(null);
      setDetailsOpen(false);
      setError(null);
      return;
    }
    const key = `${selection.token}:${options.includeSubdirectories}:${options.includeImages}:${options.includeText}`;
    if (lastScanKeyRef.current === key) return;
    lastScanKeyRef.current = key;
    void triggerScan(selection.token, options);
  }, [selection, options, triggerScan]);

  const taskQuery = useQuery({
    queryKey: queryKeys.importTask(scanTask?.id ?? "no-directory-scan"),
    queryFn: () => api.getImportTask(scanTask!.id),
    enabled: scanTask !== null && isActiveStatus(scanTask.status),
    staleTime: 0,
    retry: false,
    refetchInterval: (query) => {
      const status = query.state.data?.status ?? scanTask?.status;
      return isActiveStatus(status) ? 500 : false;
    },
  });

  const current =
    scanTask !== null && taskQuery.data?.id === scanTask.id ? taskQuery.data : scanTask;

  useEffect(() => {
    if (
      taskQuery.data !== undefined &&
      scanTask !== null &&
      taskQuery.data.id === scanTask.id &&
      (taskQuery.data.status !== scanTask.status ||
        taskQuery.data.totalCount !== scanTask.totalCount ||
        taskQuery.data.skippedCount !== scanTask.skippedCount)
    ) {
      setScanTask(taskQuery.data);
    }
  }, [taskQuery.data, scanTask]);

  const scanned = current?.status === "scanned";
  const scanning = scanSubmitting || isActiveStatus(current?.status);
  const interrupted =
    current !== null && ["cancelled", "failed", "interrupted"].includes(current.status);
  const readyCount = current === null ? 0 : Math.max(0, current.totalCount - current.skippedCount);

  const entries = useInfiniteQuery({
    queryKey: ["import-directory-entries", current?.id],
    queryFn: ({ pageParam }) => api.listImportTaskEntries(current!.id, pageParam, 100),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: scanned && detailsOpen,
  });

  const pickDirectory = async () => {
    setPicking(true);
    setError(null);
    try {
      const next = await api.pickImportDirectory();
      if (next !== null) {
        onSelectionChange(next);
      }
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setPicking(false);
    }
  };

  const cancelScan = async () => {
    if (current === null) return;
    setCancelling(true);
    setError(null);
    try {
      const next = await api.cancelImportTask(current.id);
      queryClient.setQueryData(queryKeys.importTask(next.id), next);
      setScanTask(next);
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setCancelling(false);
    }
  };

  const confirmImport = async () => {
    if (current === null) return;
    setImporting(true);
    setError(null);
    try {
      const task = await api.startDirectoryImport(current.id);
      onSelectionChange(null);
      onStarted(task);
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setImporting(false);
    }
  };

  if (selection === null) {
    return (
      <div className="import-tab-pane">
        <ImportDropZone
          hovered={dropHovered}
          disabled={picking}
          title="拖拽文件夹到这里，或点击选择目录"
          hoverTitle="松开扫描此文件夹"
          subtitle="以只读方式引用原文件，不复制也不修改原目录"
          onPick={() => void pickDirectory()}
        />
        <p className="import-muted">仅在确认导入后才会建立索引与来源；云端解析由「设置 → 模型」统一控制。</p>
        {error !== null && <p className="import-error" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <div className="import-tab-pane directory-import">
      <div className="import-path-bar">
        <div className="import-path" title={selection.path}>{selection.path}</div>
        <button
          type="button"
          className="mini-btn"
          disabled={picking || importing}
          onClick={() => void pickDirectory()}
        >
          更换目录
        </button>
      </div>

      <div className="directory-options" role="group" aria-label="扫描筛选">
        <label>
          <input
            type="checkbox"
            checked={options.includeSubdirectories}
            disabled={importing}
            onChange={(event) =>
              setOptions((prev) => ({ ...prev, includeSubdirectories: event.target.checked }))
            }
          />
          包含子目录
        </label>
        <label>
          <input
            type="checkbox"
            checked={options.includeImages}
            disabled={importing || !options.includeText}
            onChange={(event) =>
              setOptions((prev) => ({ ...prev, includeImages: event.target.checked }))
            }
          />
          图片
        </label>
        <label>
          <input
            type="checkbox"
            checked={options.includeText}
            disabled={importing || !options.includeImages}
            onChange={(event) =>
              setOptions((prev) => ({ ...prev, includeText: event.target.checked }))
            }
          />
          TXT / Markdown
        </label>
      </div>

      {scanning && (
        <div className="directory-scanning" role="status" aria-live="polite">
          <div className="directory-scanning-head">
            <span>
              正在扫描目录…
              {current !== null && current.totalCount > 0
                ? ` 已发现 ${current.totalCount.toLocaleString()} 项`
                : ""}
            </span>
            {current !== null && (
              <button
                type="button"
                className="mini-btn"
                disabled={cancelling || current.cancelRequested}
                onClick={() => void cancelScan()}
              >
                {current.cancelRequested ? "正在取消…" : "取消扫描"}
              </button>
            )}
          </div>
          <div className="import-progress is-indeterminate" aria-hidden="true">
            <i />
          </div>
        </div>
      )}

      {scanned && current !== null && (
        <>
          <div className="directory-stats" role="status" aria-live="polite">
            <div className="directory-stat">
              <span>可导入</span>
              <strong className="mono">{readyCount.toLocaleString()}</strong>
            </div>
            <div className="directory-stat">
              <span>已跳过</span>
              <strong className="mono">{current.skippedCount.toLocaleString()}</strong>
            </div>
            <div className="directory-stat">
              <span>预计大小</span>
              <strong className="mono">{formatBytes(current.originalBytes)}</strong>
            </div>
          </div>

          {current.totalCount > 0 ? (
            <div className="directory-details">
              <button
                type="button"
                className="directory-details-toggle"
                aria-expanded={detailsOpen}
                onClick={() => setDetailsOpen((open) => !open)}
              >
                <span>
                  {detailsOpen ? "收起文件明细" : `查看文件明细（共 ${current.totalCount.toLocaleString()} 项）`}
                </span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  className={detailsOpen ? "is-open" : undefined}
                  aria-hidden="true"
                >
                  <path d="M2.5 4.5L6 8l3.5-3.5" />
                </svg>
              </button>

              {detailsOpen && (
                <>
                  <div className="directory-entry-list">
                    {entries.data?.pages
                      .flatMap((page) => page.entries)
                      .map((entry) => (
                        <div
                          className={`directory-entry${entry.status === "skipped" ? " is-skipped" : ""}`}
                          key={entry.entryKey}
                        >
                          <span title={entry.relativePath}>{entry.relativePath}</span>
                          <small className="mono">
                            {formatBytes(entry.size)}
                            {entry.status === "skipped" && ` · ${entry.errorMessage ?? "已跳过"}`}
                          </small>
                        </div>
                      ))}
                    {entries.isPending && <p className="import-muted">正在读取文件明细…</p>}
                    {entries.isError && (
                      <p className="import-error" role="alert">{describeError(entries.error)}</p>
                    )}
                  </div>
                  {entries.hasNextPage && (
                    <button
                      type="button"
                      className="mini-btn"
                      disabled={entries.isFetchingNextPage}
                      onClick={() => void entries.fetchNextPage()}
                    >
                      {entries.isFetchingNextPage ? "正在加载…" : "加载更多"}
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <p className="import-muted">当前筛选条件下未发现可预览的文件。</p>
          )}
        </>
      )}

      {interrupted && current !== null && (
        <div className="directory-interrupted" role="status">
          <span>{current.status === "cancelled" ? "目录扫描已取消。" : "目录扫描未完成。"}</span>
          <button
            type="button"
            className="mini-btn"
            disabled={scanSubmitting}
            onClick={() => void triggerScan(selection.token, options)}
          >
            重新扫描
          </button>
        </div>
      )}

      <p className="import-muted">
        引用原文件，不复制；TXT / Markdown 仅前 10,000 字符参与检索；云端解析由「设置 → 模型」统一决定。
      </p>

      {error !== null && <p className="import-error" role="alert">{error}</p>}
      {current?.errorSummary !== null && current?.errorSummary !== undefined && (
        <p className="import-error" role="alert">{current.errorSummary}</p>
      )}

      <div className="import-footer">
        <span>
          {scanning
            ? "扫描完成后即可确认导入"
            : scanned
              ? "确认后才会建立来源与索引"
              : "最多扫描 50,000 个文件、32 层目录"}
        </span>
        {scanned && (
          <button
            type="button"
            className="btn primary"
            disabled={importing || readyCount === 0}
            onClick={() => void confirmImport()}
          >
            {importing ? "正在提交…" : "确认导入"}
          </button>
        )}
      </div>
    </div>
  );
}
