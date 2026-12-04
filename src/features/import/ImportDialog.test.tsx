import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ImportDialog } from "./ImportDialog";

const task = {
  id: "task-1",
  sourceId: null,
  kind: "files",
  status: "completed",
  totalCount: 1,
  processedCount: 1,
  succeededCount: 1,
  skippedCount: 0,
  failedCount: 0,
  originalBytes: 12,
  cancelRequested: false,
  errorSummary: null,
  createdAt: 1,
  updatedAt: 2,
};

const scannedTask = {
  ...task,
  id: "scan-1",
  sourceId: null,
  kind: "directory_scan",
  status: "scanned",
  totalCount: 3,
  processedCount: 0,
  succeededCount: 0,
  skippedCount: 1,
  originalBytes: 32,
};

const listeners = new Map<string, (event: { payload: unknown }) => void>();

const commands = vi.hoisted(() => ({
  pickImportFiles: vi.fn(async (_appendToken: string | null) => ({
    token: "files-token",
    files: [
      { entryId: "a", fileName: "甲.png", size: 12, supported: true, reason: null },
      { entryId: "b", fileName: "乙.txt", size: 20, supported: true, reason: null },
      { entryId: "c", fileName: "丙.exe", size: 30, supported: false, reason: "仅支持图片、TXT 和 Markdown" },
    ],
    duplicateCount: 0,
    truncatedCount: 0,
  })),
  removeImportSelectionFile: vi.fn(async (_token: string, entryId: string) => ({
    token: "files-token",
    files: [
      { entryId: "a", fileName: "甲.png", size: 12, supported: true, reason: null },
      { entryId: "b", fileName: "乙.txt", size: 20, supported: true, reason: null },
      { entryId: "c", fileName: "丙.exe", size: 30, supported: false, reason: "仅支持图片、TXT 和 Markdown" },
    ].filter((file) => file.entryId !== entryId),
    duplicateCount: 0,
    truncatedCount: 0,
  })),
  startFileImport: vi.fn(async () => task),
  getImportTask: vi.fn(async (id: string) => (id === "scan-1" ? scannedTask : task)),
  createTextItem: vi.fn(async () => "text-1"),
  pickImportDirectory: vi.fn(async () => ({ token: "directory-token", path: "D:\\素材" })),
  scanImportDirectory: vi.fn(async () => ({ ...scannedTask, status: "pending", totalCount: 0, skippedCount: 0 })),
  listImportTaskEntries: vi.fn(async () => ({
    entries: [
      { rowid: 1, entryKey: "0", relativePath: "甲.png", displayName: "甲.png", size: 12, status: "ready", errorCode: null, errorMessage: null, itemId: null },
      { rowid: 2, entryKey: "1", relativePath: "文档/乙.md", displayName: "乙.md", size: 20, status: "ready", errorCode: null, errorMessage: null, itemId: null },
      { rowid: 3, entryKey: "2", relativePath: "说明.pdf", displayName: "说明.pdf", size: 30, status: "skipped", errorCode: "UNSUPPORTED", errorMessage: "不支持的文件类型", itemId: null },
    ],
    nextCursor: null,
  })),
  startDirectoryImport: vi.fn(async () => ({
    ...task,
    id: "directory-1",
    kind: "directory_import",
    status: "pending",
    totalCount: 2,
    processedCount: 0,
    succeededCount: 0,
  })),
  cancelImportTask: vi.fn(async (id: string) => ({ ...scannedTask, id, status: "cancelled" })),
  setImportDropTarget: vi.fn(async () => undefined),
  discardImportSelection: vi.fn(async () => undefined),
}));

vi.mock("../../lib/bindings", () => ({ commands }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, handler: (event: { payload: unknown }) => void) => {
    listeners.set(name, handler);
    return () => {
      listeners.delete(name);
    };
  }),
}));

function renderDialog(
  node: ReactNode = <ImportDialog searching={false} onShowAll={() => {}} onClose={() => {}} />,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

afterEach(() => {
  vi.clearAllMocks();
  listeners.clear();
});

test("renders segmented tabs for files, directory, and text", () => {
  renderDialog();
  expect(screen.getByRole("dialog", { name: "添加素材" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "文件" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "目录" })).toHaveAttribute("aria-selected", "false");
  expect(screen.getByRole("tab", { name: "文字" })).toHaveAttribute("aria-selected", "false");
  expect(screen.getByText(/拖拽文件到这里/)).toBeInTheDocument();
});

test("appends files with dedup/truncation notices, removes cleanly, and submits supported entries", async () => {
  renderDialog();
  fireEvent.click(screen.getByRole("button", { name: /拖拽文件到这里/ }));
  expect(await screen.findByText("甲.png")).toBeInTheDocument();
  expect(commands.pickImportFiles).toHaveBeenCalledWith(null);
  expect(screen.getByText(/仅支持图片、TXT 和 Markdown/)).toBeInTheDocument();

  // 继续添加：携带已有令牌并展示去重与超限温和提示。
  commands.pickImportFiles.mockResolvedValueOnce({
    token: "files-token",
    files: [
      { entryId: "a", fileName: "甲.png", size: 12, supported: true, reason: null },
      { entryId: "b", fileName: "乙.txt", size: 20, supported: true, reason: null },
      { entryId: "c", fileName: "丙.exe", size: 30, supported: false, reason: "仅支持图片、TXT 和 Markdown" },
    ],
    duplicateCount: 1,
    truncatedCount: 3,
  });
  fireEvent.click(screen.getByRole("button", { name: "继续添加" }));
  await waitFor(() => expect(commands.pickImportFiles).toHaveBeenLastCalledWith("files-token"));
  expect(await screen.findByText(/已自动忽略 1 个重复文件/)).toBeInTheDocument();
  expect(screen.getByText(/单批最多 50 个文件/)).toBeInTheDocument();

  // 移除文件后直接从清单消失（无灰显占位）。
  fireEvent.click(screen.getByRole("button", { name: "移除 甲.png" }));
  await waitFor(() => expect(commands.removeImportSelectionFile).toHaveBeenCalledWith("files-token", "a"));
  await waitFor(() => expect(screen.queryByText("甲.png")).not.toBeInTheDocument());

  fireEvent.click(screen.getByRole("button", { name: "开始导入" }));
  await waitFor(() => expect(commands.startFileImport).toHaveBeenCalledWith("files-token", ["b"]));
  expect(await screen.findByText("导入完成")).toBeInTheDocument();
  // 快速完成的终态任务不会额外发起 getImportTask 回查（避免 404 竞态）。
  expect(commands.getImportTask).not.toHaveBeenCalled();
});

test("dropping a single folder automatically switches to directory tab and scans", async () => {
  renderDialog();
  await waitFor(() => expect(listeners.has("import_drop_directory")).toBe(true));

  act(() => {
    listeners.get("import_drop_directory")?.({
      payload: { token: "dropped-dir-token", path: "E:\\照片" },
    });
  });

  expect(await screen.findByText("E:\\照片")).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "目录" })).toHaveAttribute("aria-selected", "true");
  await waitFor(() =>
    expect(commands.scanImportDirectory).toHaveBeenCalledWith("dropped-dir-token", {
      includeSubdirectories: true,
      includeImages: true,
      includeText: true,
    }),
  );
});

test("directory tab auto-scans, rescans on filter toggle, keeps details collapsed by default, and confirms import", async () => {
  renderDialog();
  fireEvent.click(screen.getByRole("tab", { name: "目录" }));
  fireEvent.click(screen.getByRole("button", { name: /拖拽文件夹到这里/ }));

  expect(await screen.findByText("D:\\素材")).toBeInTheDocument();
  await waitFor(() => expect(commands.scanImportDirectory).toHaveBeenCalledTimes(1));

  // 扫描完成后展示紧凑统计卡，文件明细默认折叠（不拉取条目）。
  expect(await screen.findByText("可导入")).toBeInTheDocument();
  expect(screen.getByText("已跳过")).toBeInTheDocument();
  expect(screen.getByText("预计大小")).toBeInTheDocument();
  expect(commands.listImportTaskEntries).not.toHaveBeenCalled();

  // 展开明细后才按需分页加载。
  fireEvent.click(screen.getByRole("button", { name: /查看文件明细/ }));
  expect(await screen.findByText("文档/乙.md")).toBeInTheDocument();
  expect(screen.getByText(/说明\.pdf/)).toBeInTheDocument();

  // 切换筛选项后复用同一令牌自动重扫。
  fireEvent.click(screen.getByRole("checkbox", { name: "包含子目录" }));
  await waitFor(() =>
    expect(commands.scanImportDirectory).toHaveBeenLastCalledWith("directory-token", {
      includeSubdirectories: false,
      includeImages: true,
      includeText: true,
    }),
  );

  fireEvent.click(await screen.findByRole("button", { name: "确认导入" }));
  await waitFor(() => expect(commands.startDirectoryImport).toHaveBeenCalledWith("scan-1"));
});

test("closing with only an unconfirmed directory scan closes immediately and discards temp scan", async () => {
  const onClose = vi.fn();
  renderDialog(<ImportDialog searching={false} onShowAll={() => {}} onClose={onClose} />);
  fireEvent.click(screen.getByRole("tab", { name: "目录" }));
  fireEvent.click(screen.getByRole("button", { name: /拖拽文件夹到这里/ }));
  expect(await screen.findByText("可导入")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "关闭添加素材" }));
  expect(screen.queryByText("放弃未提交的内容？")).not.toBeInTheDocument();
  expect(commands.discardImportSelection).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("text tab saves with Ctrl+Enter and closes dialog directly without result view", async () => {
  const onClose = vi.fn();
  renderDialog(<ImportDialog searching={false} onShowAll={() => {}} onClose={onClose} />);
  fireEvent.click(screen.getByRole("tab", { name: "文字" }));
  const body = screen.getByPlaceholderText("输入要保存和检索的文字");
  expect(body).toHaveAttribute("maxlength", "10000");

  fireEvent.change(screen.getByPlaceholderText("为这段文字命名"), { target: { value: "标题" } });
  fireEvent.change(body, { target: { value: "  正文内容  " } });
  fireEvent.change(screen.getByPlaceholderText("例如：灵感, 读书笔记"), { target: { value: "笔记，灵感" } });
  fireEvent.keyDown(body, { key: "Enter", ctrlKey: true });

  await waitFor(() =>
    expect(commands.createTextItem).toHaveBeenCalledWith("标题", "正文内容", ["笔记", "灵感"]),
  );
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

test("asks before closing an unsubmitted text draft", () => {
  const onClose = vi.fn();
  renderDialog(<ImportDialog searching={false} onShowAll={() => {}} onClose={onClose} />);
  fireEvent.click(screen.getByRole("tab", { name: "文字" }));
  fireEvent.change(screen.getByPlaceholderText("输入要保存和检索的文字"), { target: { value: "草稿" } });
  fireEvent.click(screen.getByRole("button", { name: "关闭添加素材" }));
  expect(screen.getByText("放弃未提交的内容？")).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

test("closing while an import task is running moves it to background without confirmation", async () => {
  const onClose = vi.fn();
  const runningTask = { ...task, status: "running", processedCount: 0, succeededCount: 0 };
  commands.startFileImport.mockResolvedValueOnce(runningTask);
  commands.getImportTask.mockResolvedValue(runningTask);

  renderDialog(<ImportDialog searching={false} onShowAll={() => {}} onClose={onClose} />);
  fireEvent.click(screen.getByRole("button", { name: /拖拽文件到这里/ }));
  fireEvent.click(await screen.findByRole("button", { name: "开始导入" }));
  expect(await screen.findByRole("progressbar", { name: "导入进度" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "关闭添加素材" }));
  expect(screen.queryByText("放弃未提交的内容？")).not.toBeInTheDocument();
  expect(onClose).toHaveBeenCalledTimes(1);
});
