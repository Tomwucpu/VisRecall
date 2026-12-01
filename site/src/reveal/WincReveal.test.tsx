import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_HANDS,
  frameDragDuration,
  nearestEdgePoint,
  SWARM_CONFIG,
  wincEase,
} from "./constants";
import { CursorHand, HandPool } from "./hands";
import { useWincHeroReady } from "./heroReadyContext";
import { WincRevealProvider } from "./WincRevealProvider";
import { LangProvider } from "../i18n/LangProvider";
import { MockApp } from "../mock/MockApp";

function mockMatchMedia(reduced: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reduced : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

describe("winc reveal constants & physics", () => {
  it("computes monotonic easing from 0 to 1", () => {
    expect(wincEase(0)).toBe(0);
    expect(wincEase(1)).toBe(1);
    expect(wincEase(0.5)).toBeGreaterThan(0.4);
    expect(wincEase(0.5)).toBeLessThan(0.8);
  });

  it("clamps wireframe drag duration between 300ms and 560ms", () => {
    expect(frameDragDuration(10)).toBe(300);
    expect(frameDragDuration(5000)).toBe(560);
  });

  it("picks nearest offscreen viewport edge for entry/exit in page coordinates", () => {
    Object.defineProperty(window, "innerWidth", { value: 1200, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "scrollX", { value: 0, configurable: true });
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    expect(nearestEdgePoint({ x: 30, y: 400 }, 40)).toEqual({ x: -40, y: 400 });
    expect(nearestEdgePoint({ x: 1180, y: 400 }, 40)).toEqual({ x: 1240, y: 400 });
    expect(nearestEdgePoint({ x: 600, y: 20 }, 40)).toEqual({ x: 600, y: -40 });
    expect(nearestEdgePoint({ x: 600, y: 780 }, 40)).toEqual({ x: 600, y: 840 });

    Object.defineProperty(window, "scrollY", { value: 1500, configurable: true });
    expect(nearestEdgePoint({ x: 600, y: 1520 }, 40)).toEqual({ x: 600, y: 1460 });
    expect(nearestEdgePoint({ x: 600, y: 2280 }, 40)).toEqual({ x: 600, y: 2340 });
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });
});

describe("CursorHand & HandPool mouse-follow swarm", () => {
  let nowMs = 0;
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
  let nextRafId = 1;

  beforeEach(() => {
    vi.useFakeTimers();
    nowMs = 1000;
    rafQueue = [];
    nextRafId = 1;

    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.querySelectorAll(".rv-hands").forEach((el) => el.remove());
  });

  const stepRaf = (deltaMs: number) => {
    nowMs += deltaMs;
    const batch = [...rafQueue];
    rafQueue = [];
    for (const item of batch) {
      item.cb(nowMs);
    }
  };

  it("rotates arrow icon toward velocity when aim is enabled and toggles is-down", () => {
    const hand = new CursorHand(0, { x: 100, y: 100 });
    document.body.appendChild(hand.el);

    hand.setAim(true);
    hand.place({ x: 180, y: 110 });
    const icon = hand.el.querySelector(".rv-icon") as HTMLElement;
    expect(icon.style.rotate).toContain("rad");

    hand.setDown(true);
    expect(hand.el.classList.contains("is-down")).toBe(true);

    hand.setTool("cross");
    expect(hand.el.dataset.tool).toBe("cross");
    expect(icon.style.rotate).toBe("");

    hand.destroy();
  });

  it("caps active cursors at 7 and continuously tracks mouse on the background layer", async () => {
    const pool = new HandPool(document.body);

    // 并发申请 10 个指针时，最多只允许创建并存在 7 个，第 8+ 个排队等待释放
    const firstSeven = await Promise.all(
      Array.from({ length: MAX_HANDS }, (_, i) => pool.acquire({ x: i * 40, y: 100 })),
    );
    expect(pool.handCount).toBe(MAX_HANDS);
    expect(pool.container.querySelectorAll(".rv-hand").length).toBe(MAX_HANDS);

    let eighthResolved = false;
    const eighthPromise = pool.acquire({ x: 500, y: 100 }).then((res) => {
      eighthResolved = true;
      return res;
    });
    await Promise.resolve();
    expect(eighthResolved).toBe(false);
    expect(pool.handCount).toBe(MAX_HANDS);

    firstSeven[0]?.release();
    const eighth = await eighthPromise;
    expect(eighthResolved).toBe(true);
    expect(pool.handCount).toBe(MAX_HANDS);
    eighth?.release();
    for (let i = 1; i < firstSeven.length; i += 1) {
      firstSeven[i]?.release();
    }

    // 渲染完成后切换到背景图层（.is-background）并持续跟踪鼠标
    pool.enableMouseFollow();
    pool.onPointerMove(640, 400);

    expect(pool.container.classList.contains("is-background")).toBe(true);
    const hands = pool.container.querySelectorAll<HTMLElement>(".rv-hand");
    expect(hands.length).toBe(SWARM_CONFIG.maxCount);
    hands.forEach((el) => {
      expect(el.dataset.tool).toBe("arrow");
    });

    const beforeTransform = hands[0].style.transform;
    stepRaf(32);
    stepRaf(32);
    expect(hands[0].style.transform).not.toBe(beforeTransform);

    // 长时间静止（> 8000ms）与滚动后仍保持背景图层持续跟踪，不会驱散指针
    for (let i = 0; i < 10; i += 1) {
      stepRaf(850);
    }
    pool.onScroll();
    const afterIdleTransform = hands[0].style.transform;
    stepRaf(32);
    expect(hands[0].style.transform).not.toBe(afterIdleTransform);
    expect(pool.container.classList.contains("is-background")).toBe(true);
    expect(pool.container.querySelectorAll(".rv-hand").length).toBe(MAX_HANDS);

    // 新区块开始建造时切回前景，建造结束后立刻回到背景继续追踪
    pool.beginBuild();
    expect(pool.container.classList.contains("is-background")).toBe(false);
    pool.endBuild();
    expect(pool.container.classList.contains("is-background")).toBe(true);

    pool.destroy();
    expect(document.querySelector(".rv-hands")).toBeNull();
  });
});

describe("WincRevealProvider", () => {
  beforeEach(() => {
    mockMatchMedia(false);
  });

  afterEach(() => {
    document.documentElement.classList.remove("is-preparing");
    delete document.documentElement.dataset.reveal;
    document.querySelectorAll(".rv-hands, .rv-layer").forEach((el) => el.remove());
  });

  it("immediately sets heroReady without mounting hands when reduced motion is enabled", () => {
    mockMatchMedia(true);
    let readyState = false;
    function Probe() {
      readyState = useWincHeroReady();
      return null;
    }

    render(
      <LangProvider initialLang="zh">
        <WincRevealProvider>
          <Probe />
        </WincRevealProvider>
      </LangProvider>,
    );

    expect(readyState).toBe(true);
    expect(document.querySelector(".rv-hands")).toBeNull();
  });

  it("mounts .rv-hands overlay and cleans up on unmount", async () => {
    const { unmount } = render(
      <LangProvider initialLang="zh">
        <WincRevealProvider>
          <section data-section="" className="hero-section">
            <div className="container">
              <h1>过目之物，一句寻回。</h1>
            </div>
          </section>
        </WincRevealProvider>
      </LangProvider>,
    );

    expect(document.querySelector(".rv-hands")).toBeInTheDocument();

    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });

    unmount();
    expect(document.querySelector(".rv-hands")).toBeNull();
    expect(document.documentElement.dataset.reveal).toBeUndefined();
  });

  it("hides all [data-frame] elements and clips/highlights text immediately on start before animation finishes", async () => {
    const originalIO = globalThis.IntersectionObserver;
    const observeMock = vi.fn();
    globalThis.IntersectionObserver = class {
      observe = observeMock;
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains("flow-section") || this.closest(".flow-section")) {
        return { top: 1200, bottom: 1800, left: 0, right: 1000, width: 1000, height: 600 } as DOMRect;
      }
      if (this.classList.contains("hero-section") || this.closest(".hero-section")) {
        return { top: 0, bottom: 760, left: 0, right: 1000, width: 1000, height: 760 } as DOMRect;
      }
      return originalRect.call(this);
    });

    const { unmount } = render(
      <LangProvider initialLang="zh">
        <WincRevealProvider>
          <section data-section="" className="hero-section">
            <div className="container">
              <span className="section-eyebrow">LOCAL-FIRST</span>
              <h1>过目之物，一句寻回。</h1>
              <a className="btn" data-frame="">
                下载 Windows 版
              </a>
            </div>
          </section>
          <section data-section="" className="flow-section">
            <div className="container">
              <h2>三步，从看见到找回</h2>
              <li className="flow-step" data-frame="">
                <h3>收集</h3>
                <p>热键框选截图</p>
              </li>
            </div>
          </section>
        </WincRevealProvider>
      </LangProvider>,
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    const flowCard = document.querySelector(".flow-step") as HTMLElement;
    const flowTitle = document.querySelector(".flow-section h2") as HTMLElement;
    const flowBody = document.querySelector(".flow-step p") as HTMLElement;

    // 处于视口之外的 [data-frame] 必须保持 data-rv-hidden（绝不提前露轮廓）
    expect(flowCard.hasAttribute("data-rv-hidden")).toBe(true);
    // 处于视口之外的文字也必须先被隐藏（clip 或 Highlight），绝不提前露字
    expect(flowTitle.style.scale).toBe("0.46");
    expect(flowBody.hasAttribute("data-rv-clip") || typeof Highlight !== "undefined").toBe(true);
    expect(observeMock).toHaveBeenCalled();

    unmount();
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;
  });

  it("does not pre-render sections that only peek into bottom 18% margin", async () => {
    const originalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      // 仅顶部 60px 刚露进视口最底端（740 > 800 * 0.82 = 656），尚未正式浏览到
      if (this.classList.contains("flow-section") || this.closest(".flow-section")) {
        return { top: 740, bottom: 1200, left: 0, right: 1000, width: 1000, height: 460 } as DOMRect;
      }
      if (this.classList.contains("hero-section") || this.closest(".hero-section")) {
        return { top: 0, bottom: 700, left: 0, right: 1000, width: 1000, height: 700 } as DOMRect;
      }
      return originalRect.call(this);
    });

    const { unmount } = render(
      <LangProvider initialLang="zh">
        <WincRevealProvider>
          <section data-section="" className="hero-section">
            <div className="container">
              <h1>过目之物，一句寻回。</h1>
            </div>
          </section>
          <section data-section="" className="flow-section">
            <div className="container">
              <li className="flow-step" data-frame="">
                <h3>收集</h3>
              </li>
            </div>
          </section>
        </WincRevealProvider>
      </LangProvider>,
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });

    const flowCard = document.querySelector(".flow-step") as HTMLElement;
    expect(flowCard.hasAttribute("data-rv-hidden")).toBe(true);

    unmount();
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;
  });

  it("prepares MockApp internal frames, text, and SVGs for architectural reveal", async () => {
    const originalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains("demo-section") || this.closest(".demo-section")) {
        return { top: 1400, bottom: 2100, left: 0, right: 1000, width: 1000, height: 700 } as DOMRect;
      }
      if (this.classList.contains("hero-section") || this.closest(".hero-section")) {
        return { top: 0, bottom: 760, left: 0, right: 1000, width: 1000, height: 760 } as DOMRect;
      }
      return originalRect.call(this);
    });

    const { unmount } = render(
      <LangProvider initialLang="zh">
        <WincRevealProvider>
          <section data-section="" className="hero-section">
            <div className="container">
              <h1>过目之物，一句寻回。</h1>
            </div>
          </section>
          <section data-section="" className="demo-section">
            <div className="container">
              <div className="demo-mock-wrap" data-frame="">
                <MockApp
                  mode="interactive"
                  query=""
                  onQueryChange={vi.fn()}
                  selectedId={null}
                  onSelectId={vi.fn()}
                />
              </div>
            </div>
          </section>
        </WincRevealProvider>
      </LangProvider>,
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    const mockWindow = document.querySelector(".mock-window") as HTMLElement;
    const mockSidebar = document.querySelector(".mock-sidebar") as HTMLElement;
    const mockSearchBar = document.querySelector(".mock-search-bar") as HTMLElement;
    const mockCard = document.querySelector(".mock-card") as HTMLElement;
    const mockCardTitle = document.querySelector(".mock-card-title") as HTMLElement;
    const mockThumbSvg = document.querySelector(".mock-card-thumb svg") as SVGElement;

    expect(mockWindow.hasAttribute("data-instant")).toBe(false);
    expect(mockSidebar.hasAttribute("data-rv-hidden")).toBe(true);
    expect(mockSearchBar.hasAttribute("data-rv-hidden")).toBe(true);
    expect(mockCard.hasAttribute("data-rv-hidden")).toBe(true);
    expect(mockThumbSvg.hasAttribute("data-draw-svg")).toBe(true);
    expect(mockCardTitle.hasAttribute("data-rv-clip") || typeof Highlight !== "undefined").toBe(true);

    unmount();
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;
  });

  it("renders nested components strictly level-by-level from outside to inside", async () => {
    const originalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.closest(".hero-section") || this.classList.contains("hero-section")) {
        return { top: 20, bottom: 320, left: 20, right: 620, width: 600, height: 300 } as DOMRect;
      }
      return originalRect.call(this);
    });
    const originalSvgRect = SVGElement.prototype.getBoundingClientRect;
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: SVGElement,
    ) {
      if (this.closest(".hero-section")) {
        return { top: 180, bottom: 300, left: 20, right: 620, width: 600, height: 120 } as DOMRect;
      }
      return originalSvgRect.call(this);
    });

    const revealOrder: string[] = [];
    const { WincOrchestrator } = await import("./orchestrator");

    const container = document.createElement("div");
    container.innerHTML = `
      <section data-section="" class="hero-section">
        <div class="container">
          <div id="outer-a" data-frame="">
            <div id="mid-a" data-frame="">
              <span id="inner-a" data-frame=""></span>
            </div>
          </div>
          <div id="outer-b" data-frame="">
            <div id="mid-b" data-frame=""></div>
          </div>
        </div>
      </section>
    `;
    document.body.appendChild(container);

    const observer = new MutationObserver((records) => {
      for (const rec of records) {
        if (
          rec.type === "attributes" &&
          rec.attributeName === "data-rv-hidden" &&
          rec.target instanceof HTMLElement &&
          !rec.target.hasAttribute("data-rv-hidden") &&
          rec.target.id
        ) {
          revealOrder.push(rec.target.id);
        }
      }
    });
    observer.observe(container, { attributes: true, subtree: true, attributeFilter: ["data-rv-hidden"] });

    const orchestrator = new WincOrchestrator();
    await orchestrator.start();
    await new Promise((r) => setTimeout(r, 0));

    observer.disconnect();
    orchestrator.destroy();
    container.remove();
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;

    // 同一层级统一完成再进入下一层级：outer-a/b 必须全部早于 mid-a/b，mid-a/b 全部早于 inner-a
    const maxOuterIdx = Math.max(revealOrder.indexOf("outer-a"), revealOrder.indexOf("outer-b"));
    const minMidIdx = Math.min(revealOrder.indexOf("mid-a"), revealOrder.indexOf("mid-b"));
    const maxMidIdx = Math.max(revealOrder.indexOf("mid-a"), revealOrder.indexOf("mid-b"));
    const innerIdx = revealOrder.indexOf("inner-a");

    expect(maxOuterIdx).toBeGreaterThanOrEqual(0);
    expect(minMidIdx).toBeGreaterThan(maxOuterIdx);
    expect(innerIdx).toBeGreaterThan(maxMidIdx);
  });

  it("renders tech badge title (with data-highlight) before its description and concurrently with diagram SVG", async () => {
    const originalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.closest(".hero-section") || this.classList.contains("hero-section")) {
        return { top: 20, bottom: 320, left: 20, right: 620, width: 600, height: 300 } as DOMRect;
      }
      return originalRect.call(this);
    });
    const originalSvgRect = SVGElement.prototype.getBoundingClientRect;
    vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: SVGElement,
    ) {
      if (this.closest(".hero-section")) {
        return { top: 180, bottom: 300, left: 20, right: 620, width: 600, height: 120 } as DOMRect;
      }
      return originalSvgRect.call(this);
    });

    const events: string[] = [];
    const { WincOrchestrator } = await import("./orchestrator");

    const container = document.createElement("div");
    container.innerHTML = `
      <section data-section="" class="hero-section">
        <div class="container">
          <div class="tech-badge" data-frame="">
            <strong class="tech-badge-label" data-highlight="sweep">Tauri 2 · Rust</strong>
            <span class="tech-badge-sub">原生 Win32 / D3D11 壳层</span>
          </div>
          <div class="tech-diagram-wrap" data-frame="">
            <svg class="tech-diagram-svg" data-draw-svg="" viewBox="0 0 200 100">
              <rect x="10" y="10" width="80" height="40"></rect>
            </svg>
          </div>
        </div>
      </section>
    `;
    document.body.appendChild(container);

    const observer = new MutationObserver((records) => {
      for (const rec of records) {
        if (rec.type === "attributes" && rec.target instanceof Element) {
          if (
            rec.attributeName === "data-rv-unlit" &&
            !rec.target.hasAttribute("data-rv-unlit") &&
            rec.target.classList.contains("tech-badge-label")
          ) {
            events.push("title-unlit-cleared");
          }
          if (
            rec.attributeName === "data-rv-clip" &&
            !rec.target.hasAttribute("data-rv-clip") &&
            rec.target.classList.contains("tech-badge-label")
          ) {
            events.push("title-done");
          }
          if (
            rec.attributeName === "data-rv-clip" &&
            !rec.target.hasAttribute("data-rv-clip") &&
            rec.target.classList.contains("tech-badge-sub")
          ) {
            events.push("desc-done");
          }
          if (
            rec.attributeName === "data-rv-svg" &&
            rec.target.getAttribute("data-rv-svg") === "shown"
          ) {
            events.push("svg-shown");
          }
        }
      }
    });
    observer.observe(container, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-rv-unlit", "data-rv-clip", "data-rv-svg"],
    });

    const orchestrator = new WincOrchestrator();
    await orchestrator.start();
    await new Promise((r) => setTimeout(r, 0));

    observer.disconnect();
    orchestrator.destroy();
    container.remove();
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;

    const titleUnlitIdx = events.indexOf("title-unlit-cleared");
    const svgIdx = events.indexOf("svg-shown");
    const descIdx = events.indexOf("desc-done");
    const titleDoneIdx = events.indexOf("title-done");

    expect(titleUnlitIdx).toBeGreaterThanOrEqual(0);
    expect(svgIdx).toBeGreaterThanOrEqual(0);
    expect(descIdx).toBeGreaterThan(titleUnlitIdx);
    if (titleDoneIdx >= 0) {
      expect(descIdx).toBeGreaterThan(titleDoneIdx);
    }
  });

  it("renders only the dominant section with higher viewport share and skips edge-peeking sections until scrolled into dominance", async () => {
    const originalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    let scrollPhase: "hero-dominant" | "flow-dominant" = "hero-dominant";

    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains("hero-section") || this.closest(".hero-section")) {
        return scrollPhase === "hero-dominant"
          ? ({ top: 0, bottom: 540, left: 0, right: 1000, width: 1000, height: 540 } as DOMRect)
          : ({ top: -460, bottom: 80, left: 0, right: 1000, width: 1000, height: 540 } as DOMRect);
      }
      if (this.classList.contains("flow-section") || this.closest(".flow-section")) {
        // 初期仅在底端露出 160px（20% < 28%，且远小于 Hero 的 540px），滚动后占 560px 成为主模块
        return scrollPhase === "hero-dominant"
          ? ({ top: 640, bottom: 1200, left: 0, right: 1000, width: 1000, height: 560 } as DOMRect)
          : ({ top: 120, bottom: 680, left: 0, right: 1000, width: 1000, height: 560 } as DOMRect);
      }
      return originalRect.call(this);
    });

    const { WincOrchestrator } = await import("./orchestrator");
    const container = document.createElement("div");
    container.innerHTML = `
      <section data-section="" class="hero-section">
        <div class="container"></div>
      </section>
      <section data-section="" class="flow-section">
        <div class="container">
          <div id="flow-card" data-frame=""></div>
        </div>
      </section>
    `;
    document.body.appendChild(container);

    const orchestrator = new WincOrchestrator();
    await orchestrator.start();

    const flowCard = document.getElementById("flow-card") as HTMLElement;
    // Hero 占主导时，边缘露出一部分的 Flow 模块绝不提前渲染
    expect(flowCard.hasAttribute("data-rv-hidden")).toBe(true);

    // 模拟滚动使 Flow 成为窗口占比较高的主模块
    scrollPhase = "flow-dominant";
    window.dispatchEvent(new Event("scroll"));

    await new Promise((r) => setTimeout(r, 950));
    expect(flowCard.hasAttribute("data-rv-hidden")).toBe(false);

    orchestrator.destroy();
    container.remove();
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;
  });

  it("tracks mouse in page coordinates across window scroll", () => {
    vi.useFakeTimers();
    let nowMs = 1000;
    let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextRafId = 1;
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "scrollX", { value: 0, configurable: true });
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    });

    const stepRaf = (deltaMs: number) => {
      nowMs += deltaMs;
      const batch = [...rafQueue];
      rafQueue = [];
      for (const item of batch) {
        item.cb(nowMs);
      }
    };

    const pool = new HandPool(document.body);
    pool.enableMouseFollow();
    pool.onPointerMove(500, 300);
    for (let i = 0; i < 6; i += 1) {
      stepRaf(32);
    }

    // 滚动页面 1200px 后，背景指针围绕页面坐标 (500, 1500) 追踪，而非停留在视口坐标 (500, 300)
    Object.defineProperty(window, "scrollY", { value: 1200, configurable: true });
    for (let i = 0; i < 20; i += 1) {
      stepRaf(32);
    }

    const firstHand = pool.container.querySelector(".rv-hand") as HTMLElement;
    const match = /translate\(([-.\d]+)px,\s*([-.\d]+)px\)/.exec(firstHand.style.transform);
    expect(match).not.toBeNull();
    const yPos = Number(match![2]);
    expect(yPos).toBeGreaterThan(1200);

    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    pool.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("reveals a compact site-footer at page bottom once dominant section finishes", async () => {
    const originalIO = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof IntersectionObserver;

    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "scrollY", { value: 1200, configurable: true });
    Object.defineProperty(document.documentElement, "scrollHeight", {
      value: 2000,
      configurable: true,
    });

    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.classList.contains("hero-section") || this.closest(".hero-section")) {
        return { top: 0, bottom: 520, left: 0, right: 1000, width: 1000, height: 520 } as DOMRect;
      }
      if (this.classList.contains("site-footer") || this.closest(".site-footer")) {
        // 模拟桌面端 44px 高的紧凑 footer-inner
        return { top: 710, bottom: 754, left: 0, right: 1000, width: 1000, height: 44 } as DOMRect;
      }
      return originalRect.call(this);
    });

    const { WincOrchestrator } = await import("./orchestrator");
    const container = document.createElement("div");
    container.innerHTML = `
      <section data-section="" class="hero-section">
        <div class="container"></div>
      </section>
      <footer class="site-footer" data-section="">
        <div class="container footer-inner">
          <div class="footer-copy" data-frame="">MIT / Apache-2.0</div>
        </div>
      </footer>
    `;
    document.body.appendChild(container);

    const orchestrator = new WincOrchestrator();
    await orchestrator.start();

    const footerCopy = container.querySelector(".footer-copy") as HTMLElement;
    // 主区块完成后自动补渲染底部紧凑页脚，不再因为高度 < 60px 卡死
    await new Promise((r) => setTimeout(r, 1500));
    expect(footerCopy.hasAttribute("data-rv-hidden")).toBe(false);

    orchestrator.destroy();
    container.remove();
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    vi.restoreAllMocks();
    globalThis.IntersectionObserver = originalIO;
  });
});
