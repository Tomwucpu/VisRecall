/** 全局水墨 SVG 滤镜定义（feTurbulence + feDisplacementMap），整页挂载一次 */
export function InkFilterDefs() {
  return (
    <svg className="vr-svg-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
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
