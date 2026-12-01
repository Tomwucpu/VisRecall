import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InkIntro } from "./InkIntro";
import { INTRO_DURATION_MS, INTRO_STORAGE_KEY, shouldPlayIntro } from "./introState";

function mockMatchMedia(reduced: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reduced : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

describe("InkIntro & introState", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    mockMatchMedia(false);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("skips intro when prefers-reduced-motion is enabled", () => {
    mockMatchMedia(true);
    expect(shouldPlayIntro()).toBe(false);
  });

  it("skips intro when already played in this session", () => {
    expect(shouldPlayIntro()).toBe(true);
    window.sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
    expect(shouldPlayIntro()).toBe(false);
  });

  it("focuses skip button on play and completes immediately when clicked", () => {
    const onComplete = vi.fn();
    render(
      <InkIntro
        phase="playing"
        onComplete={onComplete}
        skipLabel="跳过"
        skipAria="跳过开场水墨动画"
      />,
    );

    const skipBtn = screen.getByRole("button", { name: "跳过开场水墨动画" });
    expect(skipBtn).toHaveFocus();

    fireEvent.click(skipBtn);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(INTRO_STORAGE_KEY)).toBe("1");
  });

  it("completes automatically within 2.5s", () => {
    const onComplete = vi.fn();
    render(
      <InkIntro
        phase="playing"
        onComplete={onComplete}
        skipLabel="Skip"
        skipAria="Skip opening ink animation"
      />,
    );

    act(() => {
      vi.advanceTimersByTime(INTRO_DURATION_MS);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(INTRO_STORAGE_KEY)).toBe("1");
  });

  it("interrupts intro when user scrolls past threshold", () => {
    const onComplete = vi.fn();
    render(
      <InkIntro
        phase="playing"
        onComplete={onComplete}
        skipLabel="Skip"
        skipAria="Skip opening ink animation"
      />,
    );

    Object.defineProperty(window, "scrollY", { value: 40, configurable: true });
    fireEvent.scroll(window);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
