import { useEffect, useId, useMemo, useRef, useState } from "react";
import { kindLabel, statusLabel } from "../../lib/format";
import {
  KIND_OPTIONS,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  type FilterPillKey,
  type SortOption,
} from "../../lib/filters";
import { ActiveFilterChips } from "./ActiveFilterChips";
import {
  CategoryIcon,
  CheckboxVisual,
  CheckMarkIcon,
  ChevronDownIcon,
  CloseXIcon,
  FilterIcon,
  SearchIcon,
  SelectModeIcon,
  SortIcon,
} from "./FilterIcons";
import { TimeFilterPanel } from "./TimeFilterPanel";
import type { ItemFiltersController } from "./useItemFilters";

type DropdownKey = FilterPillKey | "sort";

type Props = {
  controller: ItemFiltersController;
  /** 侧栏标签云（没有标签时面板显示占位）。 */
  tagOptions: string[];
  /** 筛选按钮旁的数量徽标文案（如「24 项」/「已加载 12 项」/「命中 8 项」）。 */
  countLabel?: string;
  /** 当前排序方式（与 `onSortChange` 成对传入时展示排序切换下拉）。 */
  sort?: SortOption;
  onSortChange?: (sort: SortOption) => void;
  /** 多选模式状态（与 `onToggleSelectionMode` 成对传入时展示选择按钮）。 */
  selectionMode?: boolean;
  onToggleSelectionMode?: () => void;
  /** 是否在卡片底部内嵌已选筛选条件条，默认 `true`。 */
  showActiveBar?: boolean;
  /** 初始是否展开四维筛选区，默认 `false`（折叠）。 */
  defaultExpanded?: boolean;
};

/** 复选行：视觉复刻原型圆角复选框，同时保留原生 `<input type="checkbox">` 无障碍语义。 */
function CheckRow({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <label className={`fb-option${checked ? " is-checked" : ""}`}>
      <input type="checkbox" className="sr-only" checked={checked} onChange={onChange} />
      <CheckboxVisual checked={checked} />
      <span className="fb-option-label">{label}</span>
    </label>
  );
}

/**
 * 可折叠两层卡片式素材筛选栏：
 * - 顶行常驻：左侧「筛选」折叠开关（带条件数角标）+ 计数胶囊，右侧排序与选择；
 * - 中层可折叠：四维筛选下拉（类型 / 时间 / 标签 / 状态），默认折叠；
 * - 底行条件条：存在生效筛选条件时始终展示，折叠态下亦可直接移除或重置。
 */
export function FilterBar({
  controller,
  tagOptions,
  countLabel,
  sort,
  onSortChange,
  selectionMode = false,
  onToggleSelectionMode,
  showActiveBar = true,
  defaultExpanded = false,
}: Props) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [open, setOpen] = useState<DropdownKey | null>(null);
  const [tagKeyword, setTagKeyword] = useState("");
  const panelId = useId();
  const rootRef = useRef<HTMLElement | null>(null);
  const tagSearchRef = useRef<HTMLInputElement | null>(null);
  const buttons = useRef<Partial<Record<DropdownKey, HTMLButtonElement | null>>>({});

  // 点击面板外关闭当前展开的下拉框。
  useEffect(() => {
    if (open === null) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  // 打开标签面板时自动聚焦搜索框；关闭后清空搜索词。
  useEffect(() => {
    if (open === "tags") {
      const timer = window.setTimeout(() => {
        tagSearchRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    }
    setTagKeyword("");
  }, [open]);

  const toggle = (key: DropdownKey) => {
    setOpen((current) => {
      if (current === key) {
        buttons.current[key]?.focus();
        return null;
      }
      return key;
    });
  };

  const close = () => {
    const key = open;
    setOpen(null);
    if (key !== null) {
      buttons.current[key]?.focus();
    }
  };

  const toggleExpanded = () => {
    setExpanded((current) => !current);
    setOpen(null);
  };

  const { state, counts, timeLabel } = controller;
  const activeFilterCount = controller.chips.length;

  const trimmedKeyword = tagKeyword.trim();
  const filteredTags = useMemo(() => {
    if (trimmedKeyword.length === 0) {
      return tagOptions;
    }
    const lower = trimmedKeyword.toLowerCase();
    return tagOptions.filter((tag) => tag.toLowerCase().includes(lower));
  }, [tagOptions, trimmedKeyword]);

  const currentSortLabel =
    SORT_OPTIONS.find((item) => item.id === (sort ?? "latest"))?.label ?? "最新添加";

  const hasRight = onSortChange !== undefined || onToggleSelectionMode !== undefined;

  return (
    <section
      aria-label="素材筛选栏"
      className="fb-card"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open !== null) {
          event.stopPropagation();
          close();
        }
      }}
    >
      {/* 顶行（常驻）：左侧筛选折叠开关 + 计数，右侧排序 + 选择 */}
      <div className="fb-toolbar">
        <div className="fb-head">
          <button
            type="button"
            className={`fb-toggle-btn${expanded ? " is-expanded" : ""}${activeFilterCount > 0 ? " is-active" : ""}`}
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={toggleExpanded}
          >
            <FilterIcon />
            <span className="fb-toggle-label">筛选</span>
            {activeFilterCount > 0 && (
              <span className="fb-trigger-badge">{activeFilterCount}</span>
            )}
            <ChevronDownIcon open={expanded} />
          </button>
          {countLabel !== undefined && <span className="fb-count">{countLabel}</span>}
        </div>

        {/* 右侧：排序切换 + 选择按钮 */}
        {hasRight && (
          <div className="fb-right">
            {onSortChange !== undefined && (
              <div className="fb-dropdown-wrap">
                <button
                  ref={(node) => {
                    buttons.current.sort = node;
                  }}
                  type="button"
                  className="fb-sort-trigger"
                  aria-expanded={open === "sort"}
                  aria-haspopup="dialog"
                  aria-label={`排序：${currentSortLabel}`}
                  onClick={() => toggle("sort")}
                >
                  <SortIcon />
                  <span className="fb-sort-label">{currentSortLabel}</span>
                  <ChevronDownIcon open={open === "sort"} />
                </button>

                {open === "sort" && (
                  <div
                    className="fb-dropdown fb-dropdown-right fb-panel-sort"
                    role="dialog"
                    aria-label="排列顺序"
                  >
                    <div className="fb-panel-head">
                      <span className="fb-panel-title">排列顺序</span>
                    </div>
                    <div className="fb-option-list">
                      {SORT_OPTIONS.map((option) => {
                        const active = (sort ?? "latest") === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            className={`fb-sort-option${active ? " is-active" : ""}`}
                            aria-pressed={active}
                            onClick={() => {
                              onSortChange(option.id);
                              close();
                            }}
                          >
                            <span>{option.label}</span>
                            {active && <CheckMarkIcon />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {onToggleSelectionMode !== undefined && (
              <button
                type="button"
                className={`fb-select-btn${selectionMode ? " is-active" : ""}`}
                aria-pressed={selectionMode}
                onClick={onToggleSelectionMode}
              >
                <SelectModeIcon />
                <span>{selectionMode ? "退出选择" : "选择"}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 中层（可折叠）：四维筛选下拉（类型 / 时间 / 标签 / 状态） */}
      {expanded && (
        <div id={panelId} className="fb-filters-row" role="group" aria-label="筛选条件">
          <div className="fb-filters">
            {/* 1. 类型（多选） */}
            <div className="fb-dropdown-wrap">
              <button
                ref={(node) => {
                  buttons.current.kinds = node;
                }}
                type="button"
                className={`fb-trigger${counts.kinds > 0 ? " is-active" : ""}`}
                aria-expanded={open === "kinds"}
                aria-haspopup="dialog"
                onClick={() => toggle("kinds")}
              >
                <CategoryIcon category="kinds" />
                <span className="fb-trigger-label">类型</span>
                {counts.kinds > 0 && <span className="fb-trigger-badge">{counts.kinds}</span>}
                <ChevronDownIcon open={open === "kinds"} />
              </button>

              {open === "kinds" && (
                <div className="fb-dropdown fb-panel-type" role="dialog" aria-label="类型筛选">
                  <div className="fb-panel-head">
                    <span className="fb-panel-title">素材类型（可多选）</span>
                    <button
                      type="button"
                      className="fb-panel-clear"
                      onClick={() => controller.clearKinds()}
                    >
                      清空
                    </button>
                  </div>
                  <div className="fb-option-list">
                    {KIND_OPTIONS.map((kind) => (
                      <CheckRow
                        key={kind}
                        checked={state.kinds.includes(kind)}
                        label={kindLabel(kind)}
                        onChange={() => controller.toggleKind(kind)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 2. 时间（快捷预设 + 起止日期时间 + 日历面板） */}
            <div className="fb-dropdown-wrap">
              <button
                ref={(node) => {
                  buttons.current.time = node;
                }}
                type="button"
                className={`fb-trigger${counts.time > 0 ? " is-active" : ""}`}
                aria-expanded={open === "time"}
                aria-haspopup="dialog"
                onClick={() => toggle("time")}
              >
                <CategoryIcon category="time" />
                <span className="fb-trigger-label">{timeLabel ?? "时间"}</span>
                <ChevronDownIcon open={open === "time"} />
              </button>

              {open === "time" && (
                <TimeFilterPanel
                  preset={state.preset}
                  timeRange={state.timeRange}
                  onCancel={close}
                  onConfirm={(nextPreset, nextRange) => {
                    controller.applyTimeSelection(nextPreset, nextRange);
                    close();
                  }}
                />
              )}
            </div>

            {/* 3. 标签（多选 + 实时搜索） */}
            <div className="fb-dropdown-wrap">
              <button
                ref={(node) => {
                  buttons.current.tags = node;
                }}
                type="button"
                className={`fb-trigger${counts.tags > 0 ? " is-active" : ""}`}
                aria-expanded={open === "tags"}
                aria-haspopup="dialog"
                onClick={() => toggle("tags")}
              >
                <CategoryIcon category="tags" />
                <span className="fb-trigger-label">标签</span>
                {counts.tags > 0 && <span className="fb-trigger-badge">{counts.tags}</span>}
                <ChevronDownIcon open={open === "tags"} />
              </button>

              {open === "tags" && (
                <div className="fb-dropdown fb-panel-tag" role="dialog" aria-label="标签筛选">
                  <div className="fb-tag-search-box">
                    <div className="fb-tag-search-inner">
                      <SearchIcon />
                      <input
                        ref={tagSearchRef}
                        type="text"
                        className="fb-tag-search-input"
                        placeholder="搜索标签..."
                        aria-label="搜索标签"
                        autoComplete="off"
                        value={tagKeyword}
                        onChange={(event) => setTagKeyword(event.target.value)}
                      />
                      {tagKeyword.length > 0 && (
                        <button
                          type="button"
                          className="fb-tag-search-clear"
                          aria-label="清空搜索"
                          onClick={() => {
                            setTagKeyword("");
                            tagSearchRef.current?.focus();
                          }}
                        >
                          <CloseXIcon size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="fb-option-list fb-tag-list">
                    {tagOptions.length === 0 ? (
                      <div className="fb-panel-empty">还没有标签</div>
                    ) : filteredTags.length === 0 ? (
                      <div className="fb-panel-empty">未找到匹配「{trimmedKeyword}」的标签</div>
                    ) : (
                      filteredTags.map((tag) => (
                        <CheckRow
                          key={tag}
                          checked={state.tags.includes(tag)}
                          label={tag}
                          onChange={() => controller.toggleTag(tag)}
                        />
                      ))
                    )}
                  </div>

                  <div className="fb-tag-foot">
                    <span className="fb-tag-selected-info">已选 {counts.tags} 项</span>
                    <button
                      type="button"
                      className="fb-tag-clear-btn"
                      onClick={() => controller.clearTags()}
                    >
                      清空已选
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. 状态（多选） */}
            <div className="fb-dropdown-wrap">
              <button
                ref={(node) => {
                  buttons.current.statuses = node;
                }}
                type="button"
                className={`fb-trigger${counts.statuses > 0 ? " is-active" : ""}`}
                aria-expanded={open === "statuses"}
                aria-haspopup="dialog"
                onClick={() => toggle("statuses")}
              >
                <CategoryIcon category="statuses" />
                <span className="fb-trigger-label">状态</span>
                {counts.statuses > 0 && <span className="fb-trigger-badge">{counts.statuses}</span>}
                <ChevronDownIcon open={open === "statuses"} />
              </button>

              {open === "statuses" && (
                <div className="fb-dropdown fb-panel-status" role="dialog" aria-label="状态筛选">
                  <div className="fb-panel-head">
                    <span className="fb-panel-title">素材状态（可多选）</span>
                    <button
                      type="button"
                      className="fb-panel-clear"
                      onClick={() => controller.clearStatuses()}
                    >
                      清空
                    </button>
                  </div>
                  <div className="fb-option-list">
                    {STATUS_OPTIONS.map((status) => (
                      <CheckRow
                        key={status}
                        checked={state.statuses.includes(status)}
                        label={statusLabel(status)}
                        onChange={() => controller.toggleStatus(status)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 已选筛选条件展示条（仅当存在筛选条件时自动展开，折叠态下亦保持可见） */}
      {showActiveBar && (
        <ActiveFilterChips
          chips={controller.chips}
          onRemove={controller.removeChip}
          onClear={controller.clear}
        />
      )}
    </section>
  );
}
