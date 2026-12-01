import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "../i18n";
import { isReducedMotion } from "../ink/introState";

const SCRIPT_QUERIES: Record<Lang, string> = {
  zh: "上周那个橙色图表",
  en: "the orange chart from last week",
};

const TARGET_ITEM_ID = "item-chart-orange";

export type ScriptState = {
  query: string;
  selectedId: string | null;
  paused: boolean;
  pause: () => void;
};

/**
 * 首屏界面模型的自动演示脚本：
 * 逐字键入示例查询 → 展示网格 FLIP 重排 → 自动打开命中卡片详情 → 静止。
 * 鼠标悬停或点击交互时立即暂停并交还控制；reduced-motion 下直接展示终态。
 */
export function useHeroScript(lang: Lang, enabled: boolean): ScriptState {
  const targetQuery = SCRIPT_QUERIES[lang];
  const [query, setQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [paused, setPaused] = useState<boolean>(false);
  const pausedRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);

  useEffect(() => {
    if (isReducedMotion()) {
      setQuery(targetQuery);
      setSelectedId(TARGET_ITEM_ID);
      setPaused(true);
      pausedRef.current = true;
      completedRef.current = true;
    }
  }, [targetQuery]);

  const pause = useCallback(() => {
    if (!pausedRef.current) {
      pausedRef.current = true;
      setPaused(true);
    }
  }, []);

  // 语言切换时，若脚本已播完且未被用户手动改写，则同步切换示例查询文案
  useEffect(() => {
    if (completedRef.current && !pausedRef.current) {
      setQuery(targetQuery);
    }
  }, [targetQuery]);

  useEffect(() => {
    if (!enabled || pausedRef.current || completedRef.current) {
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const startDelay = 350;
    const charInterval = 68;
    const chars = Array.from(targetQuery);

    chars.forEach((_, idx) => {
      const id = window.setTimeout(() => {
        if (cancelled || pausedRef.current) return;
        setQuery(chars.slice(0, idx + 1).join(""));
      }, startDelay + idx * charInterval);
      timers.push(id);
    });

    const afterTyping = startDelay + chars.length * charInterval + 680;
    timers.push(
      window.setTimeout(() => {
        if (cancelled || pausedRef.current) return;
        setSelectedId(TARGET_ITEM_ID);
        completedRef.current = true;
      }, afterTyping),
    );

    return () => {
      cancelled = true;
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [enabled, targetQuery]);

  return { query, selectedId, paused, pause };
}
