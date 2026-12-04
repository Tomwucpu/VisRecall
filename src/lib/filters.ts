/**
 * 结构化筛选的唯一换算层：界面状态 ↔ IPC 契约 ↔ chip 文案。
 *
 * 为什么单独成文件：`FilterBar`（编辑条件）、`ActiveFilterChips`（展示与移除）、
 * `useFilteredItems`（查询键）与 `useSearch`（检索参数）都要读同一份语义，
 * 分散到各组件里必然漂移。这里只放纯函数，不依赖 React。
 */
import type { ItemFilters } from "./api";
import { kindLabel, statusLabel } from "./format";

/** 时间预设；`custom` 表示用户通过日历/时间控件调整了起止范围。 */
export type TimePreset = "today" | "24h" | "7d" | "14d" | "30d" | "custom";

/** 快捷时间段（含「全部」清空项，对应时间面板顶部预设栏）。 */
export type TimePresetKey = TimePreset | "all";

/** 时间面板起止日期时间快照（本地时区）。 */
export type TimeRangeDraft = {
  /** `YYYY/MM/DD` */
  startDate: string;
  /** `HH:mm` */
  startTime: string;
  /** `YYYY/MM/DD` */
  endDate: string;
  /** `HH:mm` */
  endTime: string;
  /** 结束时间跟随当前时刻：发给后端时 `timeTo` 置为 `null`（不设未来上限）。 */
  followNow: boolean;
};

/** 界面筛选状态：数组维度组内 OR、组间 AND（与后端 `ItemFilters` 一致）。 */
export type FilterState = {
  kinds: string[];
  statuses: string[];
  tags: string[];
  /** `null` = 全部（不限时间）。 */
  preset: TimePreset | null;
  /** 左闭右开（毫秒）。 */
  timeFrom: number | null;
  timeTo: number | null;
  /** 已确认的起止日期时间快照，用于按钮/chip 文案展示与重开面板回显。 */
  timeRange: TimeRangeDraft | null;
};

export type FilterPillKey = "kinds" | "time" | "tags" | "statuses";

export type FilterChip = {
  /** 形如 `kind:image` / `status:ready` / `tag:工作` / `time`，移除时按它分支。 */
  id: string;
  /** 所属维度（用于展示对应彩色图标）。 */
  category: FilterPillKey;
  /** 维度中文名（无障碍提示与移除按钮标签）。 */
  prefix: string;
  label: string;
};

/** 列表排序方式（前端对当前可见素材排序）。 */
export type SortOption = "latest" | "oldest" | "name_asc";

export const SORT_OPTIONS: Array<{ id: SortOption; label: string }> = [
  { id: "latest", label: "最新添加" },
  { id: "oldest", label: "最早添加" },
  { id: "name_asc", label: "名称 A - Z" },
];

export const EMPTY_FILTERS: FilterState = {
  kinds: [],
  statuses: [],
  tags: [],
  preset: null,
  timeFrom: null,
  timeTo: null,
  timeRange: null,
};

/** 类型选项（值必须与 `items.kind` 的 SQL 值一致）。 */
export const KIND_OPTIONS = ["image", "text", "link"] as const;

/** 状态选项（值必须与 `items.status` 的 SQL 值一致）。 */
export const STATUS_OPTIONS = ["parsing", "ready", "unparsed", "failed"] as const;

/** 时间快捷预设按钮（与原型顶部快捷栏一致）。 */
export const TIME_PRESET_OPTIONS: Array<{ key: Exclude<TimePresetKey, "custom">; label: string }> =
  [
    { key: "today", label: "当天" },
    { key: "24h", label: "近 24 小时" },
    { key: "7d", label: "近 7 天" },
    { key: "14d", label: "近 14 天" },
    { key: "30d", label: "近 30 天" },
    { key: "all", label: "全部" },
  ];

const MINUTE_MS = 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Date → `YYYY/MM/DD`（本地时区）。 */
export function formatDateSlash(date: Date): string {
  return `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;
}

/** Date → `HH:mm`（本地时区 24 小时制）。 */
export function formatTimeHM(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** `YYYY/MM/DD`（本地时区）→ 当天 00:00 的 `Date`。 */
export function parseDateSlash(value: string): Date {
  const parts = value.split("/").map(Number);
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  return new Date(year, month - 1, day);
}

/** 根据快捷预设推算本地时区的起止日期与时刻。 */
export function getPresetTimeRange(
  preset: Exclude<TimePreset, "custom">,
  now: Date = new Date(),
): Omit<TimeRangeDraft, "followNow"> {
  const endDate = formatDateSlash(now);
  const endTime = formatTimeHM(now);
  const start = new Date(now);

  switch (preset) {
    case "today":
      return { startDate: endDate, startTime: "00:00", endDate, endTime };
    case "24h":
      start.setHours(start.getHours() - 24);
      return {
        startDate: formatDateSlash(start),
        startTime: formatTimeHM(start),
        endDate,
        endTime,
      };
    case "7d":
      start.setDate(start.getDate() - 6);
      return { startDate: formatDateSlash(start), startTime: "00:00", endDate, endTime };
    case "14d":
      start.setDate(start.getDate() - 13);
      return { startDate: formatDateSlash(start), startTime: "00:00", endDate, endTime };
    case "30d":
      start.setDate(start.getDate() - 29);
      return { startDate: formatDateSlash(start), startTime: "00:00", endDate, endTime };
  }
}

/** `YYYY/MM/DD` + `HH:mm` → 本地时区毫秒时间戳；非法返回 `null`。 */
export function dateTimeToMs(dateSlash: string, timeHM: string): number | null {
  const dateMatch = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(dateSlash.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeHM.trim());
  if (dateMatch === null || timeMatch === null) {
    return null;
  }
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.getTime();
}

/**
 * 时间草稿 → 后端左闭右开毫秒区间。
 *
 * 结束端勾选「跟随当前时刻」时 `timeTo = null`（不设未来上限，新入库素材也持续可见）；
 * 否则在所选分钟上 `+ 60_000` 毫秒以包含该分钟整 60 秒。
 */
export function computeTimeBounds(
  range: TimeRangeDraft,
): { timeFrom: number | null; timeTo: number | null } {
  const startMs = dateTimeToMs(range.startDate, range.startTime);
  if (range.followNow) {
    return { timeFrom: startMs, timeTo: null };
  }
  const endMs = dateTimeToMs(range.endDate, range.endTime);
  if (startMs !== null && endMs !== null && endMs < startMs) {
    return { timeFrom: endMs, timeTo: startMs + MINUTE_MS };
  }
  return {
    timeFrom: startMs,
    timeTo: endMs === null ? null : endMs + MINUTE_MS,
  };
}

/** 切换数组里的一个值（多选语义）。 */
export function toggleValue(values: readonly string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((existing) => existing !== value)
    : [...values, value];
}

/** 是否有任何生效条件（决定走普通列表还是筛选列表）。 */
export function isFilterActive(state: FilterState): boolean {
  return (
    state.kinds.length > 0 ||
    state.statuses.length > 0 ||
    state.tags.length > 0 ||
    state.timeFrom !== null ||
    state.timeTo !== null
  );
}

/** 当前生效条件数（pill 角标用；时间算一条）。 */
export function countForPill(state: FilterState, pill: FilterPillKey): number {
  switch (pill) {
    case "kinds":
      return state.kinds.length;
    case "statuses":
      return state.statuses.length;
    case "tags":
      return state.tags.length;
    case "time":
      return state.timeFrom === null && state.timeTo === null ? 0 : 1;
  }
}

/** 界面状态 → IPC 契约。 */
export function toApiFilters(state: FilterState): ItemFilters {
  return {
    kinds: state.kinds,
    statuses: state.statuses,
    tags: state.tags,
    timeFrom: state.timeFrom,
    timeTo: state.timeTo,
  };
}

/**
 * 筛选条件的稳定序列化键（查询缓存与检索依赖用）。
 *
 * 数组先排序：用户按不同顺序勾选同一组条件时应命中同一份缓存，
 * 否则 `useSearch` 会把「顺序变了」误判成「条件变了」而重新发请求。
 */
export function filtersKey(state: FilterState): string {
  return JSON.stringify({
    kinds: [...state.kinds].sort(),
    statuses: [...state.statuses].sort(),
    tags: [...state.tags].sort(),
    timeFrom: state.timeFrom,
    timeTo: state.timeTo,
  });
}

/** 时间条件的展示文案（用于时间触发器与已选 chip）。 */
export function timeFilterLabel(state: FilterState): string | null {
  if (state.preset === null && state.timeFrom === null && state.timeTo === null) {
    return null;
  }
  if (state.preset !== null && state.preset !== "custom") {
    return TIME_PRESET_OPTIONS.find((option) => option.key === state.preset)?.label ?? "时间";
  }
  if (state.timeRange !== null) {
    const { startDate, startTime, endDate, endTime, followNow } = state.timeRange;
    if (startDate === endDate) {
      return `${startDate} ${startTime} ~ ${followNow ? "现在" : endTime}`;
    }
    return `${startDate} ~ ${followNow ? "现在" : endDate}`;
  }
  if (state.timeFrom !== null || state.timeTo !== null) {
    return "自定义时间";
  }
  return null;
}

/** 生效条件 chip（每选中值一个，便于精确移除）。 */
export function filterChips(state: FilterState): FilterChip[] {
  const chips: FilterChip[] = [];
  for (const kind of state.kinds) {
    chips.push({ id: `kind:${kind}`, category: "kinds", prefix: "类型", label: kindLabel(kind) });
  }
  const timeLabel = timeFilterLabel(state);
  if (timeLabel !== null) {
    chips.push({ id: "time", category: "time", prefix: "时间", label: timeLabel });
  }
  for (const tag of state.tags) {
    chips.push({ id: `tag:${tag}`, category: "tags", prefix: "标签", label: tag });
  }
  for (const status of state.statuses) {
    chips.push({
      id: `status:${status}`,
      category: "statuses",
      prefix: "状态",
      label: statusLabel(status),
    });
  }
  return chips;
}

/** 移除一个 chip；`time` 同时清掉预设与起止时间快照。 */
export function removeFilter(state: FilterState, chipId: string): FilterState {
  if (chipId === "time") {
    return {
      ...state,
      preset: null,
      timeFrom: null,
      timeTo: null,
      timeRange: null,
    };
  }
  const [dimension, ...rest] = chipId.split(":");
  const value = rest.join(":");
  switch (dimension) {
    case "kind":
      return { ...state, kinds: state.kinds.filter((kind) => kind !== value) };
    case "status":
      return { ...state, statuses: state.statuses.filter((status) => status !== value) };
    case "tag":
      return { ...state, tags: state.tags.filter((tag) => tag !== value) };
    default:
      return state;
  }
}
