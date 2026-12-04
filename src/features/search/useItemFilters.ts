import { useCallback, useMemo, useState } from "react";
import {
  computeTimeBounds,
  EMPTY_FILTERS,
  filterChips,
  filtersKey,
  isFilterActive,
  removeFilter,
  timeFilterLabel,
  toApiFilters,
  toggleValue,
  type FilterState,
  type TimePreset,
  type TimeRangeDraft,
} from "../../lib/filters";

/**
 * 筛选条状态：只存界面选择，派生值（IPC 契约 / 缓存键 / chip）每次都重算。
 *
 * 刻意不放 TanStack Query：筛选本身不是服务端状态，查询由 `useFilteredItems`
 * 或 `useSearch` 负责；这样「改条件」与「发请求」之间没有隐式的二次渲染。
 */
export function useItemFilters() {
  const [state, setState] = useState<FilterState>(EMPTY_FILTERS);

  const apiFilters = useMemo(() => toApiFilters(state), [state]);
  const key = useMemo(() => filtersKey(state), [state]);
  const chips = useMemo(() => filterChips(state), [state]);
  const timeLabel = useMemo(() => timeFilterLabel(state), [state]);
  const active = isFilterActive(state);

  const toggleKind = useCallback((kind: string) => {
    setState((current) => ({ ...current, kinds: toggleValue(current.kinds, kind) }));
  }, []);

  const clearKinds = useCallback(() => {
    setState((current) => (current.kinds.length === 0 ? current : { ...current, kinds: [] }));
  }, []);

  const toggleStatus = useCallback((status: string) => {
    setState((current) => ({ ...current, statuses: toggleValue(current.statuses, status) }));
  }, []);

  const clearStatuses = useCallback(() => {
    setState((current) => (current.statuses.length === 0 ? current : { ...current, statuses: [] }));
  }, []);

  const toggleTag = useCallback((tag: string) => {
    setState((current) => ({ ...current, tags: toggleValue(current.tags, tag) }));
  }, []);

  const clearTags = useCallback(() => {
    setState((current) => (current.tags.length === 0 ? current : { ...current, tags: [] }));
  }, []);

  /** 标签重命名时同步替换当前活跃筛选中的旧名称（不打断筛选）。 */
  const replaceTag = useCallback((oldName: string, newName: string) => {
    setState((current) => {
      if (!current.tags.includes(oldName)) {
        return current;
      }
      const next: string[] = [];
      for (const tag of current.tags) {
        const mapped = tag === oldName ? newName : tag;
        if (!next.includes(mapped)) {
          next.push(mapped);
        }
      }
      return { ...current, tags: next };
    });
  }, []);

  /** 标签归 0 自动清理或被删除后，自动移出已不存在的活跃标签筛选。 */
  const pruneTags = useCallback((validNames: ReadonlySet<string>) => {
    setState((current) => {
      if (current.tags.length === 0) {
        return current;
      }
      const kept = current.tags.filter((tag) => validNames.has(tag));
      return kept.length === current.tags.length ? current : { ...current, tags: kept };
    });
  }, []);

  /** 提交时间面板草稿；`preset === null` 表示选择「全部」（不限时间）。 */
  const applyTimeSelection = useCallback(
    (preset: TimePreset | null, range: TimeRangeDraft | null) => {
      if (preset === null || range === null) {
        setState((current) => ({
          ...current,
          preset: null,
          timeFrom: null,
          timeTo: null,
          timeRange: null,
        }));
        return;
      }
      const bounds = computeTimeBounds(range);
      setState((current) => ({
        ...current,
        preset,
        timeFrom: bounds.timeFrom,
        timeTo: bounds.timeTo,
        timeRange: { ...range },
      }));
    },
    [],
  );

  const clearTime = useCallback(() => {
    setState((current) => ({
      ...current,
      preset: null,
      timeFrom: null,
      timeTo: null,
      timeRange: null,
    }));
  }, []);

  const clear = useCallback(() => setState(EMPTY_FILTERS), []);

  const removeChip = useCallback((chipId: string) => {
    setState((current) => removeFilter(current, chipId));
  }, []);

  const counts = {
    kinds: state.kinds.length,
    statuses: state.statuses.length,
    tags: state.tags.length,
    time: state.timeFrom === null && state.timeTo === null ? 0 : 1,
  } as const;

  return {
    state,
    apiFilters,
    key,
    chips,
    timeLabel,
    active,
    counts,
    toggleKind,
    clearKinds,
    toggleStatus,
    clearStatuses,
    toggleTag,
    clearTags,
    replaceTag,
    pruneTags,
    applyTimeSelection,
    clearTime,
    removeChip,
    clear,
  };
}

export type ItemFiltersController = ReturnType<typeof useItemFilters>;
