import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HatchBackground } from "./HatchBackground";

describe("HatchBackground", () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  let observeMock: ReturnType<typeof vi.fn>;
  let disconnectMock: ReturnType<typeof vi.fn>;
  let resizeCallback: ResizeObserverCallback | null = null;

  beforeEach(() => {
    observeMock = vi.fn();
    disconnectMock = vi.fn();
    resizeCallback = null;

    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallback = cb;
      }
      observe = observeMock;
      unobserve = vi.fn();
      disconnect = disconnectMock;
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    cleanup();
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  it("renders aria-hidden hatch layer and computes --hbands from section seams", () => {
    const { container } = render(
      <div className="page-shell">
        <HatchBackground />
        <main>
          <section data-section="" id="s1" />
          <section data-section="" id="s2" />
          <section data-section="" id="s3" />
        </main>
        <footer className="site-footer" data-section="" />
      </div>,
    );

    const hatch = container.querySelector(".hatch") as HTMLDivElement;
    expect(hatch).toBeInTheDocument();
    expect(hatch).toHaveAttribute("aria-hidden", "true");

    // 模拟 --inset = 36px 与各区块边界坐标
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this.id === "s2") {
        return { top: 400, width: 1000, left: 0, right: 1000, bottom: 800, height: 400 } as DOMRect;
      }
      if (this.id === "s3") {
        return { top: 900, width: 1000, left: 0, right: 1000, bottom: 1300, height: 400 } as DOMRect;
      }
      if (this.classList.contains("site-footer")) {
        return { top: 1400, width: 1000, left: 0, right: 1000, bottom: 1500, height: 100 } as DOMRect;
      }
      if (this.classList.contains("hatch")) {
        return { top: 0, width: 1200, left: 0, right: 1200, bottom: 1500, height: 1500 } as DOMRect;
      }
      // probe 元素（width: var(--inset)）
      return { top: 0, width: 36, left: 0, right: 36, bottom: 0, height: 0 } as DOMRect;
    });

    expect(observeMock).toHaveBeenCalledWith(document.body);
    resizeCallback?.([], {} as ResizeObserver);

    const hbands = hatch.style.getPropertyValue("--hbands");
    expect(hbands).toContain("linear-gradient(to bottom,");
    expect(hbands).toContain("transparent 382.00px, #000 382.00px, #000 418.00px, transparent 418.00px");
    expect(hbands).toContain("transparent 882.00px, #000 882.00px, #000 918.00px, transparent 918.00px");
    expect(hbands).toContain("transparent 1382.00px, #000 1382.00px, #000 1418.00px, transparent 1418.00px");
  });

  it("disconnects ResizeObserver on unmount", () => {
    const { unmount } = render(<HatchBackground />);
    unmount();
    expect(disconnectMock).toHaveBeenCalledTimes(1);
  });
});
