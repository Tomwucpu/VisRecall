import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  applyLangToDocument,
  detectInitialLang,
  LANG_STORAGE_KEY,
  LangContext,
  MESSAGES,
  type Lang,
} from "./index";

export function LangProvider({
  initialLang,
  children,
}: {
  initialLang?: Lang;
  children: ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(() => initialLang ?? detectInitialLang());

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    applyLangToDocument(lang);
  }, [lang]);

  return (
    <LangContext.Provider value={{ lang, t: MESSAGES[lang], setLang }}>
      {children}
    </LangContext.Provider>
  );
}
