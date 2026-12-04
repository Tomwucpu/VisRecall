import { useEffect, useRef } from "react";
import { api } from "../../lib/api";

type Props = {
  hovered: boolean;
  compact?: boolean;
  disabled?: boolean;
  title: string;
  hoverTitle: string;
  subtitle?: string;
  onPick: () => void;
  onClear?: () => void;
};

/** 原生拖放目标区域：负责向后端同步坐标，支持空态大区与紧凑追加条两种形态。 */
export function ImportDropZone({
  hovered,
  compact = false,
  disabled = false,
  title,
  hoverTitle,
  subtitle,
  onPick,
  onClear,
}: Props) {
  const zoneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const zone = zoneRef.current;
    if (zone === null) return;

    const updateTarget = () => {
      const rect = zone.getBoundingClientRect();
      void api.setImportDropTarget({
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
      }).catch(() => undefined);
    };

    updateTarget();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateTarget);
    observer?.observe(zone);
    window.addEventListener("resize", updateTarget);
    window.addEventListener("scroll", updateTarget, true);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateTarget);
      window.removeEventListener("scroll", updateTarget, true);
      void api.setImportDropTarget(null).catch(() => undefined);
    };
  }, [compact]);

  if (compact) {
    return (
      <div ref={zoneRef} className={`import-drop-zone is-compact${hovered ? " is-hovered" : ""}`}>
        <span className="import-drop-compact-copy">{hovered ? hoverTitle : title}</span>
        <div className="import-drop-compact-actions">
          <button type="button" className="mini-btn" disabled={disabled} onClick={onPick}>
            继续添加
          </button>
          {onClear !== undefined && (
            <button type="button" className="mini-btn" disabled={disabled} onClick={onClear}>
              清空
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={zoneRef} className={`import-drop-zone${hovered ? " is-hovered" : ""}`}>
      <button
        type="button"
        className="import-drop-trigger"
        disabled={disabled}
        onClick={onPick}
      >
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          aria-hidden="true"
        >
          <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v4.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V14" />
        </svg>
        <strong>{hovered ? hoverTitle : title}</strong>
        {subtitle !== undefined && <span>{subtitle}</span>}
      </button>
    </div>
  );
}
