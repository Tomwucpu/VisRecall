export type Point = { x: number; y: number };

export type CursorTool = "arrow" | "cross" | "ibeam" | "resize" | "pen";

export const HAND_COLORS = [
  "blue",
  "red",
  "green",
  "ochre",
  "violet",
  "pink",
  "rust",
  "pine",
  "deep",
  "olive",
  "maroon",
] as const;

export const HAND_NAMES = [
  "Ada",
  "Leo",
  "Mia",
  "Kai",
  "Zoe",
  "Max",
  "Ivy",
  "Sam",
  "Noa",
  "Eli",
  "Rui",
  "Tess",
  "Jun",
  "Oli",
] as const;

export const TOOL_HOTSPOT: Record<CursorTool, Point> = {
  arrow: { x: 2, y: 2 },
  cross: { x: 8, y: 8 },
  ibeam: { x: 8, y: 8 },
  resize: { x: 8, y: 8 },
  pen: { x: 2, y: 14 },
};

export const TOOL_SVG_INNER: Record<CursorTool, string> = {
  arrow: '<path class="body" d="M2 2L14 6.7L8.7 8.7L6.7 14Z"/>',
  cross:
    '<path class="rim" d="M8 2.5V13.5M2.5 8H13.5"/><circle class="rim" cx="8" cy="8" r="2.8"/><path class="ink" d="M8 2.5V13.5M2.5 8H13.5"/><circle class="ink" cx="8" cy="8" r="2.8"/>',
  ibeam:
    '<path class="rim" d="M6 2.5H10M6 13.5H10M8 2.5V13.5"/><path class="ink" d="M6 2.5H10M6 13.5H10M8 2.5V13.5"/>',
  resize:
    '<path class="rim" d="M4 4L12 12M4 4V7.5M4 4H7.5M12 12V8.5M12 12H8.5"/><path class="ink" d="M4 4L12 12M4 4V7.5M4 4H7.5M12 12V8.5M12 12H8.5"/>',
  pen: '<path class="body" d="M2 14L3.3 10L10.6 2.7L13.3 5.4L6 12.7Z"/>',
};

/** 还原 winc.si 招牌缓动曲线：t^0.86 后接五次平滑步进 */
export function wincEase(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const u = clamped ** 0.86;
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

export function easeOutQuart(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 4;
}

/** 方案 B（对齐 winc.si 质感）：集中控制入场与区块建构节拍，便于单点微调 */
export const REVEAL_TIMING = {
  // 光标飞行速度倍率（越大越从容）
  moveSpeed: 0.68,
  // 逐字打字间隔（ms/字）
  headingMsPerChar: 32,
  shortMsPerChar: 22,
  mediumMsPerChar: 16,
  longMsPerChar: 14,
  typoSlipPauseMs: 95,
  // 标题 resize 拖拽时长
  resizeMoveMs: 110,
  resizeDragMs: 500,
  // 线框拖拽时长上下限
  frameDragMinMs: 300,
  frameDragMaxMs: 560,
  // Splash 环绕入场
  splashFlyBaseMs: 360,
  splashFlyStepMs: 50,
  splashOrbitMs: 960,
  // 标尺参考线与碰撞红框
  guideHoldMs: 820,
  guideFadeMs: 520,
  clashHoldMs: 280,
  // SVG 钢笔绘线
  svgHopMs: 80,
  svgDrawMinMs: 200,
  svgDrawMaxMs: 420,
  svgDrawPerPxMs: 1.7,
  // MockApp 内部微组件紧凑节拍
  compactFrameMinMs: 160,
  compactFrameMaxMs: 300,
  compactSvgHopMs: 40,
  compactSvgDrawMinMs: 130,
  compactSvgDrawMaxMs: 230,
  compactSvgDrawPerPxMs: 1.1,
} as const;

/** 浏览与渲染全程严格限制最多 7 个协同指针 */
export const MAX_HANDS = 7;

export function travelDuration(dist: number, targetSize = 36, speed = 1): number {
  return (120 + 140 * Math.log2(dist / Math.max(targetSize, 6) + 1)) * speed;
}

export function frameDragDuration(diag: number): number {
  return Math.min(
    Math.max(190 + 95 * Math.log2(diag / 24 + 1), REVEAL_TIMING.frameDragMinMs),
    REVEAL_TIMING.frameDragMaxMs,
  );
}

export function compactFrameDragDuration(diag: number): number {
  return Math.min(
    Math.max(120 + 55 * Math.log2(diag / 24 + 1), REVEAL_TIMING.compactFrameMinMs),
    REVEAL_TIMING.compactFrameMaxMs,
  );
}

/** 固定返回浏览与追踪允许的协同光标上限（7 个） */
export function poolCap(): number {
  return MAX_HANDS;
}

/** 计算距离给定页面坐标最近的当前视口边缘外页面坐标（用于光标从幕外飞入 / 退场） */
export function nearestEdgePoint(pt: Point, pad = 40): Point {
  if (typeof window === "undefined") {
    return { x: -pad, y: pt.y };
  }
  const sx = window.scrollX || 0;
  const sy = window.scrollY || 0;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const distances: Array<{ dist: number; point: Point }> = [
    { dist: Math.abs(pt.x - sx), point: { x: sx - pad, y: pt.y } },
    { dist: Math.abs(sx + w - pt.x), point: { x: sx + w + pad, y: pt.y } },
    { dist: Math.abs(pt.y - sy), point: { x: pt.x, y: sy - pad } },
    { dist: Math.abs(sy + h - pt.y), point: { x: pt.x, y: sy + h + pad } },
  ];
  distances.sort((a, b) => a.dist - b.dist);
  return distances[0].point;
}

export const SWARM_CONFIG = {
  minCount: MAX_HANDS,
  maxCount: MAX_HANDS,
  radiusMin: 30,
  radiusRange: 38,
  yRatio: 0.85,
  speedMin: 0.0018,
  speedRange: 0.0016,
  lagMin: 110,
  lagRange: 210,
  idleRetireMs: 2400,
} as const;

export const TYPO_PROBABILITY = 1 / 60;
export const ADJACENT_KEYS: Record<string, string> = {
  a: "s",
  b: "v",
  c: "x",
  d: "s",
  e: "r",
  f: "g",
  g: "f",
  h: "j",
  i: "o",
  j: "k",
  k: "l",
  l: "k",
  m: "n",
  n: "m",
  o: "p",
  p: "o",
  q: "w",
  r: "t",
  s: "d",
  t: "r",
  u: "y",
  v: "c",
  w: "e",
  x: "z",
  y: "u",
  z: "x",
};
