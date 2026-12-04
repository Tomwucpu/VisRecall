import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ImportTaskDto } from "../../lib/api";
import { StatusBar } from "./StatusBar";

const commands = vi.hoisted(() => ({
  listImportTasks: vi.fn(async (): Promise<ImportTaskDto[]> => []),
}));

vi.mock("../../lib/bindings", () => ({ commands }));

afterEach(() => vi.clearAllMocks());

test("shows the version and only the shortcuts that actually work", () => {
  render(<StatusBar status="本地索引已就绪" version="0.1.0" />);

  expect(screen.getByText("本地索引已就绪")).toBeInTheDocument();
  expect(screen.getByText("v0.1.0")).toBeInTheDocument();
  expect(screen.getByText("T")).toBeInTheDocument();
  expect(screen.getByText("B")).toBeInTheDocument();

  // Ctrl K 属阶段 03，↑↓ / Enter 未实现：状态栏不能提示按了没反应的键。
  for (const hint of ["Enter", "Ctrl", "↑"]) {
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  }
});

test("shows active import progress in status bar without polling when idle", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  commands.listImportTasks.mockResolvedValueOnce([
    {
      id: "t-1",
      sourceId: null,
      kind: "files",
      status: "running",
      totalCount: 10,
      processedCount: 4,
      succeededCount: 4,
      skippedCount: 0,
      failedCount: 0,
      originalBytes: 100,
      cancelRequested: false,
      errorSummary: null,
      createdAt: 1,
      updatedAt: 2,
    },
  ]);

  render(
    <QueryClientProvider client={client}>
      <StatusBar status="本地索引已就绪" version="0.1.0" onOpenImports={() => {}} />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole("status")).toHaveTextContent("导入 4 / 10");
});
