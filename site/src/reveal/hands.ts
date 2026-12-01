import {
  HAND_COLORS,
  HAND_NAMES,
  MAX_HANDS,
  SWARM_CONFIG,
  TOOL_HOTSPOT,
  TOOL_SVG_INNER,
  nearestEdgePoint,
  travelDuration,
  wincEase,
  type CursorTool,
  type Point,
} from "./constants";

const REST_HEADING = Math.atan2(-1, -1); // -3π/4，对应 arrow 图标默认朝左上

export type MoveOptions = {
  duration?: number;
  speed?: number;
  targetSize?: number;
  bow?: number;
  overshoot?: boolean;
  easing?: (t: number) => number;
  onStep?: (progress: number, pos: Point) => void;
  signal?: AbortSignal;
};

type OrbitSpec = {
  r: number;
  speed: number;
  phase: number;
  lag: number;
};

export class CursorHand {
  readonly id: number;
  readonly el: HTMLElement;
  private readonly iconEl: HTMLSpanElement;
  private readonly svgEl: SVGSVGElement;
  private tool: CursorTool = "arrow";
  private down = false;
  private aim = false;
  private heading = REST_HEADING;
  private destroyed = false;
  private currentRaf = 0;

  pos: Point;
  busy = false;
  inSwarm = false;
  retiring = false;
  lastActiveAt = 0;

  constructor(id: number, startPos: Point) {
    this.id = id;
    this.pos = { ...startPos };
    this.lastActiveAt = performance.now();

    const color = HAND_COLORS[id % HAND_COLORS.length];
    const name = HAND_NAMES[id % HAND_NAMES.length];
    const tilt = ((Math.random() - 0.5) * 9).toFixed(2);

    const el = document.createElement("i");
    el.className = `rv-hand k-${color}`;
    el.dataset.tool = "arrow";

    const icon = document.createElement("span");
    icon.className = "rv-icon";
    const hotspot = TOOL_HOTSPOT.arrow;
    icon.style.transformOrigin = `${hotspot.x}px ${hotspot.y}px`;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = TOOL_SVG_INNER.arrow;

    icon.appendChild(svg);

    const tag = document.createElement("span");
    tag.className = "rv-tag";
    tag.style.rotate = `${tilt}deg`;
    tag.textContent = name;

    el.appendChild(icon);
    el.appendChild(tag);

    this.el = el;
    this.iconEl = icon;
    this.svgEl = svg;

    this.place(startPos);
  }

  setTool(nextTool: CursorTool): void {
    if (this.tool === nextTool) {
      return;
    }
    this.tool = nextTool;
    this.el.dataset.tool = nextTool;
    this.svgEl.innerHTML = TOOL_SVG_INNER[nextTool];
    const hotspot = TOOL_HOTSPOT[nextTool];
    this.iconEl.style.transformOrigin = `${hotspot.x}px ${hotspot.y}px`;
    if (nextTool !== "arrow") {
      this.iconEl.style.rotate = "";
    }
    this.place(this.pos);
  }

  setDown(nextDown: boolean): void {
    if (this.down === nextDown) {
      return;
    }
    this.down = nextDown;
    this.el.classList.toggle("is-down", nextDown);
  }

  setAim(nextAim: boolean): void {
    this.aim = nextAim;
    if (!nextAim) {
      this.heading = REST_HEADING;
      this.iconEl.style.rotate = "";
    }
  }

  place(nextPos: Point): void {
    if (this.destroyed) {
      return;
    }
    const dx = nextPos.x - this.pos.x;
    const dy = nextPos.y - this.pos.y;
    const dist = Math.hypot(dx, dy);

    if (this.aim && this.tool === "arrow" && dist > 0.8) {
      const angle = Math.atan2(dy, dx);
      this.heading +=
        Math.atan2(Math.sin(angle - this.heading), Math.cos(angle - this.heading)) * 0.25;
      const delta = this.heading - REST_HEADING;
      this.iconEl.style.rotate = Math.abs(delta) > 0.002 ? `${delta}rad` : "";
    }

    this.pos = { x: nextPos.x, y: nextPos.y };
    const hotspot = TOOL_HOTSPOT[this.tool];
    this.el.style.transform = `translate(${nextPos.x - hotspot.x}px, ${nextPos.y - hotspot.y}px)`;
  }

  cancelMotion(): void {
    if (this.currentRaf) {
      cancelAnimationFrame(this.currentRaf);
      this.currentRaf = 0;
    }
  }

  moveSegment(target: Point, opts: MoveOptions = {}): Promise<void> {
    if (this.destroyed || opts.signal?.aborted) {
      return Promise.resolve();
    }
    this.cancelMotion();

    const start = { ...this.pos };
    const dx = target.x - start.x;
    const dy = target.y - start.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 0.5 && !opts.onStep) {
      this.place(target);
      this.lastActiveAt = performance.now();
      return Promise.resolve();
    }

    const duration = Math.max(
      opts.duration ?? travelDuration(dist, opts.targetSize ?? 36, opts.speed ?? 1),
      16,
    );
    const bow = opts.bow ?? 0;
    const ease = opts.easing ?? wincEase;

    return new Promise((resolve) => {
      let startTs = 0;

      const tick = (now: number) => {
        if (this.destroyed || opts.signal?.aborted) {
          this.currentRaf = 0;
          resolve();
          return;
        }
        if (!startTs) {
          startTs = now;
        }
        const raw = Math.min((now - startTs) / duration, 1);
        const t = ease(raw);
        const arc = bow * Math.sin(Math.PI * t);
        const pos = {
          x: start.x + dx * t - dy * arc,
          y: start.y + dy * t + dx * arc,
        };
        this.place(pos);
        opts.onStep?.(raw, pos);

        if (raw >= 1) {
          this.currentRaf = 0;
          this.lastActiveAt = performance.now();
          resolve();
          return;
        }
        this.currentRaf = requestAnimationFrame(tick);
      };

      this.currentRaf = requestAnimationFrame(tick);
    });
  }

  async moveTo(target: Point, opts: MoveOptions = {}): Promise<void> {
    if (this.destroyed || opts.signal?.aborted) {
      return;
    }
    const dist = Math.hypot(target.x - this.pos.x, target.y - this.pos.y);

    if (opts.overshoot && dist > 60) {
      const ratio = 1.02 + Math.random() * 0.05; // 2%..7% 过冲
      const dx = target.x - this.pos.x;
      const dy = target.y - this.pos.y;
      const jitter = Math.min(dist * 0.04, 18) * (Math.random() - 0.5);
      const nx = -dy / dist;
      const ny = dx / dist;
      const overTarget = {
        x: this.pos.x + dx * ratio + nx * jitter,
        y: this.pos.y + dy * ratio + ny * jitter,
      };
      const bow = (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.05);
      await this.moveSegment(overTarget, {
        ...opts,
        bow: opts.bow ?? bow,
        onStep: undefined,
      });
      if (this.destroyed || opts.signal?.aborted) {
        return;
      }
      const settleDist = Math.hypot(target.x - this.pos.x, target.y - this.pos.y);
      await this.moveSegment(target, {
        duration: Math.max(85, travelDuration(settleDist, opts.targetSize ?? 36, 0.8)),
        bow: bow * 0.3,
        signal: opts.signal,
        onStep: opts.onStep,
      });
      return;
    }

    await this.moveSegment(target, opts);
  }

  destroy(): void {
    this.destroyed = true;
    this.cancelMotion();
    this.el.remove();
  }
}

export type AcquiredHand = {
  hand: CursorHand;
  release: () => void;
};

type HandWaiter = {
  signal?: AbortSignal;
  onAbort?: () => void;
  resolve: (acquired: AcquiredHand | null) => void;
};

export class HandPool {
  readonly container: HTMLDivElement;
  private hands: CursorHand[] = [];
  private waiters: HandWaiter[] = [];
  private nextId = 0;
  private destroyed = false;

  // 鼠标追踪状态（保存视口坐标，实时换算为全页坐标以随滚动同步）
  private mouseClientPos: Point | null = null;
  private swarmActive: {
    start: number;
    hands: CursorHand[];
    orbits: OrbitSpec[];
  } | null = null;
  private swarmRaf = 0;
  private swarmPrevTs = 0;
  private mouseFollowEnabled = false;
  private activeBuilds = 0;
  private idleTimer = 0;

  constructor(root: HTMLElement = document.body) {
    const existing = root.querySelector<HTMLDivElement>(":scope > .rv-hands");
    if (existing) {
      existing.remove();
    }
    const container = document.createElement("div");
    container.className = "rv-hands";
    container.setAttribute("aria-hidden", "true");
    root.appendChild(container);
    this.container = container;

    this.idleTimer = window.setInterval(() => this.tickIdleHands(), 1200);
  }

  get activeBuildCount(): number {
    return this.activeBuilds;
  }

  get handCount(): number {
    return this.hands.length;
  }

  private getMousePagePos(): Point | null {
    if (!this.mouseClientPos) {
      return null;
    }
    return {
      x: this.mouseClientPos.x + (window.scrollX || 0),
      y: this.mouseClientPos.y + (window.scrollY || 0),
    };
  }

  beginBuild(): void {
    this.activeBuilds += 1;
    this.container.classList.remove("is-background");
    this.stopMouseSwarm(false);
  }

  endBuild(): void {
    this.activeBuilds = Math.max(0, this.activeBuilds - 1);
    if (this.activeBuilds === 0 && this.mouseFollowEnabled) {
      this.container.classList.add("is-background");
      if (this.mouseClientPos && !this.swarmActive) {
        this.startMouseSwarm(performance.now());
      }
    }
  }

  enableMouseFollow(): void {
    this.mouseFollowEnabled = true;
    if (this.activeBuilds === 0) {
      this.container.classList.add("is-background");
      if (this.mouseClientPos && !this.swarmActive) {
        this.startMouseSwarm(performance.now());
      }
    }
  }

  onPointerMove(clientX: number, clientY: number): void {
    if (this.destroyed) {
      return;
    }
    const now = performance.now();
    this.mouseClientPos = { x: clientX, y: clientY };

    if (!this.mouseFollowEnabled || this.activeBuilds > 0) {
      return;
    }

    this.container.classList.add("is-background");
    if (!this.swarmActive) {
      this.startMouseSwarm(now);
    }
  }

  onScroll(): void {
    if (this.destroyed) {
      return;
    }
    // 渲染期间指针定位在全页坐标系，随页面滚动自然跟随；背景追踪时每帧读取 scrollX/scrollY 同步鼠标位置
  }

  spawnAt(pos: Point): CursorHand {
    if (this.hands.length >= MAX_HANDS) {
      const reusable =
        this.hands.find((h) => !h.busy) ??
        this.hands.find((h) => h.retiring) ??
        this.hands[0];
      if (reusable) {
        reusable.retiring = false;
        reusable.cancelMotion();
        reusable.place(pos);
        return reusable;
      }
    }
    const hand = new CursorHand(this.nextId++, pos);
    this.hands.push(hand);
    this.container.appendChild(hand.el);
    return hand;
  }

  private wrapAcquired(hand: CursorHand): AcquiredHand {
    hand.busy = true;
    hand.inSwarm = false;
    hand.retiring = false;
    hand.lastActiveAt = performance.now();

    let released = false;
    return {
      hand,
      release: () => {
        if (released) {
          return;
        }
        released = true;
        hand.busy = false;
        hand.setDown(false);
        hand.setAim(false);
        hand.setTool("arrow");
        hand.lastActiveAt = performance.now();

        if (this.destroyed) {
          return;
        }

        while (this.waiters.length > 0) {
          const waiter = this.waiters.shift()!;
          if (waiter.onAbort && waiter.signal) {
            waiter.signal.removeEventListener("abort", waiter.onAbort);
          }
          if (waiter.signal?.aborted) {
            continue;
          }
          waiter.resolve(this.wrapAcquired(hand));
          return;
        }

        if (
          this.activeBuilds === 0 &&
          this.mouseFollowEnabled &&
          this.mouseClientPos &&
          !this.swarmActive
        ) {
          this.container.classList.add("is-background");
          this.startMouseSwarm(performance.now());
        }
      },
    };
  }

  private tryAcquireSync(nearPt: Point, preferNewBiasMs = 120): AcquiredHand | null {
    this.stopMouseSwarm(false);

    const idle = this.hands
      .filter((h) => !h.busy && !h.retiring)
      .sort(
        (a, b) =>
          Math.hypot(a.pos.x - nearPt.x, a.pos.y - nearPt.y) -
          Math.hypot(b.pos.x - nearPt.x, b.pos.y - nearPt.y),
      );

    let chosen: CursorHand | null = null;
    if (
      idle.length > 0 &&
      (this.hands.length >= MAX_HANDS || idle[0].lastActiveAt + preferNewBiasMs < performance.now())
    ) {
      chosen = idle[0];
    } else if (this.hands.length < MAX_HANDS) {
      chosen = this.spawnAt(nearestEdgePoint(nearPt));
    } else if (idle.length > 0) {
      chosen = idle[0];
    } else {
      const retiring = this.hands.find((h) => h.retiring);
      if (retiring) {
        retiring.retiring = false;
        retiring.cancelMotion();
        chosen = retiring;
      }
    }

    return chosen ? this.wrapAcquired(chosen) : null;
  }

  acquire(
    nearPt: Point,
    signal?: AbortSignal,
    preferNewBiasMs = 120,
  ): Promise<AcquiredHand | null> {
    if (this.destroyed || signal?.aborted) {
      return Promise.resolve(null);
    }

    const immediate = this.tryAcquireSync(nearPt, preferNewBiasMs);
    if (immediate) {
      return Promise.resolve(immediate);
    }

    return new Promise<AcquiredHand | null>((resolve) => {
      const waiter: HandWaiter = { signal, resolve };
      if (signal) {
        const onAbort = () => {
          this.waiters = this.waiters.filter((w) => w !== waiter);
          resolve(null);
        };
        waiter.onAbort = onAbort;
        signal.addEventListener("abort", onAbort, { once: true });
      }
      this.waiters.push(waiter);
    });
  }

  retire(hand: CursorHand): void {
    if (this.destroyed || hand.busy || hand.retiring) {
      return;
    }
    hand.busy = true;
    hand.retiring = true;
    hand.inSwarm = false;
    hand.setDown(false);
    hand.setTool("arrow");
    hand.setAim(true);
    const edge = nearestEdgePoint(hand.pos, 44);
    void hand.moveSegment(edge, { speed: 0.9 }).then(() => {
      window.setTimeout(() => {
        if (this.destroyed || !hand.retiring) {
          return;
        }
        hand.retiring = false;
        this.hands = this.hands.filter((h) => h !== hand);
        hand.destroy();
      }, 50);
    });
  }

  /**
   * 7 指针背景层鼠标持续环绕追踪：
   * 渲染结束后降到页面背景图层（.is-background），7 个彩色 arrow 光标围绕鼠标持续做椭圆轨道运动，
   * 仅当新区块进入视口需要建造时暂停并回到前景，建造完毕后立即恢复背景追踪。
   */
  startMouseSwarm(_now = performance.now()): void {
    const mousePagePos = this.getMousePagePos();
    if (this.destroyed || !mousePagePos || this.activeBuilds > 0) {
      return;
    }
    this.stopMouseSwarm(false);
    this.container.classList.add("is-background");

    const targetCount = MAX_HANDS;
    const availableHands = this.hands.filter((h) => !h.busy || h.retiring);
    const chosen: CursorHand[] = availableHands.slice(0, targetCount);

    for (const hand of chosen) {
      hand.retiring = false;
      hand.cancelMotion();
    }

    for (const extra of availableHands.slice(targetCount)) {
      this.retire(extra);
    }

    while (chosen.length < targetCount && this.hands.length < MAX_HANDS) {
      const angle = (chosen.length / targetCount) * Math.PI * 2;
      const offsetPt = {
        x: mousePagePos.x + Math.cos(angle) * 140,
        y: mousePagePos.y + Math.sin(angle) * 140,
      };
      const spawned = this.spawnAt(nearestEdgePoint(offsetPt));
      chosen.push(spawned);
    }

    if (chosen.length === 0) {
      return;
    }

    const orbits: OrbitSpec[] = chosen.map((hand, idx) => {
      hand.cancelMotion();
      hand.busy = true;
      hand.inSwarm = true;
      hand.retiring = false;
      hand.setTool("arrow");
      hand.setDown(false);
      hand.setAim(true);
      return {
        r: SWARM_CONFIG.radiusMin + Math.random() * SWARM_CONFIG.radiusRange,
        speed:
          (SWARM_CONFIG.speedMin + Math.random() * SWARM_CONFIG.speedRange) *
          (idx % 4 === 3 ? -1 : 1),
        phase: (idx / chosen.length) * Math.PI * 2,
        lag: SWARM_CONFIG.lagMin + Math.random() * SWARM_CONFIG.lagRange,
      };
    });

    this.swarmActive = {
      start: 0,
      hands: chosen,
      orbits,
    };
    this.swarmPrevTs = 0;

    const frame = (ts: number) => {
      const currentMousePage = this.getMousePagePos();
      if (this.destroyed || !this.swarmActive || !currentMousePage) {
        this.swarmRaf = 0;
        return;
      }
      const swarm = this.swarmActive;
      if (!swarm.start) {
        swarm.start = ts;
      }
      const dt = Math.max(0, Math.min(ts - (this.swarmPrevTs || ts), 50));
      this.swarmPrevTs = ts;

      for (let i = 0; i < swarm.hands.length; i += 1) {
        const hand = swarm.hands[i];
        const orbit = swarm.orbits[i];
        const angle = orbit.phase + orbit.speed * (ts - swarm.start);
        const target = {
          x: currentMousePage.x + Math.cos(angle) * orbit.r,
          y: currentMousePage.y + Math.sin(angle) * orbit.r * SWARM_CONFIG.yRatio,
        };
        const alpha = 1 - Math.exp(-dt / orbit.lag);
        hand.place({
          x: hand.pos.x + (target.x - hand.pos.x) * alpha,
          y: hand.pos.y + (target.y - hand.pos.y) * alpha,
        });
      }

      this.swarmRaf = requestAnimationFrame(frame);
    };

    this.swarmRaf = requestAnimationFrame(frame);
  }

  stopMouseSwarm(retireHands: boolean): void {
    if (this.swarmRaf) {
      cancelAnimationFrame(this.swarmRaf);
      this.swarmRaf = 0;
    }
    if (!this.swarmActive) {
      return;
    }
    const { hands } = this.swarmActive;
    this.swarmActive = null;

    for (const hand of hands) {
      hand.busy = false;
      hand.inSwarm = false;
      hand.lastActiveAt = performance.now();
      if (retireHands) {
        this.retire(hand);
      }
    }
  }

  private tickIdleHands(): void {
    if (this.destroyed) {
      return;
    }
    if (
      this.activeBuilds === 0 &&
      this.mouseFollowEnabled &&
      this.mouseClientPos &&
      !this.swarmActive
    ) {
      this.startMouseSwarm(performance.now());
      return;
    }

    if (this.mouseFollowEnabled && this.mouseClientPos) {
      return;
    }

    const now = performance.now();
    const sx = window.scrollX || 0;
    const sy = window.scrollY || 0;
    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const hand of [...this.hands]) {
      if (hand.busy || hand.inSwarm || hand.retiring) {
        continue;
      }
      const outOfBounds =
        hand.pos.x < sx - 12 ||
        hand.pos.x > sx + w + 12 ||
        hand.pos.y < sy - 12 ||
        hand.pos.y > sy + h + 12;

      if (outOfBounds || now - hand.lastActiveAt > SWARM_CONFIG.idleRetireMs) {
        this.retire(hand);
        continue;
      }

      // 20% 概率轻微悬停漂移 18-60px
      if (Math.random() < 0.2) {
        const dist = 18 + Math.random() * 42;
        const angle = Math.random() * Math.PI * 2;
        const target = {
          x: Math.max(sx + 24, Math.min(sx + w - 24, hand.pos.x + Math.cos(angle) * dist)),
          y: Math.max(sy + 24, Math.min(sy + h - 24, hand.pos.y + Math.sin(angle) * dist)),
        };
        hand.busy = true;
        hand.setTool("arrow");
        hand.setAim(true);
        void hand.moveSegment(target, { bow: 0.12, speed: 1.4 }).then(() => {
          hand.busy = false;
        });
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    window.clearInterval(this.idleTimer);
    if (this.swarmRaf) {
      cancelAnimationFrame(this.swarmRaf);
      this.swarmRaf = 0;
    }
    this.swarmActive = null;
    while (this.waiters.length > 0) {
      const waiter = this.waiters.shift()!;
      if (waiter.onAbort && waiter.signal) {
        waiter.signal.removeEventListener("abort", waiter.onAbort);
      }
      waiter.resolve(null);
    }
    for (const hand of this.hands) {
      hand.destroy();
    }
    this.hands = [];
    this.container.remove();
  }
}
