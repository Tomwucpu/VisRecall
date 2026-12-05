import type { ItemCardData } from "../library/ItemCard";
import type { SearchHit } from "../../lib/searchTypes";
import { toThumbSrc } from "../../lib/format";
import { hueForColor } from "../../lib/hue";

/**
 * 检索命中 → 卡片数据。
 *
 * 单独成文件：`ResultGrid` 与 `App`（详情/多选）都要把命中转成卡片；
 * 卡片不再展示白盒索引结果（仅在右侧详情页呈现），因此直接输出标准 `ItemCardData`。
 */
export function hitToCardData(hit: SearchHit): ItemCardData {
  const item = hit.item;
  return {
    id: item.id,
    kind: item.kind,
    status: item.status,
    capturedAt: item.capturedAt,
    // DTO 的可选字段在这里统一成 `null`，避免卡片里出现 `undefined` 分支
    sourceApp: item.sourceApp ?? null,
    sourceTitle: item.sourceTitle ?? null,
    title: item.title ?? null,
    // 检索命中的 item 是原始 ItemDto：和 useItems 一样必须转成可加载的协议地址。
    thumbUrl: toThumbSrc(item.thumbUrl ?? null),
    hue: hueForColor(item.primaryColor),
    preview: item.preview ?? null,
    referenceStatus: item.referenceStatus ?? null,
  };
}
