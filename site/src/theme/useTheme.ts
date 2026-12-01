import { useCallback, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "vr_theme";

const CYCLE: Record<ThemeMode, ThemeMode> = {
  system: "light",
  light: "dark",
  dark: "system",
};

export function nextThemeMode(current: ThemeMode): ThemeMode {
  return CYCLE[current];
}

export function readStoredTheme(storage?: Pick<Storage, "getItem"> | null): ThemeMode {
  try {
    const store = storage === undefined ? (typeof window !== "undefined" ? window.localStorage : null) : storage;
    const raw = store?.getItem(THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") {
      return raw;
    }
  } catch {
    // ignore
  }
  return "system";
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  if (mode === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", mode);
  }
}

export function useTheme() {
  // 首帧与 SSR 对齐为 system（index.html 内联脚本已提前写入 data-theme 防止闪烁）
  const [mode, setModeState] = useState<ThemeMode>("system");

  useEffect(() => {
    const stored = readStoredTheme();
    setModeState(stored);
    applyThemeMode(stored);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    applyThemeMode(next);
    try {
      if (next === "system") {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      }
    } catch {
      // ignore
    }
  }, []);

  const cycleTheme = useCallback(() => {
    setMode(nextThemeMode(mode));
  }, [mode, setMode]);

  return { mode, setMode, cycleTheme };
}
