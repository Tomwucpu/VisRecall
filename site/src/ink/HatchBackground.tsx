import { useEffect, useRef } from "react";

const SEAM_SELECTOR = "main > [data-section] + [data-section], .site-footer";

/**
 * 复刻 winc.si 的建筑图纸风 135° 斜线网格背景层：
 * - ::before 绘制左右留白导轨（--margin 至 --edge），上下各 10rem 渐隐
 * - ::after 依据各区块顶部接缝位置动态生成 --hbands 水平斜线带
 */
export function HatchBackground() {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof document === "undefined") {
      return;
    }

    const updateBands = () => {
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:absolute;visibility:hidden;pointer-events:none;width:var(--inset)";
      el.appendChild(probe);
      const insetPx = probe.getBoundingClientRect().width;
      probe.remove();

      if (insetPx <= 0) {
        return;
      }

      const containerTop = el.getBoundingClientRect().top + window.scrollY;
      const seams = Array.from(document.querySelectorAll<HTMLElement>(SEAM_SELECTOR));

      if (seams.length === 0) {
        el.style.removeProperty("--hbands");
        return;
      }

      const stops = seams.flatMap((section) => {
        const y = section.getBoundingClientRect().top + window.scrollY - containerTop;
        const start = (y - insetPx / 2).toFixed(2);
        const end = (y + insetPx / 2).toFixed(2);
        return [
          `transparent ${start}px`,
          `#000 ${start}px`,
          `#000 ${end}px`,
          `transparent ${end}px`,
        ];
      });

      el.style.setProperty("--hbands", `linear-gradient(to bottom, ${stops.join(", ")})`);
    };

    updateBands();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateBands);
      observer.observe(document.body);
    }

    window.addEventListener("resize", updateBands, { passive: true });
    document.fonts?.ready.then(updateBands).catch(() => {});

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateBands);
    };
  }, []);

  return <div ref={ref} className="hatch" aria-hidden="true" />;
}
