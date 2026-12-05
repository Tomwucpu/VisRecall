/**
 * 检索相关的类型别名：组件只从这里取类型，避免各处重复写 `*_Serialize` 后缀。
 */
import type {
  ExplanationDto,
  ItemDto,
  ParsedQueryDto,
  ProbeOutcomeDto,
  SearchHitDto,
  SearchResponseDto,
} from "./bindings";

export type { ExplanationDto, ParsedQueryDto, ProbeOutcomeDto };

/** 一条命中：素材 DTO + 分数 + 解释。 */
export type SearchHit = SearchHitDto;

/** 检索响应（`queryId` 对应 `queries` 表里的评测记录）。 */
export type SearchResponse = SearchResponseDto;

/** 检索状态：`idle` 空查询、`ready` 有结果、`error` 失败。 */
export type SearchStatus = "idle" | "ready" | "error";

export type { ItemDto };

export type SnippetSegment = {
  text: string;
  hit: boolean;
};

/**
 * 将后端 FTS snippet 中的 `«...»` 标记安全切分为普通文本与高亮片段。
 * 绝不使用 `dangerouslySetInnerHTML`，确保原文中的特殊字符或 HTML 标签由 React 自动转义。
 */
export function parseSnippetSegments(snippet: string): SnippetSegment[] {
  const segments: SnippetSegment[] = [];
  let cursor = 0;
  while (cursor < snippet.length) {
    const start = snippet.indexOf("«", cursor);
    if (start === -1) {
      if (cursor < snippet.length) {
        segments.push({ text: snippet.slice(cursor), hit: false });
      }
      break;
    }
    const end = snippet.indexOf("»", start + 1);
    if (end === -1) {
      segments.push({ text: snippet.slice(cursor), hit: false });
      break;
    }
    if (start > cursor) {
      segments.push({ text: snippet.slice(cursor, start), hit: false });
    }
    const marked = snippet.slice(start + 1, end);
    if (marked.length > 0) {
      segments.push({ text: marked, hit: true });
    }
    cursor = end + 1;
  }
  return segments;
}

/**
 * 把 chip 对应的字样从查询串里删掉（保留其余词与空白规整）。
 *
 * chip 文本是展示用的中文（「橙色」「来自 chrome」），与原文可能不完全一致，
 * 所以按「chip 内容里出现过的原词」逐个尝试删除；一个都删不掉时原样返回，
 * 由调用方决定是否重搜（避免一个失误的删除把整条查询清空）。
 */
export function stripChip(raw: string, chip: string): string {
  const text = chip.trim();
  if (text.length === 0) {
    return raw;
  }

  // chip 是展示文案，尝试几种「原文里可能的写法」：整体、去前缀（来自/#）
  const candidates = new Set<string>([text]);
  if (text.startsWith("来自 ")) {
    const app = text.slice(3).trim();
    candidates.add(app);
    candidates.add(`来自${app}`);
  }
  if (text.startsWith("#")) {
    candidates.add(text.slice(1));
    candidates.add(`tag:${text.slice(1)}`);
  }

  // 长候选优先：`tag:工作` 必须整体删除，否则先删 `工作` 会留下 `tag:` 残渣
  const ordered = [...candidates].sort((a, b) => b.length - a.length);
  for (const candidate of ordered) {
    if (candidate.length === 0) {
      continue;
    }
    const next = raw.replace(candidate, " ");
    if (next !== raw) {
      return next.replace(/\s{2,}/g, " ").trim();
    }
  }
  // 一个都删不掉（例如「时间」chip 对应的词已被解析器吞掉）：保持原样
  return raw;
}
