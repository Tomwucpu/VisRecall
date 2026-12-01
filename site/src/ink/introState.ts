export const INTRO_STORAGE_KEY = "vr_intro_played";
export const INTRO_DURATION_MS = 2400;

export type IntroPhase = "playing" | "done";

export function isReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function hasPlayedIntro(storage?: Pick<Storage, "getItem"> | null): boolean {
  try {
    const store =
      storage === undefined
        ? typeof window !== "undefined"
          ? window.sessionStorage
          : null
        : storage;
    return store?.getItem(INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markIntroPlayed(storage?: Pick<Storage, "setItem"> | null): void {
  try {
    const store =
      storage === undefined
        ? typeof window !== "undefined"
          ? window.sessionStorage
          : null
        : storage;
    store?.setItem(INTRO_STORAGE_KEY, "1");
  } catch {
    // 隐私模式禁用 sessionStorage 时静默忽略
  }
}

export function shouldPlayIntro(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (isReducedMotion()) {
    return false;
  }
  return !hasPlayedIntro();
}
