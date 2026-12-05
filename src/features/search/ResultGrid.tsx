import { ItemCard, type ItemCardData } from "../library/ItemCard";
import type { SearchHit } from "../../lib/searchTypes";
import { hitToCardData } from "./hitToCard";

type Props = {
  hits: SearchHit[];
  status: "idle" | "ready" | "error";
  errorMessage: string | null;
  /** 语义通道是否就绪（降级时结果区顶部给一行说明）。 */
  semanticReady: boolean;
  total: number;
  onOpen: (item: ItemCardData) => void;
  selectedId: string | null;
  /** 多选模式：卡片点击切换选中，列表与检索结果共用同一套交互。 */
  selectionMode?: boolean;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (item: ItemCardData, shift: boolean) => void;
};

/**
 * 检索结果网格：与普通浏览态共享完全一致的极简卡片排版（不在卡片展示白盒命中结果，
 * 完整双路命中解释统一在右侧详情页查看）。
 */
export function ResultGrid({
  hits,
  status,
  errorMessage,
  semanticReady,
  total,
  onOpen,
  selectedId,
  selectionMode = false,
  selectedIds,
  onToggleSelect,
}: Props) {
  if (status === "error") {
    return (
      <div className="alert" role="alert">
        <span>检索失败：{errorMessage ?? "未知错误"}</span>
      </div>
    );
  }

  if (status === "ready" && hits.length === 0) {
    return (
      <div className="search-empty" role="status">
        <p>没有符合条件的素材。</p>
        <p className="hint">
          试着去掉一个条件（比如标签或时间），或者换一个更短的说法。
          {!semanticReady && " 语义检索当前不可用，只按字面与条件匹配。"}
        </p>
      </div>
    );
  }

  return (
    <>
      {!semanticReady && (
        <p className="search-degraded-note" role="status">
          语义检索未就绪：结果只来自字面与条件匹配。
        </p>
      )}
      <ul className="grid" aria-label="检索结果">
        {hits.map((hit) => {
          const card = hitToCardData(hit);
          return (
            <li key={hit.item.id} className="grid-cell">
              <ItemCard
                item={card}
                onOpen={onOpen}
                selected={
                  selectionMode
                    ? (selectedIds?.has(hit.item.id) ?? false)
                    : hit.item.id === selectedId
                }
                selectionMode={selectionMode}
                onToggleSelect={onToggleSelect}
              />
            </li>
          );
        })}
      </ul>
      <p className="search-total">
        命中 {total} 项{hits.length < total ? `（显示前 ${hits.length} 项）` : ""}
      </p>
    </>
  );
}
