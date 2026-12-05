import { useId } from "react";
import type { SettingsDto } from "../../lib/api";
import { useTheme, type ThemeMode } from "../../lib/theme";

type StartupMode = SettingsDto["startupMode"];

type Props = {
  mode: StartupMode | undefined;
  reading: boolean;
  saving: boolean;
  onChange: (mode: StartupMode) => void;
  onRetry: () => void;
};

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeMode; label: string }> = [
  { value: "system", label: "跟随系统" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
];

const STARTUP_OPTIONS = [
  {
    value: "silent",
    label: "静默启动",
    description: "打开后自动收起到系统托盘，点击托盘图标可随时打开主窗口。",
  },
  {
    value: "show_window",
    label: "启动时显示主窗口",
    description: "打开后直接展示主窗口，同时在后台保持截图与索引服务运行。",
  },
] as const satisfies ReadonlyArray<{ value: StartupMode; label: string; description: string }>;

/** 通用设置：外观主题与启动方式（只展示服务端已确认的偏好；读取失败不伪装默认值）。 */
export function StartupSettingsPane({ mode, reading, saving, onChange, onRetry }: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  const { mode: themeMode, setMode: setThemeMode } = useTheme();

  return (
    <div className="pane">
      <section className="settings-section" aria-label="外观主题">
        <h3 className="settings-section-title">外观</h3>
        <div className="settings-card">
          <div className="row">
            <div className="row-main">
              <div className="row-t">界面主题</div>
              <div className="row-d">选择浅色、深色，或随 Windows 系统自动切换。</div>
            </div>
            <div className="row-r">
              <div className="seg" role="group" aria-label="界面主题">
                {THEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={themeMode === opt.value ? "on" : undefined}
                    aria-pressed={themeMode === opt.value}
                    onClick={() => setThemeMode(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <fieldset className="startup-mode settings-section" disabled={saving} aria-describedby={hintId}>
        <legend className="settings-section-title">启动方式</legend>
        {mode === undefined ? (
          reading ? (
            <div className="settings-card">
              <div className="row">
                <p className="row-d" role="status">正在读取启动方式…</p>
              </div>
            </div>
          ) : (
            <div className="settings-card">
              <div className="row">
                <span className="row-d" role="alert">无法读取启动方式。</span>
                <button type="button" className="mini-btn" onClick={onRetry}>
                  重试
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="settings-card">
            {STARTUP_OPTIONS.map(({ value, label, description }) => {
              const labelId = `${id}-${value}-label`;
              const descriptionId = `${id}-${value}-description`;
              const checked = mode === value;
              return (
                <label
                  key={value}
                  className={`row startup-mode-option${checked ? " is-selected" : ""}`}
                >
                  <input
                    type="radio"
                    name={id}
                    value={value}
                    checked={checked}
                    aria-labelledby={labelId}
                    aria-describedby={descriptionId}
                    onChange={() => onChange(value)}
                  />
                  <span className="startup-mode-copy">
                    <span id={labelId} className="row-t">{label}</span>
                    <span id={descriptionId} className="row-d">{description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      <div id={hintId} className="settings-callout">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" strokeLinecap="round" />
        </svg>
        <span>
          修改后将在下次启动生效。点击主窗口右上角「×」只会隐藏到托盘；如需完全退出，请右键点击系统托盘图标。
        </span>
      </div>

      {saving && (
        <p className="settings-status-line" role="status">
          正在保存启动方式…
        </p>
      )}
    </div>
  );
}
