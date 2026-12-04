import type { FilterChip } from "../../lib/filters";
import { CategoryIcon, CloseXIcon, ResetIcon } from "./FilterIcons";

type Props = {
  chips: FilterChip[];
  onRemove: (chipId: string) => void;
  onClear: () => void;
};

/**
 * 已选筛选条件展示条（贴合在筛选栏卡片底部，仅当存在生效筛选条件时展开）。
 *
 * 与 `QueryChips` 分开渲染：关键词条件由检索解析器产生（移除要改写原始查询串），
 * 结构条件由前端状态驱动，两套语义混在一行会互相污染。
 */
export function ActiveFilterChips({ chips, onRemove, onClear }: Props) {
  if (chips.length === 0) {
    return null;
  }

  return (
    <div className="fb-active-bar" role="group" aria-label="生效的筛选条件">
      <span className="fb-active-label">已筛选：</span>
      <div className="fb-active-chips">
        {chips.map((chip) => (
          <span key={chip.id} className="fb-chip">
            <span className="fb-chip-icon" title={chip.prefix} aria-label={chip.prefix}>
              <CategoryIcon category={chip.category} size={12} />
            </span>
            <span className="fb-chip-text">{chip.label}</span>
            <button
              type="button"
              className="fb-chip-remove"
              aria-label={`移除 ${chip.prefix}：${chip.label}`}
              title={`移除 ${chip.prefix}：${chip.label}`}
              onClick={() => onRemove(chip.id)}
            >
              <CloseXIcon size={11} />
            </button>
          </span>
        ))}
      </div>
      <button type="button" className="fb-reset-btn" onClick={onClear}>
        <ResetIcon />
        <span>重置筛选</span>
      </button>
    </div>
  );
}
