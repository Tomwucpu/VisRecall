import type { Lang } from "../i18n";

export type MockColor = "orange" | "blue" | "green" | "purple" | "paper";
export type MockFacet = "chart" | "formula" | "ui" | "chat" | "code";
export type TimeBucket = "yesterday" | "this_week" | "last_week" | "two_weeks_ago";

export type OcrBox = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export type MockItemLocale = {
  title: string;
  sourceApp: string;
  timeLabel: string;
  tags: readonly string[];
  summary: string;
  ocr: string;
  semanticKeywords: readonly string[];
};

export type MockArtKind =
  | "orange-chart"
  | "wechat-reimburse"
  | "login-ui"
  | "whiteboard-formula"
  | "ablation-bars"
  | "wechat-invoice"
  | "ink-tokens"
  | "rust-code"
  | "meeting-notes"
  | "blue-memory"
  | "login-dark"
  | "paper-arch";

export type MockItem = {
  id: string;
  code: string;
  kind: "image" | "text";
  art: MockArtKind;
  hue: string;
  colors: readonly MockColor[];
  facets: readonly MockFacet[];
  timeBucket: TimeBucket;
  ocrBoxes: readonly OcrBox[];
  zh: MockItemLocale;
  en: MockItemLocale;
};

export const MOCK_ITEMS: readonly MockItem[] = [
  {
    id: "item-chart-orange",
    code: "VR-0142",
    kind: "image",
    art: "orange-chart",
    hue: "var(--hue-ochre)",
    colors: ["orange"],
    facets: ["chart"],
    timeBucket: "last_week",
    ocrBoxes: [
      { x: 11, y: 14, w: 46, h: 12 },
      { x: 64, y: 27, w: 22, h: 12 },
    ],
    zh: {
      title: "竞品留存率对比折线图",
      sourceApp: "Chrome",
      timeLabel: "上周四",
      tags: ["竞品", "图表"],
      summary: "橙色折线展示 Q3 新用户次月留存提升至 68%，高于行业中位线。",
      ocr: "Q3 用户留存趋势 · 竞品 A 68.4% · 环比 +12.6% · 10月增长拐点",
      semanticKeywords: ["留存", "增长", "趋势", "竞品页面", "橙色", "图表", "折线"],
    },
    en: {
      title: "Competitor Q3 retention line chart",
      sourceApp: "Chrome",
      timeLabel: "Last Thu",
      tags: ["competitor", "chart"],
      summary: "Warm ochre line plot showing Q3 cohort retention climbing to 68.4%.",
      ocr: "Q3 Retention Curve · Product A 68.4% · +12.6% MoM · October inflection",
      semanticKeywords: ["retention", "growth", "trend", "orange", "ochre", "chart", "line"],
    },
  },
  {
    id: "item-wechat-reimburse",
    code: "VR-0139",
    kind: "image",
    art: "wechat-reimburse",
    hue: "var(--hue-jade)",
    colors: ["green"],
    facets: ["chat"],
    timeBucket: "this_week",
    ocrBoxes: [
      { x: 16, y: 24, w: 62, h: 16 },
      { x: 24, y: 54, w: 58, h: 15 },
    ],
    zh: {
      title: "差旅报销流程确认截图",
      sourceApp: "微信",
      timeLabel: "3 天前",
      tags: ["报销", "行政"],
      summary: "财务同事在微信群回复：周五前上传电子发票即可走本月报销批次。",
      ocr: "林财务：差旅报销单请附电子发票 PDF，本周五 17:00 前提交审批。",
      semanticKeywords: ["财务", "发票", "审批", "报销", "聊天记录", "微信"],
    },
    en: {
      title: "Travel reimbursement confirmation chat",
      sourceApp: "WeChat",
      timeLabel: "3 days ago",
      tags: ["reimbursement", "admin"],
      summary: "Finance confirmed in WeChat to attach e-invoices before Friday 5 PM.",
      ocr: "Finance: Attach PDF e-invoices to your travel reimbursement form before Fri 17:00.",
      semanticKeywords: ["finance", "expense", "invoice", "approval", "reimbursement", "chat"],
    },
  },
  {
    id: "item-design-login",
    code: "VR-0136",
    kind: "image",
    art: "login-ui",
    hue: "var(--hue-slate)",
    colors: ["blue"],
    facets: ["ui"],
    timeBucket: "this_week",
    ocrBoxes: [
      { x: 30, y: 18, w: 40, h: 13 },
      { x: 24, y: 66, w: 52, h: 14 },
    ],
    zh: {
      title: "极简登录页初稿 · 留白版",
      sourceApp: "Figma",
      timeLabel: "5 天前",
      tags: ["设计", "界面"],
      summary: "低饱和宣纸底登录页方案，采用单栏居中表单与弱边框输入框。",
      ocr: "登录页 · 欢迎回到工作区 · 使用邮箱继续 · 单点登录",
      semanticKeywords: ["登录", "表单", "视觉稿", "页面", "留白", "ui"],
    },
    en: {
      title: "Minimal login page draft · Light",
      sourceApp: "Figma",
      timeLabel: "5 days ago",
      tags: ["design", "ui"],
      summary: "Airy single-column login page concept on warm paper canvas with subtle borders.",
      ocr: "Login page · Welcome back · Continue with email · SSO Sign in",
      semanticKeywords: ["signin", "auth", "form", "mockup", "interface", "login"],
    },
  },
  {
    id: "item-whiteboard-formula",
    code: "VR-0131",
    kind: "image",
    art: "whiteboard-formula",
    hue: "var(--hue-paper)",
    colors: ["paper"],
    facets: ["formula"],
    timeBucket: "last_week",
    ocrBoxes: [
      { x: 14, y: 26, w: 72, h: 18 },
      { x: 22, y: 58, w: 56, h: 14 },
    ],
    zh: {
      title: "讨论室注意力机制板书",
      sourceApp: "相册",
      timeLabel: "上周二",
      tags: ["论文", "公式"],
      summary: "手写 Scaled Dot-Product Attention 缩放因子与梯度方差推导过程。",
      ocr: "Attention(Q,K,V) = softmax(QKᵀ / √d_k) V   Var(q·k) = d_k",
      semanticKeywords: ["白板", "板书", "公式", "推导", "数学", "注意力", "方差", "手写"],
    },
    en: {
      title: "Scaled dot-product attention notes",
      sourceApp: "Photos",
      timeLabel: "Last Tue",
      tags: ["paper", "formula"],
      summary: "Handwritten derivation on a classroom board explaining why √d_k stabilizes softmax.",
      ocr: "Attention(Q,K,V) = softmax(QKᵀ / √d_k) V   Var(q·k) = d_k",
      semanticKeywords: [
        "whiteboard",
        "board",
        "formula",
        "derivation",
        "math",
        "equation",
        "proof",
        "handwritten",
      ],
    },
  },
  {
    id: "item-ablation-bar",
    code: "VR-0128",
    kind: "image",
    art: "ablation-bars",
    hue: "var(--hue-ochre)",
    colors: ["orange"],
    facets: ["chart"],
    timeBucket: "last_week",
    ocrBoxes: [{ x: 14, y: 15, w: 54, h: 12 }],
    zh: {
      title: "消融实验 NDCG@10 柱状图",
      sourceApp: "Edge",
      timeLabel: "上周一",
      tags: ["论文", "图表"],
      summary: "对比纯 BM25、纯向量与三路 RRF 融合的检索指标，RRF 提升显著。",
      ocr: "NDCG@10 · BM25 0.61 · BGE 0.68 · RRF三路 0.84",
      semanticKeywords: ["消融", "柱状图", "评测", "橙色", "图表", "检索"],
    },
    en: {
      title: "Ablation study NDCG@10 bar chart",
      sourceApp: "Edge",
      timeLabel: "Last Mon",
      tags: ["paper", "chart"],
      summary: "Comparison of BM25, BGE vectors and 3-way RRF fusion — RRF reaches 0.84.",
      ocr: "NDCG@10 · BM25 0.61 · BGE 0.68 · 3-Way RRF 0.84",
      semanticKeywords: ["ablation", "bar", "benchmark", "orange", "chart", "retrieval"],
    },
  },
  {
    id: "item-wechat-invoice",
    code: "VR-0124",
    kind: "image",
    art: "wechat-invoice",
    hue: "var(--hue-ash)",
    colors: ["paper"],
    facets: ["chat"],
    timeBucket: "last_week",
    ocrBoxes: [{ x: 18, y: 34, w: 64, h: 16 }],
    zh: {
      title: "高铁电子客票报销凭证",
      sourceApp: "微信",
      timeLabel: "上周五",
      tags: ["报销"],
      summary: "杭州东至上海虹桥二等座电子行程单，金额 73.00 元。",
      ocr: "报销凭证 · G7308 杭州东→上海虹桥 · 票价 ¥73.00",
      semanticKeywords: ["高铁", "车票", "报销", "差旅", "凭证", "微信"],
    },
    en: {
      title: "High-speed rail receipt for reimbursement",
      sourceApp: "WeChat",
      timeLabel: "Last Fri",
      tags: ["reimbursement"],
      summary: "Electronic rail ticket receipt forwarded in WeChat, total ¥73.00.",
      ocr: "Reimbursement Receipt · G7308 Hangzhou → Shanghai · ¥73.00",
      semanticKeywords: ["train", "ticket", "expense", "reimbursement", "receipt"],
    },
  },
  {
    id: "item-design-tokens",
    code: "VR-0121",
    kind: "image",
    art: "ink-tokens",
    hue: "var(--hue-plum)",
    colors: ["purple", "paper"],
    facets: ["ui"],
    timeBucket: "yesterday",
    ocrBoxes: [{ x: 14, y: 18, w: 50, h: 12 }],
    zh: {
      title: "水墨色板与字体层级规范",
      sourceApp: "Figma",
      timeLabel: "昨天",
      tags: ["设计", "规范"],
      summary: "宣纸底 #ECEAE4、墨色 #151514 与朱砂印 #A84236 的比例约束说明。",
      ocr: "宣纸 #ECEAE4 · 浓墨 #151514 · 朱砂 #A84236 · 面积 ≤ 3%",
      semanticKeywords: ["配色", "色板", "设计系统", "水墨", "令牌", "字体"],
    },
    en: {
      title: "Water-ink palette & type scale spec",
      sourceApp: "Figma",
      timeLabel: "Yesterday",
      tags: ["design", "tokens"],
      summary: "Ratio rules for rice paper #ECEAE4, deep ink #151514 and seal cinnabar #A84236.",
      ocr: "Paper #ECEAE4 · Ink #151514 · Seal #A84236 · Area ≤ 3%",
      semanticKeywords: ["palette", "colour", "color", "design system", "ink", "typography"],
    },
  },
  {
    id: "item-rust-snippet",
    code: "VR-0118",
    kind: "text",
    art: "rust-code",
    hue: "var(--hue-indigo)",
    colors: ["blue"],
    facets: ["code"],
    timeBucket: "yesterday",
    ocrBoxes: [],
    zh: {
      title: "RRF 融合排序核心权重实现",
      sourceApp: "VS Code",
      timeLabel: "昨天",
      tags: ["代码", "检索"],
      summary: "Rust 侧三路召回 RRF(k=60) 打分函数，权重 [1.0, 1.0, 0.6]。",
      ocr: "fn rrf_score(rank: usize, weight: f32) -> f32 { weight / (60.0 + rank as f32) }",
      semanticKeywords: ["rust", "代码", "算法", "rrf", "排序", "融合"],
    },
    en: {
      title: "RRF fusion scoring snippet in Rust",
      sourceApp: "VS Code",
      timeLabel: "Yesterday",
      tags: ["code", "search"],
      summary: "Three-way recall RRF(k=60) scoring helper with weights [1.0, 1.0, 0.6].",
      ocr: "fn rrf_score(rank: usize, weight: f32) -> f32 { weight / (60.0 + rank as f32) }",
      semanticKeywords: ["rust", "code", "algorithm", "rrf", "ranking", "fusion"],
    },
  },
  {
    id: "item-meeting-notes",
    code: "VR-0115",
    kind: "text",
    art: "meeting-notes",
    hue: "var(--hue-paper)",
    colors: ["paper"],
    facets: ["code"],
    timeBucket: "this_week",
    ocrBoxes: [],
    zh: {
      title: "发版前内存优化评审纪要",
      sourceApp: "文本片段",
      timeLabel: "2 天前",
      tags: ["会议", "性能"],
      summary: "确认关闭主窗口后空闲 60 秒销毁 WebView2，托盘驻留内存降至 28 MB。",
      ocr: "1. 托盘静默启动 2. 隐藏主窗口 60s 释放 WebView2 3. SQLite 单写短事务",
      semanticKeywords: ["纪要", "内存", "托盘", "优化", "webview"],
    },
    en: {
      title: "Pre-release memory review notes",
      sourceApp: "Text snippet",
      timeLabel: "2 days ago",
      tags: ["notes", "perf"],
      summary: "Confirmed destroying WebView2 after 60s idle keeps tray RSS under 28 MB.",
      ocr: "1. Silent tray boot 2. Free WebView2 60s after close 3. Short SQLite write tx",
      semanticKeywords: ["meeting", "memory", "tray", "webview", "optimization"],
    },
  },
  {
    id: "item-blue-line",
    code: "VR-0112",
    kind: "image",
    art: "blue-memory",
    hue: "var(--hue-slate)",
    colors: ["blue"],
    facets: ["chart"],
    timeBucket: "yesterday",
    ocrBoxes: [{ x: 16, y: 16, w: 48, h: 12 }],
    zh: {
      title: "常驻托盘内存占用折线图",
      sourceApp: "任务管理器",
      timeLabel: "昨天",
      tags: ["性能", "图表"],
      summary: "蓝色曲线记录关闭窗口 60 秒后进程内存由 182 MB 骤降至 26 MB。",
      ocr: "VisRecall.exe · 活跃 182 MB → 空闲释放 26.4 MB",
      semanticKeywords: ["蓝色", "折线图", "内存", "监控", "性能", "图表"],
    },
    en: {
      title: "Tray idle memory usage line chart",
      sourceApp: "Task Manager",
      timeLabel: "Yesterday",
      tags: ["perf", "chart"],
      summary: "Slate-blue curve showing RAM dropping from 182 MB to 26.4 MB after 60s idle.",
      ocr: "VisRecall.exe · Active 182 MB → Idle 26.4 MB",
      semanticKeywords: ["blue", "line", "chart", "memory", "ram", "performance"],
    },
  },
  {
    id: "item-design-login-dark",
    code: "VR-0109",
    kind: "image",
    art: "login-dark",
    hue: "var(--hue-indigo)",
    colors: ["blue"],
    facets: ["ui"],
    timeBucket: "two_weeks_ago",
    ocrBoxes: [{ x: 26, y: 20, w: 46, h: 14 }],
    zh: {
      title: "月下浓墨 · 暗色登录页对照",
      sourceApp: "Figma",
      timeLabel: "两周前",
      tags: ["设计", "界面"],
      summary: "暗色主题登录页与亮色主题对比，核查输入边框与按钮 AA 对比度。",
      ocr: "暗色登录页 · 对比度 11.4:1 · 月下浓墨主题",
      semanticKeywords: ["暗色", "登录", "界面", "对比度", "深色"],
    },
    en: {
      title: "Dark ink login page contrast study",
      sourceApp: "Figma",
      timeLabel: "2 weeks ago",
      tags: ["design", "ui"],
      summary: "Dark theme login page comparison verifying WCAG AA contrast on inputs.",
      ocr: "Dark login page · 11.4:1 contrast · Night Ink theme",
      semanticKeywords: ["dark", "login", "contrast", "screen", "ui"],
    },
  },
  {
    id: "item-paper-arch",
    code: "VR-0104",
    kind: "image",
    art: "paper-arch",
    hue: "var(--hue-jade)",
    colors: ["green"],
    facets: ["chart"],
    timeBucket: "two_weeks_ago",
    ocrBoxes: [{ x: 18, y: 20, w: 62, h: 14 }],
    zh: {
      title: "多路混合检索管线架构参考",
      sourceApp: "Zotero",
      timeLabel: "两周前",
      tags: ["论文", "检索"],
      summary: "两阶段索引与 RRF 融合排序的经典系统流程图摘录。",
      ocr: "Hybrid Retrieval · Sparse BM25 + Dense Vector → Reciprocal Rank Fusion",
      semanticKeywords: ["架构", "流程图", "论文", "检索", "混合"],
    },
    en: {
      title: "Hybrid retrieval pipeline reference diagram",
      sourceApp: "Zotero",
      timeLabel: "2 weeks ago",
      tags: ["paper", "search"],
      summary: "Reference architecture for sparse BM25 + dense vector reciprocal rank fusion.",
      ocr: "Hybrid Retrieval · Sparse BM25 + Dense Vector → Reciprocal Rank Fusion",
      semanticKeywords: ["architecture", "diagram", "paper", "retrieval", "hybrid"],
    },
  },
];

export type MockTagStat = {
  name: string;
  count: number;
};

export function getDemoTags(lang: Lang): MockTagStat[] {
  const counts = new Map<string, number>();
  for (const item of MOCK_ITEMS) {
    for (const tag of item[lang].tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
