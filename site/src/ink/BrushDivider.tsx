import { useReveal } from "../hooks/useReveal";

type BrushDividerProps = {
  className?: string;
};

/** 飞白分隔线：干笔边缘 SVG 笔触，随滚动入场沿路径描绘 */
export function BrushDivider({ className = "" }: BrushDividerProps) {
  const { ref, visible } = useReveal<HTMLDivElement>();

  return (
    <div
      ref={ref}
      className={`vr-brush-divider${visible ? " is-drawn" : ""}${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 1200 26" preserveAspectRatio="none" focusable="false">
        {/* 主干笔触 */}
        <path
          className="vr-brush-main"
          d="M 12 14 C 180 9, 340 18, 560 12 C 770 7, 980 17, 1188 12"
          fill="none"
          stroke="var(--ink)"
          strokeOpacity="0.22"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* 飞白副丝 */}
        <path
          className="vr-brush-wisp"
          d="M 88 17 C 290 13, 490 21, 740 15 C 910 11, 1050 18, 1140 15"
          fill="none"
          stroke="var(--ink)"
          strokeOpacity="0.1"
          strokeWidth="1"
          strokeLinecap="round"
          strokeDasharray="18 7 42 5 26 9"
        />
      </svg>
    </div>
  );
}
