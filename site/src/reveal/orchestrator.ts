import {
  ADJACENT_KEYS,
  MAX_HANDS,
  REVEAL_TIMING,
  TYPO_PROBABILITY,
  compactFrameDragDuration,
  frameDragDuration,
  wincEase,
  type Point,
} from "./constants";
import { HandPool, type AcquiredHand, type CursorHand } from "./hands";

const HIGHLIGHT_NAME = "rv-untyped";
const HIGHLIGHT_SUPPORTED =
  typeof window !== "undefined" &&
  typeof Highlight !== "undefined" &&
  typeof CSS !== "undefined" &&
  "highlights" in CSS;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const id = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(id);
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function getSectionLayer(section: HTMLElement): HTMLDivElement {
  let layer = section.querySelector<HTMLDivElement>(":scope > .rv-layer");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "rv-layer";
    layer.setAttribute("aria-hidden", "true");
    section.appendChild(layer);
  }
  return layer;
}

function clientToPage(clientX: number, clientY: number): Point {
  return {
    x: clientX + (window.scrollX || 0),
    y: clientY + (window.scrollY || 0),
  };
}

function toSectionCoords(layerRect: DOMRect, clientX: number, clientY: number): Point {
  return {
    x: clientX - layerRect.left,
    y: clientY - layerRect.top,
  };
}

function createFrameBox(withHandles = true): {
  box: HTMLDivElement;
  badge: HTMLSpanElement;
} {
  const box = document.createElement("div");
  box.className = "rv-frame";
  if (withHandles) {
    for (const cls of ["tl", "tr", "bl", "br"]) {
      const handle = document.createElement("i");
      handle.className = cls;
      box.appendChild(handle);
    }
  }
  const badge = document.createElement("span");
  badge.className = "rv-badge";
  box.appendChild(badge);
  return { box, badge };
}

function isCJK(ch: string): boolean {
  return /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch);
}

function randomTypoChar(expected: string): string {
  const lower = expected.toLowerCase();
  if (ADJACENT_KEYS[lower]) {
    const alt = ADJACENT_KEYS[lower];
    return expected === lower ? alt : alt.toUpperCase();
  }
  if (isCJK(expected)) {
    const cjkPool = "的了是在有和这与为";
    return cjkPool[Math.floor(Math.random() * cjkPool.length)];
  }
  return "e";
}

function isInsideClosedDetailsBody(el: Element): boolean {
  const details = el.closest("details");
  if (!details) {
    return false;
  }
  return !el.closest("summary");
}

function shouldSkipTextNode(node: Text): boolean {
  if (!node.textContent || node.textContent.trim().length === 0) {
    return true;
  }
  const parent = node.parentElement;
  if (!parent) {
    return true;
  }
  if (
    parent.closest("[data-instant]") ||
    parent.closest("svg") ||
    parent.closest(".rv-layer") ||
    parent.closest(".vr-splash") ||
    isInsideClosedDetailsBody(parent)
  ) {
    return true;
  }
  return false;
}

const BLOCK_TAGS = new Set([
  "H1",
  "H2",
  "H3",
  "H4",
  "P",
  "DT",
  "DD",
  "LI",
  "SUMMARY",
  "DIV",
  "A",
  "BUTTON",
]);

function getLineHost(textNode: Text, scopeRoot: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = textNode.parentElement;
  while (cur && cur !== scopeRoot) {
    if (
      BLOCK_TAGS.has(cur.tagName) ||
      cur.classList.contains("section-eyebrow") ||
      cur.classList.contains("vertical-inscription") ||
      cur.classList.contains("demo-presets-label") ||
      cur.classList.contains("flow-step-num") ||
      cur.classList.contains("feature-meta") ||
      cur.classList.contains("tech-badge-label") ||
      cur.classList.contains("tech-badge-sub") ||
      cur.classList.contains("download-panel-eyebrow") ||
      cur.classList.contains("download-col-tag") ||
      cur.classList.contains("download-verify-label") ||
      cur.classList.contains("download-verify-code")
    ) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return textNode.parentElement ?? scopeRoot;
}

type TextLineGroup = {
  host: HTMLElement;
  nodes: Text[];
  isHeading: boolean;
};

/**
 * 收集作用域内（不跨入子级 [data-frame]）的所有可读文字节点，并按逻辑行分组。
 */
function collectScopedTextLines(scopeRoot: HTMLElement): TextLineGroup[] {
  const walker = document.createTreeWalker(scopeRoot, NodeFilter.SHOW_TEXT);
  const groups = new Map<HTMLElement, TextLineGroup>();
  let node = walker.nextNode();

  while (node) {
    const textNode = node as Text;
    if (!shouldSkipTextNode(textNode)) {
      const parent = textNode.parentElement!;
      const nearestFrame = parent.closest("[data-frame]");
      // 仅处理属于当前 scopeRoot 的文字，子 [data-frame] 的文字留待其自身轮廓画完后打出
      if (!nearestFrame || nearestFrame === scopeRoot) {
        const host = getLineHost(textNode, scopeRoot);
        let group = groups.get(host);
        if (!group) {
          group = {
            host,
            nodes: [],
            isHeading: host.matches("h1, h2") && !host.matches("[data-slot]"),
          };
          groups.set(host, group);
        }
        group.nodes.push(textNode);
      }
    }
    node = walker.nextNode();
  }

  return Array.from(groups.values());
}

/**
 * 收集所有尚未被隐藏的文字节点（用于 prepareSection 一次性预隐匿整个分区的所有文字）
 */
function collectAllSectionTextNodes(section: HTMLElement): Text[] {
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    if (!shouldSkipTextNode(textNode)) {
      nodes.push(textNode);
    }
    node = walker.nextNode();
  }
  return nodes;
}

function getDirectChildFrames(scopeRoot: HTMLElement): HTMLElement[] {
  return Array.from(scopeRoot.querySelectorAll<HTMLElement>("[data-frame]")).filter((el) => {
    const parentFrame = el.parentElement?.closest("[data-frame]");
    return scopeRoot.matches("[data-frame]") ? parentFrame === scopeRoot : !parentFrame;
  });
}

export type OrchestratorOptions = {
  onHeroReady?: () => void;
};

export class WincOrchestrator {
  private readonly pool: HandPool;
  private readonly abort = new AbortController();
  private readonly highlight: Highlight | null;
  private readonly onHeroReady?: () => void;
  private readonly nodeRanges = new Map<Text, Range>();
  private readonly clipFallbacks = new Set<HTMLElement>();
  private observer: IntersectionObserver | null = null;
  private preparedSections = new WeakSet<HTMLElement>();
  private revealedSections = new WeakSet<HTMLElement>();
  private sectionAborts = new Map<HTMLElement, AbortController>();
  private heroSection: HTMLElement | null = null;
  private dominantCheckTimer = 0;
  private heroDone = false;
  private destroyed = false;

  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onScrollBound: () => void;
  private readonly onResizeBound: () => void;

  constructor(opts: OrchestratorOptions = {}) {
    this.onHeroReady = opts.onHeroReady;
    this.pool = new HandPool(document.body);

    if (HIGHLIGHT_SUPPORTED) {
      const hl = new Highlight();
      CSS.highlights.set(HIGHLIGHT_NAME, hl);
      this.highlight = hl;
    } else {
      this.highlight = null;
    }

    this.onPointerMoveBound = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || e.pointerType === "") {
        this.pool.onPointerMove(e.clientX, e.clientY);
      }
    };
    this.onScrollBound = () => {
      this.pool.onScroll();
      this.scheduleDominantCheck();
    };
    this.onResizeBound = () => {
      this.scheduleDominantCheck();
    };

    window.addEventListener("pointermove", this.onPointerMoveBound, { passive: true });
    window.addEventListener("scroll", this.onScrollBound, { passive: true });
    window.addEventListener("resize", this.onResizeBound, { passive: true });
  }

  async start(): Promise<void> {
    const signal = this.abort.signal;
    const docEl = document.documentElement;

    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-section]"));
    const heroSection = sections.find((s) => s.classList.contains("hero-section")) ?? sections[0];
    this.heroSection = heroSection ?? null;

    // 等待字体就绪（最多 550ms）
    const fontsReady =
      typeof document.fonts !== "undefined" ? document.fonts.ready.catch(() => {}) : Promise.resolve();
    await Promise.race([fontsReady, sleep(550, signal)]);
    if (this.destroyed || signal.aborted) {
      return;
    }

    // 在解除 is-preparing 之前，把全页所有框、所有文字与所有 SVG 节点统统预先隐藏
    for (const sec of sections) {
      this.prepareSection(sec);
    }

    docEl.dataset.reveal = "active";
    docEl.classList.remove("is-preparing");

    // 监听视口进出并在变化后按「当前窗口占比最高」筛选唯一待渲染模块
    if (typeof IntersectionObserver !== "undefined") {
      this.observer = new IntersectionObserver(
        () => {
          this.scheduleDominantCheck();
        },
        { threshold: [0, 0.25, 0.5, 0.75] },
      );

      for (const sec of sections) {
        if (sec.classList.contains("site-nav")) {
          continue;
        }
        const observeEl = sec.querySelector<HTMLElement>(":scope > .container") ?? sec;
        this.observer.observe(observeEl);
      }
    } else {
      for (const sec of sections) {
        if (sec !== heroSection) {
          this.restoreSectionImmediate(sec);
        }
      }
    }

    const initialDominant = this.findDominantSectionToRender(sections);
    if (heroSection && (!initialDominant || initialDominant === heroSection)) {
      await this.playHeroEntry(heroSection);
    } else {
      this.finishHero();
      if (initialDominant) {
        void this.choreographSection(initialDominant, false);
      }
    }
  }

  private scheduleDominantCheck(): void {
    if (this.destroyed || this.abort.signal.aborted) {
      return;
    }
    if (this.dominantCheckTimer) {
      window.clearTimeout(this.dominantCheckTimer);
    }
    this.dominantCheckTimer = window.setTimeout(() => {
      this.dominantCheckTimer = 0;
      if (this.destroyed || this.abort.signal.aborted) {
        return;
      }
      this.evaluateDominantSection();
    }, 90);
  }

  /**
   * 仅渲染用户当前浏览且窗口占比较高的模块：
   * - 按可视区域占比选出占视口高度最大的模块
   * - 若某模块仅在边缘露出少量内容（视口占比 < 28% 且自身露出 < 65%），不触发渲染
   */
  private findDominantSectionToRender(sections?: HTMLElement[]): HTMLElement | null {
    const allSections =
      sections ?? Array.from(document.querySelectorAll<HTMLElement>("[data-section]"));
    const vh = window.innerHeight;
    if (vh <= 0) {
      return null;
    }

    type SecMetric = {
      sec: HTMLElement;
      visibleHeight: number;
      viewportShare: number;
      selfShare: number;
    };

    const metrics: SecMetric[] = [];
    for (const sec of allSections) {
      if (sec.classList.contains("site-nav")) {
        continue;
      }
      const el = sec.querySelector<HTMLElement>(":scope > .container") ?? sec;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        continue;
      }
      const visibleTop = Math.max(0, rect.top);
      const visibleBottom = Math.min(vh, rect.bottom);
      const visibleHeight = Math.max(0, visibleBottom - visibleTop);
      if (visibleHeight <= 0) {
        continue;
      }
      metrics.push({
        sec,
        visibleHeight,
        viewportShare: visibleHeight / vh,
        selfShare: rect.height > 0 ? visibleHeight / rect.height : 0,
      });
    }

    if (metrics.length === 0) {
      return null;
    }

    metrics.sort((a, b) => b.visibleHeight - a.visibleHeight);
    const dominant = metrics[0];
    const isSubstantial = (m: SecMetric) =>
      m.viewportShare >= 0.28 || (m.selfShare >= 0.65 && m.visibleHeight >= 80);

    if (!this.revealedSections.has(dominant.sec)) {
      return isSubstantial(dominant) ? dominant.sec : null;
    }

    // 页面已滚到最底部且上方主模块已完成时，允许完整露出的紧凑尾模块（如页脚）渲染
    const doc = document.documentElement;
    const atBottom =
      doc.scrollHeight > 0 && (window.scrollY || 0) + vh >= doc.scrollHeight - 64;
    if (atBottom) {
      const tail = metrics.find(
        (m) =>
          !this.revealedSections.has(m.sec) &&
          m.selfShare >= 0.7 &&
          m.visibleHeight >= 20,
      );
      if (tail) {
        return tail.sec;
      }
    }

    return null;
  }

  private evaluateDominantSection(): void {
    const targetSec = this.findDominantSectionToRender();
    if (!targetSec || this.revealedSections.has(targetSec)) {
      return;
    }
    this.preemptOtherSections(targetSec);
    if (targetSec === this.heroSection && !this.heroDone) {
      void this.playHeroEntry(targetSec);
    } else {
      void this.choreographSection(targetSec, false);
    }
  }

  /**
   * 切换到新的主浏览模块时，中止其余正在渲染的非主模块并立即恢复其完整显示，
   * 集中全部 7 个指针优先渲染用户当前浏览的模块。
   */
  private preemptOtherSections(activeSec: HTMLElement): void {
    for (const [sec, ctrl] of this.sectionAborts.entries()) {
      if (sec === activeSec) {
        continue;
      }
      ctrl.abort();
      this.sectionAborts.delete(sec);
      this.restoreSectionImmediate(sec);
    }
  }

  private finishHero(): void {
    if (this.heroDone || this.destroyed) {
      return;
    }
    this.heroDone = true;
    this.onHeroReady?.();
    this.pool.enableMouseFollow();
  }

  private prepareSection(section: HTMLElement): void {
    if (this.preparedSections.has(section) || section.classList.contains("site-nav")) {
      return;
    }
    this.preparedSections.add(section);

    // 1. 隐藏所有 [data-frame] 轮廓与容器（使用 data-rv-hidden 属性防 React className 覆盖）
    section.querySelectorAll<HTMLElement>("[data-frame]").forEach((frame) => {
      frame.setAttribute("data-rv-hidden", "");
    });

    // 2. 隐藏所有 [data-highlight]
    section.querySelectorAll<HTMLElement>("[data-highlight]").forEach((hl) => {
      hl.setAttribute("data-rv-unlit", "");
      hl.removeAttribute("data-rv-lit");
    });

    // 3. 准备 SVG 绘线路径与 SVG 节点渐现
    section.querySelectorAll<SVGElement>("[data-draw-svg]").forEach((svg) => {
      svg.querySelectorAll<SVGGeometryElement>("path, line").forEach((p) => {
        const stroke = p.getAttribute("stroke");
        if (!stroke || stroke === "none" || typeof p.getTotalLength !== "function") {
          return;
        }
        try {
          const len = p.getTotalLength();
          if (len > 0) {
            if (p.hasAttribute("stroke-dasharray")) {
              p.dataset.origDasharray = p.getAttribute("stroke-dasharray") ?? "";
            }
            p.style.strokeDasharray = `${len}`;
            p.style.strokeDashoffset = `${len}`;
          }
        } catch {
          // ignore
        }
      });
      svg.querySelectorAll<SVGElement>("rect, circle, text, path, line").forEach((el) => {
        const tag = el.tagName.toLowerCase();
        if ((tag === "path" || tag === "line") && (el as SVGGeometryElement).style.strokeDasharray) {
          return;
        }
        el.setAttribute("data-rv-svg", "hidden");
      });
    });

    // 4. 预先隐藏分区内的所有可读文字节点（确保绝无文字提前露脸）
    const textNodes = collectAllSectionTextNodes(section);
    for (const node of textNodes) {
      if (this.highlight) {
        const range = document.createRange();
        range.selectNodeContents(node);
        this.highlight.add(range);
        this.nodeRanges.set(node, range);
      } else if (node.parentElement) {
        node.parentElement.setAttribute("data-rv-clip", "");
        this.clipFallbacks.add(node.parentElement);
      }

      const host = getLineHost(node, section);
      if (host.matches("h1, h2") && !host.matches("[data-slot]")) {
        host.style.transformOrigin = "0 0";
        host.style.scale = "0.46";
      }
    }
  }

  private restoreSvgImmediate(svg: SVGElement): void {
    svg.querySelectorAll<SVGGeometryElement>("path, line").forEach((p) => {
      p.style.strokeDashoffset = "";
      p.style.strokeDasharray = p.dataset.origDasharray ?? "";
    });
    svg.querySelectorAll<SVGElement>("[data-rv-svg='hidden']").forEach((el) => {
      el.setAttribute("data-rv-svg", "shown");
    });
  }

  private restoreSubtreeImmediate(root: HTMLElement): void {
    if (root.hasAttribute("data-rv-hidden")) {
      root.removeAttribute("data-rv-hidden");
    }
    root.querySelectorAll<HTMLElement>("[data-rv-hidden]").forEach((el) => {
      el.removeAttribute("data-rv-hidden");
    });
    root.querySelectorAll<HTMLElement>("[data-rv-unlit]").forEach((el) => {
      el.removeAttribute("data-rv-unlit");
    });
    root.querySelectorAll<HTMLElement>("h1, h2").forEach((el) => {
      el.style.scale = "";
      el.style.transformOrigin = "";
    });
    if (root.matches("h1, h2")) {
      root.style.scale = "";
      root.style.transformOrigin = "";
    }
    root.querySelectorAll<SVGElement>("[data-draw-svg]").forEach((svg) => {
      this.restoreSvgImmediate(svg);
    });
    if (root.hasAttribute("data-rv-clip")) {
      root.removeAttribute("data-rv-clip");
      root.style.clipPath = "";
      this.clipFallbacks.delete(root);
    }
    root.querySelectorAll<HTMLElement>("[data-rv-clip]").forEach((el) => {
      el.removeAttribute("data-rv-clip");
      el.style.clipPath = "";
      this.clipFallbacks.delete(el);
    });
    if (this.highlight) {
      const textNodes = collectAllSectionTextNodes(root);
      for (const node of textNodes) {
        const range = this.nodeRanges.get(node);
        if (range) {
          this.highlight.delete(range);
          this.nodeRanges.delete(node);
        }
      }
    }
  }

  private restoreSectionImmediate(section: HTMLElement): void {
    this.restoreSubtreeImmediate(section);
  }

  private getScrollClipRect(el: HTMLElement, section: HTMLElement): DOMRect | null {
    let cur = el.parentElement;
    while (cur && cur !== section) {
      if (
        cur.classList.contains("mock-grid-scroll") ||
        cur.classList.contains("mock-side-scroll") ||
        cur.classList.contains("mock-window")
      ) {
        return cur.getBoundingClientRect();
      }
      cur = cur.parentElement;
    }
    return null;
  }

  private isClippedOutsideContainer(el: HTMLElement, section: HTMLElement): boolean {
    const clipRect = this.getScrollClipRect(el, section);
    if (!clipRect || clipRect.height <= 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.top >= clipRect.bottom - 6 || rect.bottom <= clipRect.top + 6;
  }

  private async playSplashOrbit(heroSection: HTMLElement): Promise<void> {
    const signal = this.abort.signal;
    const splashEl = heroSection.querySelector<HTMLElement>(".vr-splash");
    if (!splashEl) {
      return;
    }

    const rect = splashEl.getBoundingClientRect();
    const center: Point =
      rect.width > 0 && rect.height > 0
        ? clientToPage(rect.left + rect.width / 2, rect.top + rect.height / 2)
        : clientToPage(window.innerWidth / 2, Math.min(window.innerHeight * 0.25, 190));

    const count = Math.min(MAX_HANDS, 5);
    const orbitSpecs = Array.from({ length: count }, (_, idx) => {
      const baseAngle = (idx / count) * Math.PI * 2;
      const rx = 54 + (idx % 3) * 16;
      const ry = rx * 0.62;
      const entryTarget = {
        x: center.x + Math.cos(baseAngle) * rx,
        y: center.y + Math.sin(baseAngle) * ry,
      };
      return {
        rx,
        ry,
        baseAngle,
        speed: (0.0028 + (idx % 3) * 0.00055) * (idx % 2 === 0 ? 1 : -1),
        entryTarget,
        flyDuration: REVEAL_TIMING.splashFlyBaseMs + (idx % 3) * REVEAL_TIMING.splashFlyStepMs,
      };
    });

    const acquiredList = await Promise.all(
      orbitSpecs.map((spec) => this.pool.acquire(spec.entryTarget, signal)),
    );

    const orbitHands = orbitSpecs
      .map((spec, idx) => {
        const acquired = acquiredList[idx];
        if (!acquired) {
          return null;
        }
        acquired.hand.setTool("arrow");
        acquired.hand.setDown(false);
        acquired.hand.setAim(true);
        return { ...spec, acquired };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    try {
      if (orbitHands.length === 0 || this.destroyed || signal.aborted) {
        return;
      }

      await Promise.all(
        orbitHands.map((item) =>
          item.acquired.hand.moveSegment(item.entryTarget, {
            duration: item.flyDuration,
            bow: 0.08,
            signal,
          }),
        ),
      );
      if (this.destroyed || signal.aborted) {
        return;
      }

      await new Promise<void>((resolve) => {
        let start = 0;
        const duration = REVEAL_TIMING.splashOrbitMs;
        const tick = (now: number) => {
          if (this.destroyed || signal.aborted) {
            resolve();
            return;
          }
          if (!start) {
            start = now;
          }
          const elapsed = now - start;
          for (const item of orbitHands) {
            const angle = item.baseAngle + item.speed * elapsed;
            item.acquired.hand.place({
              x: center.x + Math.cos(angle) * item.rx,
              y: center.y + Math.sin(angle) * item.ry,
            });
          }
          if (elapsed >= duration) {
            resolve();
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    } finally {
      for (const item of orbitHands) {
        item.acquired.release();
      }
    }
  }

  private async playHeroEntry(heroSection: HTMLElement): Promise<void> {
    const signal = this.abort.signal;
    this.pool.beginBuild();
    try {
      const splashTask = this.playSplashOrbit(heroSection);
      if (this.destroyed || signal.aborted) {
        return;
      }
      // 无等待间隔，Splash 环绕的同时直接启动多指针并发建造首屏
      await Promise.all([splashTask, this.choreographSection(heroSection, true)]);
    } finally {
      this.pool.endBuild();
      this.finishHero();
    }
  }

  private async choreographSection(section: HTMLElement, isHero: boolean): Promise<void> {
    if (this.revealedSections.has(section) || this.destroyed || this.abort.signal.aborted) {
      return;
    }
    this.revealedSections.add(section);
    if (!isHero) {
      this.pool.beginBuild();
    }

    const secAbort = new AbortController();
    this.sectionAborts.set(section, secAbort);
    const onGlobalAbort = () => secAbort.abort();
    this.abort.signal.addEventListener("abort", onGlobalAbort, { once: true });
    const signal = secAbort.signal;
    const layer = getSectionLayer(section);

    try {
      const guideTask = this.drawGuides(section, layer, signal);

      // 按包裹层级从外往里逐层并发渲染：同一层级统一完成，再进入下一层级内部组件/文字/SVG
      await this.buildSectionByLevels(section, layer, signal);

      // 其余尚未点亮的扫光高亮（已随逐字打字同步显现的文本不再重复遮挡）
      const highlights = Array.from(
        section.querySelectorAll<HTMLElement>("[data-highlight][data-rv-unlit]"),
      );
      for (const hl of highlights) {
        if (!this.destroyed && !signal.aborted) {
          hl.removeAttribute("data-rv-unlit");
          hl.setAttribute("data-rv-lit", "");
        }
      }

      await guideTask;
    } finally {
      this.abort.signal.removeEventListener("abort", onGlobalAbort);
      this.sectionAborts.delete(section);
      this.restoreSectionImmediate(section);
      if (!isHero) {
        this.pool.endBuild();
      }
      if (this.heroDone && this.pool.activeBuildCount === 0) {
        this.pool.enableMouseFollow();
      }
      if (!this.destroyed && !this.abort.signal.aborted) {
        this.scheduleDominantCheck();
      }
      window.setTimeout(() => {
        if (!this.destroyed && layer.childElementCount === 0) {
          layer.remove();
        }
      }, 600);
    }
  }

  /**
   * 按组件嵌套层级从外往里（BFS）并发渲染整个分区：
   * - 同一层级的所有文本行、线框与同层 SVG 统一由最多 MAX_HANDS（7 个）指针并发施工
   * - 必须等待当前层级全部渲染完毕，才统一推进到下一层级（被包裹的内部子组件/文字/SVG）
   */
  private async buildSectionByLevels(
    section: HTMLElement,
    layer: HTMLDivElement,
    signal: AbortSignal,
  ): Promise<void> {
    type LevelTask =
      | { kind: "lines"; anchor: Point; lines: TextLineGroup[] }
      | { kind: "frame"; anchor: Point; frameEl: HTMLElement }
      | { kind: "svg"; anchor: Point; svg: SVGElement }
      | { kind: "clash"; anchor: Point; slotEl: HTMLElement };

    let currentScopes: HTMLElement[] = [section];

    while (currentScopes.length > 0 && !this.destroyed && !signal.aborted) {
      const tasks: LevelTask[] = [];
      const nextScopes: HTMLElement[] = [];
      let clashScheduled = false;

      for (const scopeRoot of currentScopes) {
        if (!scopeRoot.isConnected) {
          continue;
        }

        const childFrames = getDirectChildFrames(scopeRoot);

        // 1. 当前层级的直接文本行（不跨入子级 [data-frame]）
        const visibleLines: Array<{ line: TextLineGroup; anchor: Point }> = [];
        for (const line of collectScopedTextLines(scopeRoot)) {
          const r = line.host.getBoundingClientRect();
          if ((r.width === 0 && r.height === 0) || this.isClippedOutsideContainer(line.host, section)) {
            this.restoreSubtreeImmediate(line.host);
            continue;
          }
          visibleLines.push({
            line,
            anchor: clientToPage(Math.max(16, r.left + 4), Math.max(16, r.top + 10)),
          });
        }

        // 叶子卡片组件（如 .tech-badge / .flow-step / .feature-card / .mock-card）内部按「先标题后描述」顺序由同一指针依次打出，
        // 同时与其他兄弟卡片及同层 SVG 流程图并发执行
        if (
          scopeRoot !== section &&
          childFrames.length === 0 &&
          visibleLines.length > 1 &&
          visibleLines.length <= 4
        ) {
          tasks.push({
            kind: "lines",
            anchor: visibleLines[0].anchor,
            lines: visibleLines.map((item) => item.line),
          });
        } else {
          for (const item of visibleLines) {
            tasks.push({
              kind: "lines",
              anchor: item.anchor,
              lines: [item.line],
            });
          }
        }

        // 2. 当前层级的直接 SVG 绘线（归属当前 scopeRoot，不含更深层子 [data-frame] 内 SVG）
        const scopeSvgs = Array.from(scopeRoot.querySelectorAll<SVGElement>("[data-draw-svg]")).filter(
          (svg) => {
            const ownerFrame = svg.closest("[data-frame]");
            return scopeRoot === section ? !ownerFrame : ownerFrame === scopeRoot;
          },
        );
        for (const svg of scopeSvgs) {
          const r = svg.getBoundingClientRect();
          const clipped =
            svg.parentElement !== null && this.isClippedOutsideContainer(svg.parentElement, section);
          if (r.width < 10 || clipped) {
            this.restoreSvgImmediate(svg);
            continue;
          }
          tasks.push({
            kind: "svg",
            anchor: clientToPage(Math.max(16, r.left), Math.max(16, r.top)),
            svg,
          });
        }

        // 3. 当前层级的直接子级 [data-frame]（本层统一绘制外壳轮廓，内部留待下一层级）
        const clashTarget = !clashScheduled
          ? childFrames.find((el) => el.matches("[data-slot]"))
          : undefined;
        if (clashTarget) {
          clashScheduled = true;
        }

        for (const frameEl of childFrames) {
          const r = frameEl.getBoundingClientRect();
          if ((r.width === 0 && r.height === 0) || this.isClippedOutsideContainer(frameEl, section)) {
            this.restoreSubtreeImmediate(frameEl);
            continue;
          }
          tasks.push({
            kind: "frame",
            anchor: clientToPage(Math.max(16, r.left), Math.max(16, r.top)),
            frameEl,
          });
          if (clashTarget && frameEl === clashTarget) {
            tasks.push({
              kind: "clash",
              anchor: clientToPage(
                Math.max(16, r.left + r.width * 0.5),
                Math.max(16, r.top + r.height * 0.5),
              ),
              slotEl: frameEl,
            });
          }
          nextScopes.push(frameEl);
        }
      }

      if (tasks.length === 0) {
        currentScopes = nextScopes;
        continue;
      }

      const workerCount = Math.min(tasks.length, MAX_HANDS);
      let cursor = 0;

      const workers = Array.from({ length: workerCount }, async () => {
        let acquired: AcquiredHand | null = null;
        try {
          while (!this.destroyed && !signal.aborted) {
            const idx = cursor++;
            if (idx >= tasks.length) {
              break;
            }
            const task = tasks[idx];
            if (task.kind === "svg" || task.kind === "clash") {
              acquired?.release();
              acquired = null;
              if (task.kind === "svg") {
                await this.drawSvgPaths(task.svg, signal, section);
              } else {
                await this.playSlotClash(task.slotEl, layer, signal);
              }
              continue;
            }

            if (!acquired) {
              acquired = await this.pool.acquire(task.anchor, signal);
              if (!acquired || this.destroyed || signal.aborted) {
                break;
              }
            }

            if (task.kind === "lines") {
              for (const line of task.lines) {
                if (this.destroyed || signal.aborted) {
                  break;
                }
                await this.typeLineGroupWithHand(line, layer, acquired.hand, signal);
              }
            } else {
              if (this.isClippedOutsideContainer(task.frameEl, section)) {
                this.restoreSubtreeImmediate(task.frameEl);
                continue;
              }
              await this.revealFrameWithHand(task.frameEl, layer, acquired.hand, signal, section);
            }
          }
        } finally {
          acquired?.release();
        }
      });

      await Promise.all(workers);
      currentScopes = nextScopes;
    }
  }

  private async typeLineGroupWithHand(
    line: TextLineGroup,
    layer: HTMLDivElement,
    hand: CursorHand,
    signal: AbortSignal,
  ): Promise<void> {
    const { host, nodes, isHeading } = line;

    const hostRect = host.getBoundingClientRect();
    const entryPt: Point = clientToPage(
      Math.max(16, hostRect.left + 4),
      Math.max(16, hostRect.top + Math.min(hostRect.height * 0.5, 18)),
    );

    hand.setTool("ibeam");
    hand.setAim(false);
    await hand.moveTo(entryPt, {
      overshoot: false,
      speed: REVEAL_TIMING.moveSpeed,
      bow: 0.04,
      signal,
    });
    if (this.destroyed || signal.aborted) {
      return;
    }

    // 若文本本身带有 [data-highlight][data-rv-unlit]（如 Tech 卡片标题），打字开始即解除裁切遮罩，避免标题等到全区结束后才出现
    if (host.hasAttribute("data-rv-unlit")) {
      host.removeAttribute("data-rv-unlit");
    }
    const unlitAncestor = host.closest<HTMLElement>("[data-rv-unlit]");
    if (unlitAncestor) {
      unlitAncestor.removeAttribute("data-rv-unlit");
    }
    host.querySelectorAll<HTMLElement>("[data-rv-unlit]").forEach((el) => {
      el.removeAttribute("data-rv-unlit");
    });

    hand.setDown(true);

    for (const textNode of nodes) {
      if (this.destroyed || signal.aborted) {
        break;
      }
      const text = textNode.textContent ?? "";
      const total = text.length;
      if (total === 0) {
        continue;
      }

      const range = this.nodeRanges.get(textNode);
      const msPerChar = isHeading
        ? REVEAL_TIMING.headingMsPerChar
        : total > 45
          ? REVEAL_TIMING.longMsPerChar
          : total > 20
            ? REVEAL_TIMING.mediumMsPerChar
            : REVEAL_TIMING.shortMsPerChar;

      await this.typeSingleTextNode(host, textNode, text, range, msPerChar, layer, hand, signal);

      if (range && this.highlight) {
        this.highlight.delete(range);
        this.nodeRanges.delete(textNode);
      }
      const parentEl = textNode.parentElement;
      if (parentEl && parentEl.hasAttribute("data-rv-clip")) {
        parentEl.removeAttribute("data-rv-clip");
        parentEl.style.clipPath = "";
        this.clipFallbacks.delete(parentEl);
      }
    }

    if (host.hasAttribute("data-rv-clip")) {
      host.removeAttribute("data-rv-clip");
      host.style.clipPath = "";
      this.clipFallbacks.delete(host);
    }
    host.querySelectorAll<HTMLElement>("[data-rv-clip]").forEach((el) => {
      el.removeAttribute("data-rv-clip");
      el.style.clipPath = "";
      this.clipFallbacks.delete(el);
    });

    hand.setDown(false);

    // 若是 h1 / h2，切换到 resize 手柄把文字从 0.46 倍拖放到 1.0 倍
    if (isHeading && !this.destroyed && !signal.aborted) {
      const scaledRect = host.getBoundingClientRect();
      if (scaledRect.width > 0 && scaledRect.height > 0) {
        const fullWidth = scaledRect.width / 0.46;
        const fullHeight = scaledRect.height / 0.46;
        const fromPt = clientToPage(scaledRect.right, scaledRect.bottom);
        const toPt = clientToPage(scaledRect.left + fullWidth, scaledRect.top + fullHeight);

        hand.setTool("resize");
        await hand.moveTo(fromPt, { duration: REVEAL_TIMING.resizeMoveMs, signal });
        if (!this.destroyed && !signal.aborted) {
          hand.setDown(true);
          await hand.moveSegment(toPt, {
            duration: REVEAL_TIMING.resizeDragMs,
            signal,
            onStep: (t) => {
              const s = 0.46 + 0.54 * wincEase(t);
              host.style.scale = s.toFixed(4);
            },
          });
          hand.setDown(false);
        }
      }
      host.style.scale = "";
      host.style.transformOrigin = "";
    }
  }

  private typeSingleTextNode(
    host: HTMLElement,
    textNode: Text,
    text: string,
    range: Range | undefined,
    msPerChar: number,
    layer: HTMLDivElement,
    hand: CursorHand,
    signal: AbortSignal,
  ): Promise<void> {
    const total = text.length;
    if (total === 0 || this.destroyed || signal.aborted || !textNode.isConnected) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      let idx = 0;
      let nextCharAt = 0;
      let slipUntil = 0;
      let rafId = 0;

      const finish = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        signal.removeEventListener("abort", finish);
        resolve();
      };

      signal.addEventListener("abort", finish, { once: true });

      const step = (now: number) => {
        if (this.destroyed || signal.aborted || !textNode.isConnected) {
          finish();
          return;
        }
        if (!nextCharAt) {
          nextCharAt = now;
        }
        if (now < slipUntil) {
          rafId = requestAnimationFrame(step);
          return;
        }

        while (idx < total && now >= nextCharAt) {
          if (idx > 1 && idx < total - 1 && Math.random() < TYPO_PROBABILITY) {
            void this.flashTypoSlip(host, layer, textNode, idx, randomTypoChar(text[idx]), hand, signal);
            slipUntil = now + REVEAL_TIMING.typoSlipPauseMs;
            nextCharAt = slipUntil + msPerChar;
            break;
          }

          idx += 1;
          const ch = text[idx - 1];
          let stepMs = msPerChar * (0.85 + Math.random() * 0.3);
          if (ch === " ") stepMs *= 1.2;
          if (/[，。,.!！?？·—：:]/.test(ch)) stepMs *= 1.4;
          nextCharAt += stepMs;
        }

        const clipTarget = textNode.parentElement?.hasAttribute("data-rv-clip")
          ? textNode.parentElement
          : host;

        if (idx >= total) {
          if (range && this.highlight) {
            this.highlight.delete(range);
            this.nodeRanges.delete(textNode);
          } else if (clipTarget.hasAttribute("data-rv-clip")) {
            clipTarget.style.clipPath = "";
            clipTarget.removeAttribute("data-rv-clip");
            this.clipFallbacks.delete(clipTarget);
          }
          finish();
          return;
        }

        if (range && this.highlight) {
          try {
            range.setStart(textNode, idx);
            const caretRect = range.getBoundingClientRect();
            if (caretRect.width > 0 || caretRect.height > 0) {
              hand.place(
                clientToPage(caretRect.left, caretRect.top + caretRect.height * 0.5),
              );
            }
          } catch {
            // ignore
          }
        } else if (clipTarget.hasAttribute("data-rv-clip")) {
          const pct = Math.max(0, 100 - (idx / total) * 100);
          clipTarget.style.clipPath = `inset(0 ${pct.toFixed(1)}% 0 0)`;
        }

        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
    });
  }

  private async drawGuides(
    section: HTMLElement,
    layer: HTMLDivElement,
    signal: AbortSignal,
  ): Promise<void> {
    const container = section.querySelector<HTMLElement>(".container");
    if (!container) {
      return;
    }

    const layerRect = layer.getBoundingClientRect();
    const contRect = container.getBoundingClientRect();
    const style = window.getComputedStyle(container);
    const padL = parseFloat(style.paddingLeft) || 0;
    const padR = parseFloat(style.paddingRight) || 0;

    const guides: HTMLDivElement[] = [];

    const leftGuide = document.createElement("div");
    leftGuide.className = "rv-guide is-full";
    leftGuide.style.left = `${contRect.left - layerRect.left + padL}px`;
    layer.appendChild(leftGuide);
    guides.push(leftGuide);

    const rightGuide = document.createElement("div");
    rightGuide.className = "rv-guide is-full";
    rightGuide.style.left = `${contRect.right - layerRect.left - padR}px`;
    layer.appendChild(rightGuide);
    guides.push(rightGuide);

    const heading = section.querySelector<HTMLElement>("h1, h2");
    if (heading) {
      const hRect = heading.getBoundingClientRect();
      const topGuide = document.createElement("div");
      topGuide.className = "rv-guide rv-across is-full";
      topGuide.style.top = `${hRect.top - layerRect.top}px`;
      layer.appendChild(topGuide);
      guides.push(topGuide);
    }

    await sleep(REVEAL_TIMING.guideHoldMs, signal);
    for (const g of guides) {
      g.style.opacity = "0";
    }
    await sleep(REVEAL_TIMING.guideFadeMs, signal);
    for (const g of guides) {
      g.remove();
    }
  }

  private async revealFrameWithHand(
    el: HTMLElement,
    layer: HTMLDivElement,
    hand: CursorHand,
    signal: AbortSignal,
    section: HTMLElement,
  ): Promise<void> {
    if (this.destroyed || signal.aborted || !el.isConnected) {
      el.removeAttribute("data-rv-hidden");
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) {
      el.removeAttribute("data-rv-hidden");
      return;
    }

    const clipRect = this.getScrollClipRect(el, section);
    const visibleTop = clipRect ? Math.max(rect.top, clipRect.top) : rect.top;
    const visibleBottom = clipRect ? Math.min(rect.bottom, clipRect.bottom) : rect.bottom;
    const visibleHeight = visibleBottom - visibleTop;
    if (visibleHeight < 4) {
      el.removeAttribute("data-rv-hidden");
      return;
    }

    const layerRect = layer.getBoundingClientRect();
    const tlLocal = toSectionCoords(layerRect, rect.left, visibleTop);
    const tlPage = clientToPage(rect.left, visibleTop);
    const brPage = clientToPage(rect.right, visibleBottom);

    const { box, badge } = createFrameBox(true);
    box.style.left = `${tlLocal.x}px`;
    box.style.top = `${tlLocal.y}px`;
    box.style.width = "0px";
    box.style.height = "0px";

    try {
      hand.setTool("cross");
      hand.setAim(false);
      await hand.moveTo(tlPage, {
        overshoot: true,
        speed: REVEAL_TIMING.moveSpeed,
        signal,
      });
      if (this.destroyed || signal.aborted) {
        return;
      }

      layer.appendChild(box);
      hand.setDown(true);

      const diag = Math.hypot(rect.width, visibleHeight);
      const dragMs = el.closest(".mock-window")
        ? compactFrameDragDuration(diag)
        : frameDragDuration(diag);

      await hand.moveSegment(brPage, {
        duration: dragMs,
        signal,
        onStep: (t) => {
          const eased = wincEase(t);
          const w = Math.max(1, Math.round(rect.width * eased));
          const h = Math.max(1, Math.round(visibleHeight * eased));
          box.style.width = `${w}px`;
          box.style.height = `${h}px`;
          badge.textContent = `${w} × ${h}`;
        },
      });

      hand.setDown(false);
      // 蓝框拖拽完成瞬间立即显现真实轮廓并异步淡出蓝框，不阻塞后续渲染
      el.removeAttribute("data-rv-hidden");
      el.classList.add("rv-arrive");

      box.classList.add("rv-leaving");
      window.setTimeout(() => box.remove(), 260);
    } finally {
      el.removeAttribute("data-rv-hidden");
      if (!box.classList.contains("rv-leaving")) {
        box.remove();
      }
    }
  }

  private async flashTypoSlip(
    el: HTMLElement,
    layer: HTMLDivElement,
    textNode: Node,
    idx: number,
    slipChar: string,
    hand: { place: (pt: Point) => void },
    signal: AbortSignal,
  ): Promise<void> {
    try {
      const probe = document.createRange();
      probe.setStart(textNode, idx);
      probe.setEnd(textNode, Math.min(idx + 1, textNode.textContent?.length ?? idx));
      const rect = probe.getBoundingClientRect();
      const layerRect = layer.getBoundingClientRect();

      const slip = document.createElement("span");
      slip.className = "rv-slip";
      slip.textContent = slipChar;
      const computed = window.getComputedStyle(el);
      slip.style.font = computed.font;
      slip.style.left = `${rect.left - layerRect.left}px`;
      slip.style.top = `${rect.top - layerRect.top}px`;
      layer.appendChild(slip);

      hand.place(clientToPage(rect.left + rect.width, rect.top + rect.height * 0.5));
      await sleep(REVEAL_TIMING.typoSlipPauseMs, signal);
      slip.remove();
    } catch {
      // ignore
    }
  }

  private async playSlotClash(
    slotEl: HTMLElement,
    layer: HTMLDivElement,
    signal: AbortSignal,
  ): Promise<void> {
    const rect = slotEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) {
      return;
    }

    const layerRect = layer.getBoundingClientRect();
    const ptA = clientToPage(rect.left + rect.width * 0.25, rect.top + rect.height * 0.5);
    const ptB = clientToPage(rect.left + rect.width * 0.75, rect.top + rect.height * 0.5);

    const a = await this.pool.acquire(ptA, signal);
    const b = await this.pool.acquire(ptB, signal);
    if (!a || !b || this.destroyed || signal.aborted) {
      a?.release();
      b?.release();
      return;
    }
    const { box, badge } = createFrameBox(false);
    box.classList.add("rv-clash");
    box.style.left = `${rect.left - layerRect.left}px`;
    box.style.top = `${rect.top - layerRect.top}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    badge.textContent = "clash";

    try {
      a.hand.setTool("arrow");
      b.hand.setTool("arrow");
      await Promise.all([
        a.hand.moveTo(ptA, { overshoot: false, speed: REVEAL_TIMING.moveSpeed, bow: 0.04, signal }),
        b.hand.moveTo(ptB, { overshoot: false, speed: REVEAL_TIMING.moveSpeed, bow: -0.04, signal }),
      ]);
      if (this.destroyed || signal.aborted) {
        return;
      }

      a.hand.setDown(true);
      b.hand.setDown(true);
      layer.appendChild(box);
      await sleep(REVEAL_TIMING.clashHoldMs, signal);

      box.classList.add("rv-leaving");
      a.hand.setDown(false);
      b.hand.setDown(false);
      window.setTimeout(() => box.remove(), 240);
    } finally {
      if (!box.classList.contains("rv-leaving")) {
        box.remove();
      }
      a.release();
      b.release();
    }
  }

  private async drawSvgPaths(
    svg: SVGElement,
    signal: AbortSignal,
    section: HTMLElement,
  ): Promise<void> {
    const paths = Array.from(svg.querySelectorAll<SVGGeometryElement>("path, line")).filter(
      (p) =>
        typeof p.getTotalLength === "function" &&
        typeof p.getPointAtLength === "function" &&
        Boolean(p.style.strokeDasharray),
    );
    const svgNodes = Array.from(svg.querySelectorAll<SVGElement>("[data-rv-svg='hidden']"));

    const restoreAllSvg = () => this.restoreSvgImmediate(svg);

    if (this.destroyed || signal.aborted || !svg.isConnected) {
      restoreAllSvg();
      return;
    }

    if (svg instanceof HTMLElement || svg.parentElement) {
      const hostEl = svg.parentElement;
      if (hostEl && this.isClippedOutsideContainer(hostEl, section)) {
        restoreAllSvg();
        return;
      }
    }

    const svgRect = svg.getBoundingClientRect();
    if (svgRect.width < 10) {
      restoreAllSvg();
      return;
    }

    if (paths.length === 0) {
      if (svgNodes.length === 0) {
        return;
      }
      // 演示缩略图等纯几何矢量卡片逐层显现内部构图
      if (svg.closest(".mock-card-thumb")) {
        const batches = Math.min(4, svgNodes.length);
        const stepSize = Math.ceil(svgNodes.length / batches);
        for (let b = 0; b < batches; b += 1) {
          if (this.destroyed || signal.aborted) {
            break;
          }
          const end = Math.min((b + 1) * stepSize, svgNodes.length);
          for (let k = b * stepSize; k < end; k += 1) {
            svgNodes[k].setAttribute("data-rv-svg", "shown");
          }
          if (b < batches - 1) {
            await sleep(34, signal);
          }
        }
      }
      restoreAllSvg();
      return;
    }

    const isCompactThumb = Boolean(svg.closest(".mock-card-thumb"));
    const hopMs = isCompactThumb ? REVEAL_TIMING.compactSvgHopMs : REVEAL_TIMING.svgHopMs;
    const drawMinMs = isCompactThumb
      ? REVEAL_TIMING.compactSvgDrawMinMs
      : REVEAL_TIMING.svgDrawMinMs;
    const drawMaxMs = isCompactThumb
      ? REVEAL_TIMING.compactSvgDrawMaxMs
      : REVEAL_TIMING.svgDrawMaxMs;
    const drawPerPxMs = isCompactThumb
      ? REVEAL_TIMING.compactSvgDrawPerPxMs
      : REVEAL_TIMING.svgDrawPerPxMs;

    const firstPt = this.svgPointToClient(svg, paths[0].getPointAtLength(0));
    const acquired = await this.pool.acquire(firstPt, signal);
    if (!acquired) {
      restoreAllSvg();
      return;
    }
    const { hand, release } = acquired;

    try {
      hand.setTool("pen");
      hand.setAim(false);
      await hand.moveTo(firstPt, {
        overshoot: false,
        speed: REVEAL_TIMING.moveSpeed,
        bow: 0.04,
        signal,
      });
      if (this.destroyed || signal.aborted) {
        return;
      }

      hand.setDown(true);
      for (let i = 0; i < paths.length; i += 1) {
        const path = paths[i];
        if (this.destroyed || signal.aborted) {
          break;
        }
        const len = path.getTotalLength();
        if (len <= 0) {
          continue;
        }
        const startPt = this.svgPointToClient(svg, path.getPointAtLength(0));
        await hand.moveSegment(startPt, { duration: hopMs, signal });

        const endPt = this.svgPointToClient(svg, path.getPointAtLength(len));
        await hand.moveSegment(endPt, {
          duration: Math.min(Math.max(len * drawPerPxMs, drawMinMs), drawMaxMs),
          signal,
          onStep: (t) => {
            const progress = 0.5 - Math.cos(Math.PI * t) / 2;
            path.style.strokeDashoffset = `${len * (1 - progress)}`;
            const pt = this.svgPointToClient(svg, path.getPointAtLength(len * progress));
            hand.place(pt);
          },
        });

        path.style.strokeDashoffset = "";
        path.style.strokeDasharray = path.dataset.origDasharray ?? "";

        const ratio = (i + 1) / paths.length;
        const revealCount = Math.ceil(svgNodes.length * ratio);
        for (let k = 0; k < revealCount; k += 1) {
          svgNodes[k].setAttribute("data-rv-svg", "shown");
        }
      }
      hand.setDown(false);
    } finally {
      restoreAllSvg();
      release();
    }
  }

  private svgPointToClient(svg: SVGElement, pt: DOMPoint): Point {
    const rect = svg.getBoundingClientRect();
    const vb = (svg as SVGSVGElement).viewBox?.baseVal;
    const vbW = vb && vb.width > 0 ? vb.width : rect.width;
    const vbH = vb && vb.height > 0 ? vb.height : rect.height;
    return clientToPage(
      rect.left + (pt.x / vbW) * rect.width,
      rect.top + (pt.y / vbH) * rect.height,
    );
  }

  resetAndRestoreAll(): void {
    document.querySelectorAll<HTMLElement>("[data-section]").forEach((sec) => {
      this.restoreSectionImmediate(sec);
    });
    if (this.highlight) {
      for (const r of this.nodeRanges.values()) {
        this.highlight.delete(r);
      }
      this.nodeRanges.clear();
    }
    this.clipFallbacks.forEach((el) => {
      el.removeAttribute("data-rv-clip");
      el.style.clipPath = "";
    });
    this.clipFallbacks.clear();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (this.dominantCheckTimer) {
      window.clearTimeout(this.dominantCheckTimer);
      this.dominantCheckTimer = 0;
    }
    this.abort.abort();
    for (const ctrl of this.sectionAborts.values()) {
      ctrl.abort();
    }
    this.sectionAborts.clear();
    this.observer?.disconnect();
    this.observer = null;

    window.removeEventListener("pointermove", this.onPointerMoveBound);
    window.removeEventListener("scroll", this.onScrollBound);
    window.removeEventListener("resize", this.onResizeBound);

    this.resetAndRestoreAll();
    if (HIGHLIGHT_SUPPORTED) {
      CSS.highlights.delete(HIGHLIGHT_NAME);
    }
    document.querySelectorAll(".rv-layer").forEach((el) => el.remove());
    document.documentElement.classList.remove("is-preparing");
    delete document.documentElement.dataset.reveal;
    this.pool.destroy();
  }
}
