import type { Lang } from "../i18n";
import {
  MOCK_ITEMS,
  type MockColor,
  type MockFacet,
  type MockItem,
  type TimeBucket,
} from "./mockData";

export type HitKind = "fts" | "semantic" | "hybrid" | "filter";

export type MockSearchHit = {
  item: MockItem;
  score: number;
  hitKind: HitKind;
  matchedTerms: string[];
  matchedFacets: string[];
  matchedFilters: string[];
  semanticScore: number | null;
  highlightCount: number;
};

export type MockSearchResult = {
  query: string;
  hits: MockSearchHit[];
  activeFilters: string[];
  activeFacets: string[];
};

const COLOR_MAP: Record<string, { value: MockColor; zh: string; en: string }> = {
  橙色: { value: "orange", zh: "橙色", en: "orange" },
  橙: { value: "orange", zh: "橙色", en: "orange" },
  orange: { value: "orange", zh: "橙色", en: "orange" },
  ochre: { value: "orange", zh: "橙色", en: "orange" },
  蓝色: { value: "blue", zh: "蓝色", en: "blue" },
  蓝: { value: "blue", zh: "蓝色", en: "blue" },
  blue: { value: "blue", zh: "蓝色", en: "blue" },
  绿色: { value: "green", zh: "绿色", en: "green" },
  green: { value: "green", zh: "绿色", en: "green" },
};

const FACET_MAP: Record<string, { value: MockFacet; zh: string; en: string }> = {
  图表: { value: "chart", zh: "图表", en: "chart" },
  折线图: { value: "chart", zh: "图表", en: "chart" },
  柱状图: { value: "chart", zh: "图表", en: "chart" },
  chart: { value: "chart", zh: "图表", en: "chart" },
  graph: { value: "chart", zh: "图表", en: "chart" },
  公式: { value: "formula", zh: "公式", en: "formula" },
  formula: { value: "formula", zh: "公式", en: "formula" },
  equation: { value: "formula", zh: "公式", en: "formula" },
  界面: { value: "ui", zh: "界面", en: "UI" },
  ui: { value: "ui", zh: "界面", en: "UI" },
  代码: { value: "code", zh: "代码", en: "code" },
  code: { value: "code", zh: "代码", en: "code" },
};

const STOP_WORDS = new Set([
  "的",
  "那个",
  "那段",
  "这个",
  "上",
  "里",
  "中",
  "一个",
  "the",
  "from",
  "on",
  "a",
  "an",
  "in",
  "of",
  "to",
  "with",
]);

function extractFreeTerms(rest: string): string[] {
  const cleaned = rest.replace(/[，。！？、,.;:()（）]/g, " ").trim();
  if (!cleaned) {
    return [];
  }
  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    const lower = part.toLowerCase();
    if (!lower || STOP_WORDS.has(lower)) {
      continue;
    }
    // 中文短句拆分为常用词干与双字词，模拟轻量分词
    if (/[\u4e00-\u9fa5]/.test(lower)) {
      const stripped = lower
        .replace(/上周|昨天|两周前|那个|那段|上的|里的|的|里|上/g, " ")
        .trim();
      for (const seg of stripped.split(/\s+/)) {
        if (!seg) continue;
        // 识别常见双字关键词
        const known = [
          "橙色",
          "蓝色",
          "绿色",
          "图表",
          "折线",
          "柱状",
          "竞品",
          "报销",
          "发票",
          "登录页",
          "登录",
          "白板",
          "公式",
          "推导",
          "水墨",
          "内存",
          "代码",
          "论文",
          "会议",
          "托盘",
        ];
        let matchedAny = false;
        for (const kw of known) {
          if (seg.includes(kw)) {
            tokens.push(kw);
            matchedAny = true;
          }
        }
        if (!matchedAny) {
          tokens.push(seg);
        }
      }
    } else {
      tokens.push(lower);
    }
  }
  return Array.from(new Set(tokens));
}

/** 模拟 VisRecall 三路召回（硬过滤 + FTS + 语义 + 视觉软命中）与 RRF 排序 */
export function matchQuery(rawQuery: string, lang: Lang): MockSearchResult {
  const query = rawQuery.trim();
  if (!query) {
    return {
      query: "",
      hits: MOCK_ITEMS.map((item) => ({
        item,
        score: 1,
        hitKind: "filter",
        matchedTerms: [],
        matchedFacets: [],
        matchedFilters: [],
        semanticScore: null,
        highlightCount: 0,
      })),
      activeFilters: [],
      activeFacets: [],
    };
  }

  let rest = query;
  const appFilters: string[] = [];
  const tagFilters: string[] = [];
  const exactPhrases: string[] = [];
  let timeFilter: { bucket: TimeBucket; label: string } | null = null;

  // 1. 解析引号精确词组
  rest = rest.replace(/"([^"]+)"|“([^”]+)”|「([^」]+)」/g, (_, a, b, c) => {
    const phrase = (a || b || c || "").trim();
    if (phrase) {
      exactPhrases.push(phrase);
    }
    return " ";
  });

  // 2. 解析 app:应用
  rest = rest.replace(/app:([^\s]+)/gi, (_, appName: string) => {
    appFilters.push(appName.trim());
    return " ";
  });

  // 3. 解析 #标签
  rest = rest.replace(/#([^\s#]+)/g, (_, tagName: string) => {
    tagFilters.push(tagName.trim());
    return " ";
  });

  // 4. 解析时间硬条件
  if (/上周|last\s+week/i.test(rest)) {
    timeFilter = { bucket: "last_week", label: lang === "zh" ? "上周" : "last week" };
    rest = rest.replace(/上周|last\s+week/gi, " ");
  } else if (/昨天|yesterday/i.test(rest)) {
    timeFilter = { bucket: "yesterday", label: lang === "zh" ? "昨天" : "yesterday" };
    rest = rest.replace(/昨天|yesterday/gi, " ");
  } else if (/两周前|two\s+weeks?\s+ago/i.test(rest)) {
    timeFilter = { bucket: "two_weeks_ago", label: lang === "zh" ? "两周前" : "2 weeks ago" };
    rest = rest.replace(/两周前|two\s+weeks?\s+ago/gi, " ");
  }

  const freeTerms = extractFreeTerms(rest);

  // 5. 识别视觉/颜色软条件（不从自由词剥离，与真实 search crate 一致）
  const colorFacets: { value: MockColor; label: string }[] = [];
  const typeFacets: { value: MockFacet; label: string }[] = [];
  const activeFacets: string[] = [];

  for (const term of freeTerms) {
    const col = COLOR_MAP[term];
    if (col && !colorFacets.some((c) => c.value === col.value)) {
      const label = lang === "zh" ? col.zh : col.en;
      colorFacets.push({ value: col.value, label });
      activeFacets.push(label);
    }
    const fac = FACET_MAP[term];
    if (fac && !typeFacets.some((f) => f.value === fac.value)) {
      const label = lang === "zh" ? fac.zh : fac.en;
      typeFacets.push({ value: fac.value, label });
      activeFacets.push(label);
    }
  }

  const activeFilters: string[] = [
    ...appFilters.map((a) => `app:${a}`),
    ...tagFilters.map((t) => `#${t}`),
    ...exactPhrases.map((p) => `"${p}"`),
    ...(timeFilter ? [timeFilter.label] : []),
  ];

  const scored: MockSearchHit[] = [];

  for (const item of MOCK_ITEMS) {
    const loc = item[lang];
    const other = item[lang === "zh" ? "en" : "zh"];
    const corpus = `${loc.title} ${loc.summary} ${loc.ocr} ${loc.tags.join(" ")}`.toLowerCase();
    const bilingualCorpus = `${corpus} ${other.title} ${other.ocr}`.toLowerCase();

    // 硬条件过滤
    if (appFilters.length > 0) {
      const appOk = appFilters.every((af) => {
        const needle = af.toLowerCase();
        return (
          loc.sourceApp.toLowerCase().includes(needle) ||
          other.sourceApp.toLowerCase().includes(needle)
        );
      });
      if (!appOk) continue;
    }

    if (tagFilters.length > 0) {
      const tagOk = tagFilters.every((tf) => {
        const needle = tf.toLowerCase();
        return (
          loc.tags.some((t) => t.toLowerCase() === needle) ||
          other.tags.some((t) => t.toLowerCase() === needle)
        );
      });
      if (!tagOk) continue;
    }

    if (exactPhrases.length > 0) {
      const phraseOk = exactPhrases.every((p) => bilingualCorpus.includes(p.toLowerCase()));
      if (!phraseOk) continue;
    }

    if (timeFilter && item.timeBucket !== timeFilter.bucket) {
      continue;
    }

    // FTS 字面命中
    const matchedTerms: string[] = [];
    let ftsScore = 0;
    for (const phrase of exactPhrases) {
      matchedTerms.push(phrase);
      ftsScore += 2.2;
    }
    for (const term of freeTerms) {
      if (COLOR_MAP[term] || FACET_MAP[term]) {
        // 如果正文中真的也出现颜色/类型词，也计入 FTS
        if (corpus.includes(term)) {
          ftsScore += 0.6;
        }
        continue;
      }
      if (loc.title.toLowerCase().includes(term) || loc.ocr.toLowerCase().includes(term)) {
        matchedTerms.push(term);
        ftsScore += 1.6;
      } else if (loc.summary.toLowerCase().includes(term)) {
        matchedTerms.push(term);
        ftsScore += 1.0;
      }
    }

    // 语义召回（不要求字面出现在 OCR 中）
    let semanticHits = 0;
    for (const term of freeTerms) {
      if (
        loc.semanticKeywords.some((kw) => kw.toLowerCase().includes(term) || term.includes(kw.toLowerCase())) ||
        other.semanticKeywords.some((kw) => kw.toLowerCase().includes(term))
      ) {
        semanticHits += 1;
      }
    }
    const semanticScore =
      semanticHits > 0
        ? Math.min(0.94, Number((0.68 + semanticHits * 0.08).toFixed(2)))
        : null;

    // 软条件加分（不排斥）
    const matchedFacets: string[] = [];
    let facetScore = 0;
    for (const cf of colorFacets) {
      if (item.colors.includes(cf.value)) {
        matchedFacets.push(cf.label);
        facetScore += 0.9;
      }
    }
    for (const tf of typeFacets) {
      if (item.facets.includes(tf.value)) {
        matchedFacets.push(tf.label);
        facetScore += 0.7;
      }
    }

    const hasFreeTerms = freeTerms.length > 0;
    // 若用户输了自由词，则至少要在 FTS / 语义 / 软条件中命中其一
    if (hasFreeTerms && ftsScore === 0 && semanticHits === 0 && facetScore === 0) {
      continue;
    }

    // RRF 风格合成得分（FTS + 语义 + 0.6 * 软条件）
    const totalScore = ftsScore + (semanticScore ?? 0) * 1.4 + facetScore * 0.85 + (activeFilters.length > 0 ? 0.5 : 0);

    let hitKind: HitKind = "filter";
    if (ftsScore > 0 && (semanticScore !== null || matchedFacets.length > 0)) {
      hitKind = "hybrid";
    } else if (ftsScore > 0) {
      hitKind = "fts";
    } else if (semanticScore !== null) {
      hitKind = "semantic";
    }

    scored.push({
      item,
      score: totalScore,
      hitKind,
      matchedTerms: Array.from(new Set(matchedTerms)),
      matchedFacets,
      matchedFilters: [...activeFilters],
      semanticScore,
      highlightCount:
        ftsScore > 0 || semanticScore !== null ? item.ocrBoxes.length : 0,
    });
  }

  scored.sort((a, b) => b.score - a.score);

  return {
    query,
    hits: scored,
    activeFilters,
    activeFacets,
  };
}
