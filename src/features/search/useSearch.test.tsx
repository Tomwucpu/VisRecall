import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api } from "../../lib/api";
import { commands } from "../../lib/bindings";
import type { SearchResponse } from "../../lib/searchTypes";
import { SEARCH_DEBOUNCE_MS, useSearch } from "./useSearch";

const eventMocks = vi.hoisted(() => ({
  handlers: [] as { name: string; handler: (event: { payload: unknown }) => void }[],
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (name: string, handler: (event: { payload: unknown }) => void) => {
    const entry = { name, handler };
    eventMocks.handlers.push(entry);
    return Promise.resolve(() => {
      const idx = eventMocks.handlers.indexOf(entry);
      if (idx !== -1) {
        eventMocks.handlers.splice(idx, 1);
      }
    });
  },
}));

function emit(name: string, payload: unknown = {}) {
  for (const entry of [...eventMocks.handlers]) {
    if (entry.name === name) {
      entry.handler({ payload });
    }
  }
}

function response(raw: string, ids: string[]): SearchResponse {
  return {
    queryId: `q-${raw}`,
    parsed: {
      time: null,
      app: null,
      color: [],
      chart: null,
      contentKind: null,
      hasFormula: null,
      tags: [],
      semanticText: raw,
      chips: [],
      softChips: [],
      facetWords: [],
    },
    semanticUsed: true,
    tookMs: 3,
    total: ids.length,
    hits: ids.map((id) => ({
      item: {
        id,
        kind: "image",
        status: "ready",
        capturedAt: 1,
        sourceApp: null,
        sourceTitle: id,
        sourceUrl: null,
        width: null,
        height: null,
        charCount: null,
        note: "",
        thumbUrl: null,
        primaryColor: null,
      },
      score: 1,
      explanation: {
        filters: [],
        facets: [],
        terms: [raw],
        semantic: false,
      },
    })),
  };
}

beforeEach(() => {
  eventMocks.handlers.length = 0;
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("empty query never calls the backend", async () => {
  const spy = vi.spyOn(api, "search");
  const { result } = renderHook(() => useSearch("   "));
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS * 3);
  });
  expect(spy).not.toHaveBeenCalled();
  expect(result.current.status).toBe("idle");
});

test("debounces typing into a single request", async () => {
  const spy = vi.spyOn(api, "search").mockResolvedValue(response("发票", ["a"]));
  const { rerender, result } = renderHook(({ raw }) => useSearch(raw), {
    initialProps: { raw: "发" },
  });

  rerender({ raw: "发票" });
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 10);
  });
  expect(spy).not.toHaveBeenCalled();

  await act(async () => {
    vi.advanceTimersByTime(20);
  });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(result.current.hits).toHaveLength(1);
});

test("drops a stale response that arrives after newer input", async () => {
  let resolveFirst: ((value: SearchResponse) => void) | null = null;
  const spy = vi
    .spyOn(api, "search")
    .mockImplementationOnce(
      () =>
        new Promise<SearchResponse>((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockResolvedValueOnce(response("发票", ["new"]));

  const { rerender, result } = renderHook(({ raw }) => useSearch(raw), {
    initialProps: { raw: "旧词" },
  });

  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
  // 第一个请求还挂着，用户继续输入
  rerender({ raw: "发票" });
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
  expect(result.current.hits[0]?.item.id).toBe("new");

  // 迟到的旧响应不得覆盖新结果
  await act(async () => {
    resolveFirst?.(response("旧词", ["stale"]));
  });
  expect(result.current.hits[0]?.item.id).toBe("new");
  expect(spy).toHaveBeenCalledTimes(2);
});

test("surfaces backend errors and clears them on the next successful search", async () => {
  vi.spyOn(api, "search")
    .mockRejectedValueOnce({ code: "PROVIDER", message: "boom" })
    .mockResolvedValueOnce(response("发票", ["a"]));

  const { rerender, result } = renderHook(({ raw }) => useSearch(raw), {
    initialProps: { raw: "坏查询" },
  });
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
  expect(result.current.status).toBe("error");
  expect(result.current.error).not.toBeNull();

  rerender({ raw: "发票" });
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
  // mock 立即 resolve：`act` 已经冲刷完微任务，无需再等 waitFor（假定时器下它会卡住）
  expect(result.current.status).toBe("ready");
  expect(result.current.error).toBeNull();
  expect(result.current.hits[0]?.item.id).toBe("a");
});

test("removes deleted items from search hits on item_deleted and items_deleted", async () => {
  vi.spyOn(api, "search").mockResolvedValue(response("设计", ["a", "b", "c"]));
  const { result } = renderHook(() => useSearch("设计"));

  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
  expect(result.current.hits.map((hit) => hit.item.id)).toEqual(["a", "b", "c"]);

  act(() => {
    emit("item_deleted", { id: "a" });
  });
  expect(result.current.hits.map((hit) => hit.item.id)).toEqual(["b", "c"]);
  expect(result.current.response?.total).toBe(2);

  act(() => {
    emit("items_deleted", { deleted: 1, failed: 0, deletedIds: ["c"] });
  });
  expect(result.current.hits.map((hit) => hit.item.id)).toEqual(["b"]);
  expect(result.current.response?.total).toBe(1);
});

test("patches updated search hits in place and evicts them if getItem fails", async () => {
  vi.spyOn(api, "search").mockResolvedValue(response("设计", ["a", "b"]));
  const getItem = vi
    .spyOn(commands, "getItem")
    .mockResolvedValueOnce({
      id: "a",
      kind: "image",
      status: "ready",
      capturedAt: 1,
      sourceApp: null,
      sourceTitle: "a",
      title: "改名后",
      sourceUrl: null,
      width: null,
      height: null,
      charCount: null,
      note: "",
      thumbUrl: null,
      primaryColor: null,
      preview: null,
      referenceStatus: "missing",
    })
    .mockRejectedValueOnce({ code: "NOT_FOUND", message: "not found" });

  const { result } = renderHook(() => useSearch("设计"));
  await act(async () => {
    vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
  expect(result.current.hits).toHaveLength(2);

  await act(async () => {
    emit("item_updated", { id: "a", fields: ["referenceStatus"] });
  });
  expect(getItem).toHaveBeenCalledWith("a");
  expect(result.current.hits[0]?.item.title).toBe("改名后");
  expect(result.current.hits[0]?.item.referenceStatus).toBe("missing");

  await act(async () => {
    emit("item_updated", { id: "b", fields: ["status"] });
  });
  expect(result.current.hits.map((hit) => hit.item.id)).toEqual(["a"]);
});
