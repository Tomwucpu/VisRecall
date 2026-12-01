type SealProps = {
  char?: string;
  size?: number;
  variant?: "filled" | "outline";
  className?: string;
  decorative?: boolean;
};

/** 朱砂印章组件（轻微 -4° 倾斜，用于 Logo、特性卡与页脚） */
export function Seal({
  char = "忆",
  size = 28,
  variant = "filled",
  className = "",
  decorative = true,
}: SealProps) {
  const isLatin = /^[A-Za-z0-9]+$/.test(char);
  return (
    <span
      className={`vr-seal vr-seal-${variant}${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size }}
      aria-hidden={decorative ? "true" : undefined}
    >
      <svg viewBox="0 0 64 64" width={size} height={size} focusable="false">
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="8"
          fill={variant === "filled" ? "var(--seal)" : "transparent"}
          stroke="var(--seal)"
          strokeWidth={variant === "filled" ? 0 : 3.2}
        />
        <rect
          x="9"
          y="9"
          width="46"
          height="46"
          rx="4"
          fill="none"
          stroke={variant === "filled" ? "#fbfbf8" : "var(--seal)"}
          strokeOpacity={variant === "filled" ? 0.65 : 0.45}
          strokeWidth="1.8"
          strokeDasharray="30 3 38 2 36 3"
        />
        <text
          x="32"
          y={isLatin ? "41" : "43.5"}
          textAnchor="middle"
          fill={variant === "filled" ? "#fbfbf8" : "var(--seal)"}
          fontFamily="var(--display)"
          fontSize={isLatin ? (char.length > 2 ? "22" : "26") : "33"}
          fontWeight="600"
        >
          {char}
        </text>
      </svg>
    </span>
  );
}
