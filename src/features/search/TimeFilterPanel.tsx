import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  formatDateSlash,
  formatTimeHM,
  getPresetTimeRange,
  parseDateSlash,
  TIME_PRESET_OPTIONS,
  type TimePreset,
  type TimePresetKey,
  type TimeRangeDraft,
} from "../../lib/filters";
import {
  CheckboxVisual,
  ChevronLeftIcon,
  ChevronRightIcon,
  MiniCalendarIcon,
  MiniClockIcon,
} from "./FilterIcons";

type Props = {
  preset: TimePreset | null;
  timeRange: TimeRangeDraft | null;
  onCancel: () => void;
  onConfirm: (preset: TimePreset | null, range: TimeRangeDraft | null) => void;
};

type ActiveField = "start" | "end";

type DraftState = TimeRangeDraft & {
  preset: TimePresetKey;
  activeField: ActiveField;
  viewYear: number;
  viewMonth: number;
};

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"] as const;

function buildInitialDraft(
  preset: TimePreset | null,
  timeRange: TimeRangeDraft | null,
): DraftState {
  const base =
    preset !== null && timeRange !== null
      ? { ...timeRange }
      : { ...getPresetTimeRange("today"), followNow: false };
  const target = parseDateSlash(base.startDate);
  return {
    preset: preset ?? "all",
    ...base,
    activeField: "start",
    viewYear: target.getFullYear(),
    viewMonth: target.getMonth(),
  };
}

/**
 * 时间筛选下拉面板：快捷预设行 + 起止日期时间卡片 + 结束时间跟随当前时刻 + 6×7 交互月历。
 *
 * 面板内部操作仅更新草稿，点击「确定」才提交到筛选状态；点击「取消」、点外部或按 Esc 丢弃草稿。
 */
export function TimeFilterPanel({ preset, timeRange, onCancel, onConfirm }: Props) {
  const [draft, setDraft] = useState<DraftState>(() => buildInitialDraft(preset, timeRange));
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [shiftX, setShiftX] = useState(0);

  // 窄窗或详情列展开时，面板默认 left:0 可能超出视口右边界：测量后向左微调保持完整可见。
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (el === null) {
      return;
    }
    const updatePosition = () => {
      const rect = el.getBoundingClientRect();
      const margin = 16;
      const overflowRight = rect.right - (window.innerWidth - margin);
      if (overflowRight > 0) {
        const maxShift = Math.max(0, rect.left - margin);
        setShiftX(-Math.min(overflowRight, maxShift));
      } else {
        setShiftX(0);
      }
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, []);

  const isAll = draft.preset === "all";

  const selectPreset = (presetId: Exclude<TimePresetKey, "custom">) => {
    if (presetId === "all") {
      setDraft((current) => ({ ...current, preset: "all" }));
      return;
    }
    const range = getPresetTimeRange(presetId);
    const startObj = parseDateSlash(range.startDate);
    setDraft((current) => ({
      ...current,
      preset: presetId,
      startDate: range.startDate,
      startTime: range.startTime,
      endDate: range.endDate,
      endTime: range.endTime,
      viewYear: startObj.getFullYear(),
      viewMonth: startObj.getMonth(),
    }));
  };

  const setActiveField = (field: ActiveField) => {
    setDraft((current) => {
      if (field === "end" && current.followNow) {
        return current;
      }
      let next = current;
      if (current.preset === "all") {
        const today = getPresetTimeRange("today");
        next = {
          ...current,
          preset: "custom",
          startDate: today.startDate,
          startTime: today.startTime,
          endDate: today.endDate,
          endTime: today.endTime,
        };
      }
      const targetStr = field === "start" ? next.startDate : next.endDate;
      const targetDate = parseDateSlash(targetStr);
      return {
        ...next,
        activeField: field,
        viewYear: targetDate.getFullYear(),
        viewMonth: targetDate.getMonth(),
      };
    });
  };

  const changeTime = (field: ActiveField, value: string) => {
    if (!value) {
      return;
    }
    setDraft((current) => {
      const base =
        current.preset === "all"
          ? {
              ...current,
              ...getPresetTimeRange("today"),
            }
          : current;
      return {
        ...base,
        preset: "custom",
        startTime: field === "start" ? value : base.startTime,
        endTime: field === "end" ? value : base.endTime,
      };
    });
  };

  const toggleFollowNow = () => {
    setDraft((current) => {
      const nextFollow = !current.followNow;
      if (!nextFollow) {
        return { ...current, followNow: false };
      }
      const now = new Date();
      const nowDate = formatDateSlash(now);
      const nowTime = formatTimeHM(now);
      const nextActive: ActiveField = current.activeField === "end" ? "start" : current.activeField;
      if (current.preset === "all") {
        return {
          ...current,
          preset: "custom",
          followNow: true,
          activeField: "start",
          startDate: nowDate,
          startTime: "00:00",
          endDate: nowDate,
          endTime: nowTime,
          viewYear: now.getFullYear(),
          viewMonth: now.getMonth(),
        };
      }
      return {
        ...current,
        followNow: true,
        activeField: nextActive,
        endDate: nowDate,
        endTime: nowTime,
      };
    });
  };

  const changeMonth = (delta: number) => {
    setDraft((current) => {
      const next = new Date(current.viewYear, current.viewMonth + delta, 1);
      return {
        ...current,
        viewYear: next.getFullYear(),
        viewMonth: next.getMonth(),
      };
    });
  };

  const selectDate = (dateStr: string) => {
    setDraft((current) => {
      if (current.preset === "all") {
        const today = getPresetTimeRange("today");
        return {
          ...current,
          preset: "custom",
          startDate: dateStr,
          startTime: "00:00",
          endDate: today.endDate,
          endTime: today.endTime,
          activeField: current.followNow ? "start" : "end",
        };
      }

      if (current.activeField === "start") {
        let endDate = current.endDate;
        if (parseDateSlash(dateStr) > parseDateSlash(endDate) && !current.followNow) {
          endDate = dateStr;
        }
        return {
          ...current,
          preset: "custom",
          startDate: dateStr,
          endDate,
          activeField: current.followNow ? "start" : "end",
        };
      }

      let startDate = current.startDate;
      let endDate = dateStr;
      if (parseDateSlash(endDate) < parseDateSlash(startDate)) {
        const swapped = startDate;
        startDate = endDate;
        endDate = swapped;
      }
      return {
        ...current,
        preset: "custom",
        startDate,
        endDate,
      };
    });
  };

  const handleConfirm = () => {
    if (draft.preset === "all") {
      onConfirm(null, null);
      return;
    }
    const finalRange: TimeRangeDraft = draft.followNow
      ? {
          startDate: draft.startDate,
          startTime: draft.startTime,
          endDate: formatDateSlash(new Date()),
          endTime: formatTimeHM(new Date()),
          followNow: true,
        }
      : {
          startDate: draft.startDate,
          startTime: draft.startTime,
          endDate: draft.endDate,
          endTime: draft.endTime,
          followNow: false,
        };
    onConfirm(draft.preset, finalRange);
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(draft.viewYear, draft.viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const gridStart = new Date(draft.viewYear, draft.viewMonth, 1 - startWeekday);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();

    const startMs = parseDateSlash(draft.startDate).getTime();
    const endMs = parseDateSlash(draft.endDate).getTime();

    const cells: Array<{
      dateStr: string;
      day: number;
      isCurrentMonth: boolean;
      isFuture: boolean;
      isSelected: boolean;
      isInRange: boolean;
    }> = [];

    for (let i = 0; i < 42; i += 1) {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + i);
      date.setHours(0, 0, 0, 0);
      const dateMs = date.getTime();
      const dateStr = formatDateSlash(date);
      const isStart = !isAll && dateStr === draft.startDate;
      const isEnd = !isAll && dateStr === draft.endDate;

      cells.push({
        dateStr,
        day: date.getDate(),
        isCurrentMonth: date.getMonth() === draft.viewMonth,
        isFuture: dateMs > todayMs,
        isSelected: isStart || isEnd,
        isInRange: !isAll && dateMs > startMs && dateMs < endMs,
      });
    }
    return cells;
  }, [draft.viewYear, draft.viewMonth, draft.startDate, draft.endDate, isAll]);

  const startCardClass = isAll
    ? "fb-time-card is-muted"
    : draft.activeField === "start"
      ? "fb-time-card is-active"
      : "fb-time-card";

  const endCardClass = isAll
    ? "fb-time-card is-muted"
    : draft.followNow
      ? "fb-time-card is-disabled"
      : draft.activeField === "end"
        ? "fb-time-card is-active"
        : "fb-time-card";

  return (
    <div
      ref={panelRef}
      className="fb-dropdown fb-time-panel"
      role="dialog"
      aria-label="时间筛选"
      style={shiftX !== 0 ? { left: `${shiftX}px` } : undefined}
    >
      {/* 顶部快捷时间段按钮行 */}
      <div className="fb-time-presets">
        {TIME_PRESET_OPTIONS.map((option) => (
          <button
            key={option.key}
            type="button"
            className={`fb-preset-btn${draft.preset === option.key ? " is-active" : ""}`}
            onClick={() => selectPreset(option.key)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/* 主体：左侧起止时间与操作 + 右侧交互式月历 */}
      <div className="fb-time-body">
        <div className="fb-time-left">
          <div className="fb-time-fields">
            <div className="fb-time-hint">支持日期与时间</div>

            {/* 开始时间卡片 */}
            <div className={startCardClass} onClick={() => setActiveField("start")}>
              <div className="fb-time-card-head">
                <span className="fb-time-card-label">开始时间</span>
              </div>
              <div className="fb-time-card-row">
                <span className="fb-time-date">
                  <span>{isAll ? "不限开始" : draft.startDate}</span>
                  <MiniCalendarIcon />
                </span>
                <label
                  className="fb-time-input-wrap"
                  onClick={(event) => {
                    event.stopPropagation();
                    setActiveField("start");
                  }}
                >
                  <input
                    type="time"
                    aria-label="开始时间"
                    className="fb-time-input"
                    value={draft.startTime}
                    disabled={isAll}
                    onChange={(event) => changeTime("start", event.target.value)}
                  />
                  <MiniClockIcon />
                </label>
              </div>
            </div>

            {/* 结束时间卡片 */}
            <div className={endCardClass} onClick={() => setActiveField("end")}>
              <div className="fb-time-card-head">
                <span className="fb-time-card-label">结束时间</span>
                {draft.followNow && !isAll && <span className="fb-follow-tag">跟随当前</span>}
              </div>
              <div className="fb-time-card-row">
                <span className="fb-time-date">
                  <span>{isAll ? "不限结束" : draft.endDate}</span>
                  <MiniCalendarIcon />
                </span>
                <label
                  className="fb-time-input-wrap"
                  onClick={(event) => {
                    event.stopPropagation();
                    setActiveField("end");
                  }}
                >
                  <input
                    type="time"
                    aria-label="结束时间"
                    className="fb-time-input"
                    value={draft.endTime}
                    disabled={isAll || draft.followNow}
                    onChange={(event) => changeTime("end", event.target.value)}
                  />
                  <MiniClockIcon />
                </label>
              </div>
            </div>

            {/* 结束时间跟随当前时刻开关 */}
            <button
              type="button"
              role="checkbox"
              aria-checked={draft.followNow}
              className="fb-follow-btn"
              onClick={toggleFollowNow}
            >
              <CheckboxVisual checked={draft.followNow} />
              <span>结束时间跟随当前时刻</span>
            </button>
          </div>

          <div className="fb-time-actions">
            <button type="button" className="fb-btn-cancel" onClick={onCancel}>
              取消
            </button>
            <button type="button" className="fb-btn-confirm" onClick={handleConfirm}>
              确定
            </button>
          </div>
        </div>

        {/* 右侧：交互式月历卡片 */}
        <div className="fb-calendar">
          <div className="fb-calendar-head">
            <button
              type="button"
              className="fb-calendar-nav"
              aria-label="上个月"
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeftIcon />
            </button>
            <span className="fb-calendar-title">
              {draft.viewYear}年{draft.viewMonth + 1}月
            </span>
            <button
              type="button"
              className="fb-calendar-nav"
              aria-label="下个月"
              onClick={() => changeMonth(1)}
            >
              <ChevronRightIcon />
            </button>
          </div>

          <div className="fb-calendar-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <div key={day} className="fb-calendar-weekday">
                {day}
              </div>
            ))}
          </div>

          <div className="fb-calendar-grid">
            {calendarCells.map((cell) => {
              let cellClass = "fb-cal-day";
              if (cell.isSelected) {
                cellClass += " is-selected";
              } else if (cell.isInRange) {
                cellClass += " is-in-range";
              } else if (cell.isFuture) {
                cellClass += " is-future";
              } else if (!cell.isCurrentMonth) {
                cellClass += " is-outside";
              }
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  className={cellClass}
                  disabled={cell.isFuture}
                  aria-label={cell.dateStr}
                  aria-pressed={cell.isSelected}
                  onClick={() => selectDate(cell.dateStr)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
