import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { api, type ItemFilters } from "../../lib/api";
import { commands } from "../../lib/bindings";
import { describeError } from "../../lib/errors";
import type { SearchResponse, SearchStatus } from "../../lib/searchTypes";

/** 搜索防抖（requirements P3-R09：250ms）。 */
export const SEARCH_DEBOUNCE_MS = 250;
/** 一次取多少条（10 条/屏 × 5，配合滚动加载）。 */
export const SEARCH_LIMIT = 50;

type State = {
  /** 当前展示的结果（`null` = 还没搜过）。 */
  response: SearchResponse | null;
  status: SearchStatus;
  error: string | null;
  /** 正在等待防抖或请求返回（用于结果区顶部细进度条）。 */
  busy: boolean;
};

const IDLE: State = { response: null, status: "idle", error: null, busy: false };

const SEARCH_SYNC_EVENTS = [
  "item_deleted",
  "items_deleted",
  "items_reset",
  "items_pruned",
  "item_renamed",
  "item_updated",
  "item_indexed",
  "item_enriched",
  "item_content_updated",
] as const;

function idFromPayload(payload: unknown): string | null {
  if (typeof payload === "object" && payload !== null) {
    const id = (payload as { id?: unknown }).id;
    if (typeof id === "string" && id.length > 0) {
      return id;
    }
  }
  return null;
}

function deletedIdsFromPayload(payload: unknown): string[] | null {
  if (typeof payload === "object" && payload !== null) {
    const ids = (payload as { deletedIds?: unknown }).deletedIds;
    if (Array.isArray(ids)) {
      const valid = ids.filter((value): value is string => typeof value === "string" && value !== "");
      return valid.length > 0 ? valid : null;
    }
  }
  return null;
}

function contentFieldFromPayload(payload: unknown): string | null {
  if (typeof payload === "object" && payload !== null) {
    const field = (payload as { field?: unknown }).field;
    if (typeof field === "string") {
      return field;
    }
  }
  return null;
}

/**
 * 搜索状态机：防抖 + **过期响应丢弃**（P3-R09）+ 后端生命周期事件同步。
 *
 * 「过期丢弃」用自增序号实现而不是 `AbortSignal`：IPC 无法真正取消，
 * 后端已经在算了，能做的只是别把旧结果盖到新结果上。序号在每次输入时 +1，
 * 响应回来时只有序号仍是最新的才允许写入 state。
 *
 * 检索结果保存在局部 state 而非 Query 缓存，因此这里独立订阅删除/更新/清空事件，
 * 保证搜索态删除或修改素材后不会留下前端幽灵卡片。
 */
export function useSearch(raw: string, filters: ItemFilters | null = null, filterKey = "") {
  const [state, setState] = useState<State>(IDLE);
  const [refreshTick, setRefreshTick] = useState(0);
  const trimmed = raw.trim();
  const seq = useRef(0);
  // 筛选对象每次渲染都可能换引用；effect 依赖稳定的 `filterKey`，值走 ref 取最新。
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const hitsRef = useRef(state.response?.hits ?? []);
  hitsRef.current = state.response?.hits ?? [];

  const removeIds = useCallback((ids: Iterable<string>) => {
    const removed = new Set(ids);
    if (removed.size === 0) {
      return;
    }
    setState((prev) => {
      if (prev.response === null) {
        return prev;
      }
      const nextHits = prev.response.hits.filter((hit) => !removed.has(hit.item.id));
      if (nextHits.length === prev.response.hits.length) {
        return prev;
      }
      const dropped = prev.response.hits.length - nextHits.length;
      return {
        ...prev,
        response: {
          ...prev.response,
          hits: nextHits,
          total: Math.max(nextHits.length, prev.response.total - dropped),
        },
      };
    });
  }, []);

  useEffect(() => {
    if (trimmed.length === 0) {
      seq.current += 1; // 让在途响应过期
      setState(IDLE);
      return;
    }

    const current = (seq.current += 1);
    setState((prev) => ({ ...prev, busy: true, error: null }));

    const timer = window.setTimeout(() => {
      api
        .search(trimmed, SEARCH_LIMIT, filtersRef.current)
        .then((response) => {
          if (current !== seq.current) {
            return;
          }
          setState({ response, status: "ready", error: null, busy: false });
        })
        .catch((error: unknown) => {
          if (current !== seq.current) {
            return;
          }
          setState({ response: null, status: "error", error: describeError(error), busy: false });
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [trimmed, filterKey, refreshTick]);

  useEffect(() => {
    if (trimmed.length === 0) {
      return;
    }
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    const patchHit = (id: string) => {
      if (!hitsRef.current.some((hit) => hit.item.id === id)) {
        return;
      }
      void commands
        .getItem(id)
        .then((fresh) => {
          if (disposed) {
            return;
          }
          setState((prev) => {
            if (prev.response === null) {
              return prev;
            }
            let changed = false;
            const nextHits = prev.response.hits.map((hit) => {
              if (hit.item.id !== id) {
                return hit;
              }
              changed = true;
              return { ...hit, item: fresh };
            });
            return changed
              ? { ...prev, response: { ...prev.response, hits: nextHits } }
              : prev;
          });
        })
        .catch(() => {
          if (!disposed) {
            removeIds([id]);
          }
        });
    };

    const handle = (name: (typeof SEARCH_SYNC_EVENTS)[number], payload: unknown) => {
      if (disposed) {
        return;
      }
      if (name === "item_deleted") {
        const id = idFromPayload(payload);
        if (id !== null) {
          removeIds([id]);
        }
        return;
      }
      if (name === "items_deleted") {
        const ids = deletedIdsFromPayload(payload);
        if (ids !== null) {
          removeIds(ids);
        } else {
          setRefreshTick((value) => value + 1);
        }
        return;
      }
      if (name === "items_reset") {
        setState((prev) =>
          prev.response === null
            ? prev
            : { ...prev, response: { ...prev.response, hits: [], total: 0 } },
        );
        return;
      }
      if (name === "items_pruned") {
        setRefreshTick((value) => value + 1);
        return;
      }
      if (name === "item_content_updated" && contentFieldFromPayload(payload) !== "bodyText") {
        return;
      }
      const id = idFromPayload(payload);
      if (id !== null) {
        patchHit(id);
      }
    };

    for (const name of SEARCH_SYNC_EVENTS) {
      listen(name, (event) => handle(name, event.payload))
        .then((unlisten) => {
          if (disposed) {
            unlisten();
          } else {
            unlisteners.push(unlisten);
          }
        })
        .catch((error: unknown) => {
          console.error(`search listen ${name} failed`, error);
        });
    }

    return () => {
      disposed = true;
      for (const unlisten of unlisteners.splice(0)) {
        unlisten();
      }
    };
  }, [trimmed, removeIds]);

  const hits = useMemo(() => state.response?.hits ?? [], [state.response]);

  return { ...state, hits, removeIds };
}
