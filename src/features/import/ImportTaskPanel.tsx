import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ImportTaskDto, type ImportTaskEntriesPageDto } from "../../lib/api";
import { describeError } from "../../lib/errors";
import { queryKeys } from "../../lib/queryClient";

const STATUS_LABEL: Record<string, string> = {
  pending: "等待处理",
  running: "正在导入",
  scanned: "扫描完成",
  completed: "导入完成",
  completed_with_errors: "部分完成",
  cancelled: "已取消",
  interrupted: "已中断",
  failed: "导入失败",
};

function isActiveStatus(status: string): boolean {
  return status === "running" || status === "pending";
}

type Props = {
  task: ImportTaskDto;
  onUpdate: (task: ImportTaskDto) => void;
};

/**
 * 任务进度与终态摘要组件（供导入弹窗与设置页「导入来源」共用）。
 *
 * 仅在 `pending | running` 阶段回查任务状态；收到 `import_task_finished` 终态快照后立即停止回查，
 * 避免快速完成任务因数据库删行产生 404 竞态。
 */
export function ImportTaskPanel({ task, onUpdate }: Props) {
  const queryClient = useQueryClient();
  const [operationError, setOperationError] = useState<string | null>(null);
  const [operating, setOperating] = useState(false);

  const taskQuery = useQuery({
    queryKey: queryKeys.importTask(task.id),
    queryFn: () => api.getImportTask(task.id),
    enabled: isActiveStatus(task.status),
    staleTime: 0,
    retry: false,
    refetchInterval: (query) => {
      const status = query.state.data?.status ?? task.status;
      return isActiveStatus(status) ? 750 : false;
    },
  });

  const current = taskQuery.data?.id === task.id ? taskQuery.data : task;
  const running = isActiveStatus(current.status);
  const scanning = running && current.kind === "directory_scan";

  // 失败明细由 `import_task_finished` 事件写入缓存，任务行删除后不再回查。
  const failures = useQuery<ImportTaskEntriesPageDto>({
    queryKey: [...queryKeys.importTask(task.id), "failures"],
    queryFn: () => api.listImportTaskEntries(task.id, null, 100),
    enabled: false,
  });

  useEffect(() => {
    if (taskQuery.data !== undefined && taskQuery.data.id === task.id) {
      onUpdate(taskQuery.data);
    }
  }, [taskQuery.data, task.id, onUpdate]);

  const cancelTask = async () => {
    setOperating(true);
    setOperationError(null);
    try {
      const next = await api.cancelImportTask(task.id);
      queryClient.setQueryData(queryKeys.importTask(task.id), next);
      onUpdate(next);
    } catch (reason) {
      setOperationError(describeError(reason));
    } finally {
      setOperating(false);
    }
  };

  const percent =
    current.totalCount === 0
      ? 100
      : Math.min(100, Math.round((current.processedCount / current.totalCount) * 100));
  const statusLabel = scanning ? "正在扫描" : STATUS_LABEL[current.status] ?? current.status;
  const failedEntries =
    failures.data?.entries.filter((entry) => entry.status === "failed") ?? [];

  return (
    <div className="import-task-panel">
      <div className="import-task-status" role="status">
        <strong>{statusLabel}</strong>
        <span className="mono">
          {scanning
            ? `已发现 ${current.totalCount.toLocaleString()} 项`
            : `${current.processedCount.toLocaleString()} / ${current.totalCount.toLocaleString()}`}
        </span>
      </div>
      <div
        className={`import-progress${scanning ? " is-indeterminate" : ""}`}
        role="progressbar"
        aria-label={scanning ? "目录扫描进度" : "导入进度"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={scanning ? undefined : percent}
      >
        <i style={scanning ? undefined : { transform: `scaleX(${percent / 100})` }} />
      </div>
      <div className="import-task-counts">
        <span>成功 {current.succeededCount}</span>
        <span>跳过 {current.skippedCount}</span>
        <span className={current.failedCount > 0 ? "is-danger" : undefined}>
          失败 {current.failedCount}
        </span>
      </div>
      {current.errorSummary !== null && current.errorSummary !== undefined && (
        <p className="import-error" role="alert">{current.errorSummary}</p>
      )}
      {operationError !== null && (
        <p className="import-error" role="alert">{operationError}</p>
      )}
      {failedEntries.length > 0 && (
        <ul className="import-failure-list">
          {failedEntries.map((entry) => (
            <li key={entry.entryKey}>
              <strong>{entry.displayName}</strong>
              <span>{entry.errorMessage ?? "导入失败"}</span>
            </li>
          ))}
        </ul>
      )}
      {running && (
        <div className="import-task-actions">
          <button
            type="button"
            className="btn"
            disabled={operating || current.cancelRequested}
            onClick={() => void cancelTask()}
          >
            {current.cancelRequested
              ? "正在取消…"
              : scanning
                ? "取消扫描"
                : "取消，保留已完成项"}
          </button>
        </div>
      )}
    </div>
  );
}
