import {
  computeTimeBounds,
  EMPTY_FILTERS,
  filterChips,
  getPresetTimeRange,
  removeFilter,
  timeFilterLabel,
  type FilterState,
} from "./filters";

test("getPresetTimeRange computes local preset boundaries accurately", () => {
  const now = new Date(2026, 11, 4, 14, 35, 0, 0);

  expect(getPresetTimeRange("today", now)).toEqual({
    startDate: "2026/12/04",
    startTime: "00:00",
    endDate: "2026/12/04",
    endTime: "14:35",
  });

  expect(getPresetTimeRange("24h", now)).toEqual({
    startDate: "2026/12/03",
    startTime: "14:35",
    endDate: "2026/12/04",
    endTime: "14:35",
  });

  expect(getPresetTimeRange("7d", now)).toEqual({
    startDate: "2026/11/28",
    startTime: "00:00",
    endDate: "2026/12/04",
    endTime: "14:35",
  });

  expect(getPresetTimeRange("14d", now)).toEqual({
    startDate: "2026/11/21",
    startTime: "00:00",
    endDate: "2026/12/04",
    endTime: "14:35",
  });

  expect(getPresetTimeRange("30d", now)).toEqual({
    startDate: "2026/11/05",
    startTime: "00:00",
    endDate: "2026/12/04",
    endTime: "14:35",
  });
});

test("computeTimeBounds handles inclusive end minute, followNow, and reversed inputs", () => {
  const normal = computeTimeBounds({
    startDate: "2026/12/04",
    startTime: "09:00",
    endDate: "2026/12/04",
    endTime: "10:00",
    followNow: false,
  });
  expect(normal.timeFrom).toBe(new Date(2026, 11, 4, 9, 0, 0, 0).getTime());
  expect(normal.timeTo).toBe(new Date(2026, 11, 4, 10, 1, 0, 0).getTime());

  const following = computeTimeBounds({
    startDate: "2026/12/04",
    startTime: "09:00",
    endDate: "2026/12/04",
    endTime: "10:00",
    followNow: true,
  });
  expect(following.timeFrom).toBe(new Date(2026, 11, 4, 9, 0, 0, 0).getTime());
  expect(following.timeTo).toBeNull();

  // 起止时间倒挂时自动交换，确保 timeFrom < timeTo
  const reversed = computeTimeBounds({
    startDate: "2026/12/04",
    startTime: "15:00",
    endDate: "2026/12/04",
    endTime: "08:00",
    followNow: false,
  });
  expect(reversed.timeFrom).toBe(new Date(2026, 11, 4, 8, 0, 0, 0).getTime());
  expect(reversed.timeTo).toBe(new Date(2026, 11, 4, 15, 1, 0, 0).getTime());
});

test("timeFilterLabel, filterChips, and removeFilter format and clear custom ranges", () => {
  const sameDay: FilterState = {
    ...EMPTY_FILTERS,
    kinds: ["image"],
    tags: ["工作"],
    statuses: ["ready"],
    preset: "custom",
    timeFrom: 1,
    timeTo: 2,
    timeRange: {
      startDate: "2026/12/04",
      startTime: "08:30",
      endDate: "2026/12/04",
      endTime: "12:00",
      followNow: false,
    },
  };
  expect(timeFilterLabel(sameDay)).toBe("2026/12/04 08:30 ~ 12:00");

  const multiDayFollow: FilterState = {
    ...sameDay,
    timeRange: {
      startDate: "2026/12/01",
      startTime: "00:00",
      endDate: "2026/12/04",
      endTime: "14:00",
      followNow: true,
    },
  };
  expect(timeFilterLabel(multiDayFollow)).toBe("2026/12/01 ~ 现在");

  const chips = filterChips(multiDayFollow);
  expect(chips.map((c) => `${c.category}:${c.prefix}:${c.label}`)).toEqual([
    "kinds:类型:图片",
    "time:时间:2026/12/01 ~ 现在",
    "tags:标签:工作",
    "statuses:状态:正常",
  ]);

  const clearedTime = removeFilter(multiDayFollow, "time");
  expect(clearedTime.preset).toBeNull();
  expect(clearedTime.timeFrom).toBeNull();
  expect(clearedTime.timeTo).toBeNull();
  expect(clearedTime.timeRange).toBeNull();
});
