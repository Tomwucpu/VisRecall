type AppIconProps = {
  size?: number;
  className?: string;
};

/** 项目应用图标（直接引用打包自 src-tauri/icons 的应用图标） */
export function AppIcon({ size = 26, className = "" }: AppIconProps) {
  return (
    <img
      src={`${import.meta.env.BASE_URL}app-icon.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      className={`vr-app-icon${className ? ` ${className}` : ""}`}
      decoding="async"
    />
  );
}
