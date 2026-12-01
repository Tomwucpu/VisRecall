import { createContext, useContext } from "react";
import { zh, type SiteMessages } from "./zh";
import { en } from "./en";

export type Lang = "zh" | "en";

export const LANG_STORAGE_KEY = "vr_lang";

export const MESSAGES: Record<Lang, SiteMessages> = { zh, en };

/** 收集所有使用衬线展示字体（Display / H2 / 竖排题字 / 印章）的字符，供子集化脚本与单测复用 */
export function collectDisplayText(lang: Lang): string {
  const m = MESSAGES[lang];
  const parts = [
    m.hero.title,
    m.hero.vertical,
    m.flow.title,
    ...m.flow.steps.map((s) => s.num),
    m.demo.title,
    m.features.title,
    ...m.features.items.map((i) => i.seal),
    m.privacy.title,
    m.privacy.vertical,
    m.tech.title,
    m.download.title,
    m.faq.title,
    "忆",
  ];
  return parts.join("");
}

function parseLangParam(search: string): Lang | null {
  try {
    const params = new URLSearchParams(search);
    const val = params.get("lang")?.toLowerCase();
    if (val === "zh" || val === "zh-cn" || val === "en") {
      return val.startsWith("zh") ? "zh" : "en";
    }
  } catch {
    // 忽略格式异常的查询串
  }
  return null;
}

/** 语言判定优先级：?lang 参数 > localStorage > navigator.languages > zh */
export function detectInitialLang(
  search?: string,
  storage?: Pick<Storage, "getItem"> | null,
  languages?: readonly string[],
): Lang {
  const querySearch = search ?? (typeof window !== "undefined" ? window.location.search : "");
  const fromQuery = parseLangParam(querySearch);
  if (fromQuery) {
    return fromQuery;
  }

  try {
    const store =
      storage === undefined ? (typeof window !== "undefined" ? window.localStorage : null) : storage;
    const saved = store?.getItem(LANG_STORAGE_KEY);
    if (saved === "zh" || saved === "en") {
      return saved;
    }
  } catch {
    // 隐私模式禁用 storage 时静默回退
  }

  const langs =
    languages ??
    (typeof navigator !== "undefined"
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);

  if (langs.length === 0) {
    return "zh";
  }
  for (const tag of langs) {
    const lower = tag.toLowerCase();
    if (lower.startsWith("zh")) {
      return "zh";
    }
    if (lower.startsWith("en")) {
      return "en";
    }
  }
  return "en";
}

export function applyLangToDocument(lang: Lang): void {
  if (typeof document === "undefined") {
    return;
  }
  const msg = MESSAGES[lang];
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = msg.meta.title;
  const metaDesc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (metaDesc) {
    metaDesc.content = msg.meta.description;
  }
}

export type LangContextValue = {
  lang: Lang;
  t: SiteMessages;
  setLang: (next: Lang) => void;
};

export const LangContext = createContext<LangContextValue>({
  lang: "zh",
  t: zh,
  setLang: () => {},
});

export function useLang(): LangContextValue {
  return useContext(LangContext);
}
