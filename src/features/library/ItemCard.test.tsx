import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toOriginalSrc, toThumbSrc } from "../../lib/format";
import { resetToasts } from "../../lib/toast";
import { ItemCard, type ItemCardData } from "./ItemCard";
import { toItemCardData } from "../../lib/itemDto";

const commands = vi.hoisted(() => ({
  copyItemOriginal: vi.fn(async () => undefined),
}));

vi.mock("../../lib/bindings", () => ({ commands }));

afterEach(() => {
  resetToasts();
  vi.clearAllMocks();
});

const base: ItemCardData = {
  id: "1",
  kind: "image",
  status: "parsing",
  capturedAt: 1_700_000_000_000,
  sourceApp: "chrome.exe",
  sourceTitle: "Test",
  thumbUrl: null,
};

test("素材状态变化时只显示当前需要的状态徽标", () => {
  const labels = [
    ["parsing", "待解析"],
    ["failed", "解析失败"],
    ["teleported", "未知状态"],
  ] as const;
  const { container, rerender } = render(<ItemCard item={{ ...base, status: "ready" }} />);
  expect(screen.queryByText("正常")).not.toBeInTheDocument();
  for (const [, label] of labels) {
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  }

  // 未 AI 解析不挂卡片徽标，也不显示闪光动画
  rerender(<ItemCard item={{ ...base, status: "unparsed" }} />);
  expect(screen.queryByText("未 AI 解析")).not.toBeInTheDocument();
  expect(container.querySelector(".shimmer")).toBeNull();

  for (const [status, expected] of labels) {
    rerender(<ItemCard item={{ ...base, status }} />);
    expect(screen.getByText(expected)).toBeInTheDocument();
    for (const [, label] of labels.filter(([, label]) => label !== expected)) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
    if (status === "parsing") {
      expect(container.querySelector(".shimmer")).not.toBeNull();
      expect(container.querySelector(".card")).toHaveClass("is-pending");
    } else {
      expect(container.querySelector(".shimmer")).toBeNull();
      expect(container.querySelector(".card")).not.toHaveClass("is-pending");
    }
  }
});

test("shows ready thumbnail", () => {
  render(<ItemCard item={{ ...base, id: "2", status: "ready", thumbUrl: "visrecall://thumb/2" }} />);
  expect(screen.getByRole("img")).toHaveAttribute("src", "visrecall://thumb/2");
});

test("copies the original from the card without opening the detail", async () => {
  const onOpen = vi.fn();
  render(<ItemCard item={{ ...base, status: "ready" }} onOpen={onOpen} />);

  fireEvent.click(screen.getByRole("button", { name: "复制原图" }));

  await waitFor(() => {
    expect(commands.copyItemOriginal).toHaveBeenCalledWith("1");
  });
  expect(onOpen).not.toHaveBeenCalled();
});

test("shows source metadata in thumbnail overlay and keeps title + time in single card-body row", () => {
  const { container } = render(<ItemCard item={base} />);
  expect(screen.getByText("chrome.exe")).toBeInTheDocument();
  expect(screen.getByText("Test")).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();

  const body = container.querySelector(".card-body");
  expect(body?.children).toHaveLength(2);
  expect(body?.querySelector(".card-title")).toHaveTextContent("Test");
  expect(body?.querySelector(".card-time")).not.toBeNull();
  expect(container.querySelector(".card-thumb-meta")).toHaveTextContent("chrome.exe");
  expect(container.querySelector(".card-meta")).toBeNull();
  expect(container.querySelector(".card-hit")).toBeNull();
  expect(container.querySelector(".card-summary")).toBeNull();
});

test("renders the text body in the thumb area instead of the type label", () => {
  const { container } = render(
    <ItemCard
      item={{ ...base, kind: "text", status: "ready", preview: "会议纪要：下周一前确认设计稿" }}
    />,
  );

  expect(screen.getByText("会议纪要：下周一前确认设计稿")).toBeInTheDocument();
  // 类型徽标仍在，但缩略区不再退到「文字」占位。
  expect(container.querySelector(".thumb-fallback")).toBeNull();
  expect(container.querySelector(".card-text-preview")).not.toHaveClass("is-link");
});

test("renders the link preview with the url style", () => {
  const { container } = render(
    <ItemCard item={{ ...base, kind: "link", status: "ready", preview: "example.com/a/b" }} />,
  );

  expect(container.querySelector(".card-text-preview")).toHaveClass("is-link");
});

test("falls back to the type label when a text item has no preview", () => {
  const { container } = render(
    <ItemCard item={{ ...base, kind: "text", status: "ready", preview: null }} />,
  );

  expect(container.querySelector(".thumb-fallback")).toHaveTextContent("文字");
});

test("keeps the preview from the dto", () => {
  const dto = {
    id: "t1",
    kind: "text",
    status: "ready",
    capturedAt: 1_700_000_000_000,
    sourceApp: null,
    sourceTitle: null,
    sourceUrl: null,
    width: null,
    height: null,
    charCount: 12,
    note: "",
    thumbUrl: null,
    preview: "一段原文",
  };

  expect(toItemCardData(dto).preview).toBe("一段原文");
  expect(toItemCardData({ ...dto, preview: null }).preview).toBeNull();
});

test("maps dto thumb url to a custom-protocol address", () => {
  const dto = {
    id: "abc123",
    kind: "image",
    status: "ready",
    capturedAt: 1_700_000_000_000,
    sourceApp: null,
    sourceTitle: null,
    sourceUrl: null,
    width: 640,
    height: 400,
    charCount: null,
    note: "",
    thumbUrl: "visrecall://thumb/abc123",
  };

  expect(toItemCardData(dto).thumbUrl).toBe("http://visrecall.localhost/thumb/abc123");
  expect(toThumbSrc("visrecall://thumb/abc")).toBe("http://visrecall.localhost/thumb/abc");
  expect(toThumbSrc(null)).toBeNull();
  expect(toThumbSrc("http://example.test/a.png")).toBe("http://example.test/a.png");
  // 后端会给缩略图 URL 追加 `?rev=N`；查询串须原样保留在 `?` 之后，
  // 不能跟着 id 一起被编码（否则协议处理器按非法 id 返回 400，图片加载失败）。
  expect(toThumbSrc("visrecall://thumb/abc123?rev=2")).toBe(
    "http://visrecall.localhost/thumb/abc123?rev=2",
  );
});

test("maps the original protocol url to a loadable address", () => {
  expect(toOriginalSrc("visrecall://original/abc123")).toBe(
    "http://visrecall.localhost/original/abc123",
  );
  // 外部素材的原图 URL 带 `?revision=N`，同样要保留查询串、只编码 id。
  expect(toOriginalSrc("visrecall://original/abc123?revision=3")).toBe(
    "http://visrecall.localhost/original/abc123?revision=3",
  );
  expect(toOriginalSrc(null)).toBeNull();
  expect(toOriginalSrc("https://example.test/a.png")).toBe("https://example.test/a.png");
  // 已经转换过的地址不能被二次转换（详情页与卡片共用同一条数据）。
  expect(toOriginalSrc("http://visrecall.localhost/original/abc123")).toBe(
    "http://visrecall.localhost/original/abc123",
  );
});

test("falls back to placeholder when the thumbnail fails to load, and retries on src change", () => {
  const { rerender } = render(
    <ItemCard item={{ ...base, id: "3", status: "ready", thumbUrl: "visrecall://thumb/3" }} />,
  );
  fireEvent.error(screen.getByRole("img"));

  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  // 占位文案与类型徽标都用「图片」，因此这里允许两处。
  expect(screen.getAllByText("图片")).toHaveLength(2);

  // 换一张图应重置失败状态，重新尝试加载。
  rerender(<ItemCard item={{ ...base, id: "3", status: "ready", thumbUrl: "visrecall://thumb/4" }} />);
  expect(screen.getByRole("img")).toHaveAttribute("src", "visrecall://thumb/4");
});

test("shows a fallback time instead of throwing on an invalid capturedAt", () => {
  render(<ItemCard item={{ ...base, capturedAt: Number.NaN }} />);
  expect(screen.getByText("未知时间")).toBeInTheDocument();
});

test("素材类型未知时显示中文占位和类型徽标", () => {
  render(<ItemCard item={{ ...base, status: "ready", kind: "video" }} />);
  // 未知类型同时出现在类型徽标和缩略图占位上。
  expect(screen.getAllByText("未知类型")).toHaveLength(2);
  expect(screen.queryByText("video")).not.toBeInTheDocument();
});

test("shows reference warning badge when an external reference is missing or removed", () => {
  const { rerender } = render(
    <ItemCard item={{ ...base, status: "ready", referenceStatus: "missing" }} />,
  );
  expect(screen.getByText("文件缺失")).toHaveClass("badge", "failed");

  rerender(<ItemCard item={{ ...base, status: "pending", referenceStatus: "removed" }} />);
  expect(screen.getByText("来源已移除")).toHaveClass("badge", "failed");
  expect(screen.queryByText("待解析")).not.toBeInTheDocument();
});
