import { useCallback, useEffect, useRef } from "react";
import {
  INTRO_DURATION_MS,
  markIntroPlayed,
  type IntroPhase,
} from "./introState";

type InkIntroProps = {
  phase: IntroPhase;
  onComplete: () => void;
  skipLabel: string;
  skipAria: string;
};

/**
 * 首屏唯一标志性动画（2.4s）：
 * 0–0.3s 墨滴落下 → 0.3–1.2s 墨晕经 SVG 滤镜不规则扩散 → 1.0–1.6s 中心褪色显露界面 →
 * 1.8–2.4s 静止为 6% 淡墨背景。支持点击跳过、滚动打断、同会话仅播一次与 reduced-motion。
 */
export function InkIntro({ phase, onComplete, skipLabel, skipAria }: InkIntroProps) {
  const dropRef = useRef<HTMLDivElement | null>(null);
  const spreadRef = useRef<SVGSVGElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);
  const finishedRef = useRef(phase === "done");
  const animationsRef = useRef<Animation[]>([]);

  const finish = useCallback(() => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;
    for (const anim of animationsRef.current) {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    }
    animationsRef.current = [];
    markIntroPlayed();
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (phase !== "playing") {
      finishedRef.current = true;
      return;
    }
    finishedRef.current = false;

    // 跳过动画按钮获得首个焦点（§8 无障碍要求）
    skipBtnRef.current?.focus({ preventScroll: true });

    const anims: Animation[] = [];
    const dropEl = dropRef.current;
    const spreadEl = spreadRef.current;

    if (dropEl && typeof dropEl.animate === "function") {
      anims.push(
        dropEl.animate(
          [
            { transform: "translate(-50%, -180px) scale(0.9)", opacity: 0 },
            { transform: "translate(-50%, 0px) scale(1)", opacity: 0.92, offset: 0.85 },
            { transform: "translate(-50%, 0px) scale(1.8)", opacity: 0 },
          ],
          { duration: 360, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" },
        ),
      );
    }

    if (spreadEl && typeof spreadEl.animate === "function") {
      anims.push(
        spreadEl.animate(
          [
            { transform: "scale(0.04)", opacity: 0 },
            { transform: "scale(0.35)", opacity: 0.65, offset: 0.22 },
            { transform: "scale(1.02)", opacity: 0.28, offset: 0.52 },
            { transform: "scale(1.12)", opacity: 0.08, offset: 0.8 },
            { transform: "scale(1.15)", opacity: 0 },
          ],
          {
            delay: 280,
            duration: 1850,
            easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
            fill: "forwards",
          },
        ),
      );
    }

    animationsRef.current = anims;

    const timer = window.setTimeout(finish, INTRO_DURATION_MS);
    const onScroll = () => {
      if (window.scrollY > 12) {
        finish();
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      for (const anim of anims) {
        try {
          anim.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [phase, finish]);

  return (
    <div className={`vr-ink-intro is-${phase}`} data-intro-phase={phase}>
      {/* 终态与动画期常驻的淡墨残留背景 */}
      <div className="vr-ink-ambient" aria-hidden="true">
        <svg viewBox="0 0 1200 720" preserveAspectRatio="xMidYMid slice" focusable="false">
          <g filter="url(#vr-ink-wash)">
            <ellipse cx="620" cy="310" rx="410" ry="230" fill="var(--ink)" fillOpacity="0.06" />
            <ellipse cx="420" cy="390" rx="260" ry="155" fill="var(--ink)" fillOpacity="0.038" />
          </g>
        </svg>
      </div>

      {phase === "playing" && (
        <>
          <div className="vr-ink-stage" aria-hidden="true">
            <div ref={dropRef} className="vr-ink-drop" />
            <svg
              ref={spreadRef}
              className="vr-ink-spread"
              viewBox="0 0 900 900"
              focusable="false"
            >
              <g filter="url(#vr-ink-spread)">
                <circle cx="450" cy="450" r="340" fill="var(--ink)" />
              </g>
            </svg>
          </div>

          <button
            ref={skipBtnRef}
            type="button"
            className="vr-intro-skip"
            onClick={finish}
            aria-label={skipAria}
          >
            {skipLabel}
          </button>
        </>
      )}
    </div>
  );
}
