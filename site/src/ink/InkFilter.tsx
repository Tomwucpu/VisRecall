/** 全局水墨 SVG 滤镜定义（feTurbulence + feDisplacementMap），整页挂载一次 */
export function InkFilterDefs() {
  return (
    <svg className="vr-svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <filter id="vr-ink-wash" x="-25%" y="-25%" width="150%" height="150%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.014"
            numOctaves="3"
            seed="7"
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="34"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter id="vr-ink-spread" x="-30%" y="-30%" width="160%" height="160%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.018"
            numOctaves="3"
            seed="13"
            result="noise"
          />
          <feDisplacementMap
            id="vr-ink-spread-map"
            in="SourceGraphic"
            in2="noise"
            scale="36"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

type InkWashProps = {
  className?: string;
};

/** 静态淡墨晕背景层（用于首屏残留墨晕与隐私区背景） */
export function InkWash({ className = "" }: InkWashProps) {
  return (
    <div className={`vr-ink-wash${className ? ` ${className}` : ""}`} aria-hidden="true">
      <svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" focusable="false">
        <g filter="url(#vr-ink-wash)">
          <ellipse cx="420" cy="250" rx="280" ry="175" fill="var(--ink)" fillOpacity="0.055" />
          <ellipse cx="520" cy="290" rx="190" ry="120" fill="var(--ink)" fillOpacity="0.04" />
          <circle cx="290" cy="210" r="115" fill="var(--ink)" fillOpacity="0.035" />
        </g>
      </svg>
    </div>
  );
}
