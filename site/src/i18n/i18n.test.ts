import { describe, expect, it } from "vitest";
import { collectDisplayText, detectInitialLang, LANG_STORAGE_KEY } from "./index";
import { zh } from "./zh";
import { en } from "./en";

function collectShape(obj: unknown, prefix = ""): string[] {
  if (typeof obj === "string") {
    return [prefix];
  }
  if (Array.isArray(obj)) {
    return obj.flatMap((item, idx) => collectShape(item, `${prefix}[${idx}]`));
  }
  if (obj && typeof obj === "object") {
    return Object.keys(obj as Record<string, unknown>)
      .sort()
      .flatMap((key) =>
        collectShape((obj as Record<string, unknown>)[key], prefix ? `${prefix}.${key}` : key),
      );
  }
  return [];
}

describe("i18n messages", () => {
  it("keeps zh and en keys and array lengths strictly aligned", () => {
    expect(collectShape(en)).toEqual(collectShape(zh));
  });

  it("collects non-empty display text for font subsetting", () => {
    expect(collectDisplayText("zh")).toContain("过目之物");
    expect(collectDisplayText("en")).toContain("Seen once");
  });
});

describe("detectInitialLang", () => {
  const makeStorage = (val: string | null) => ({
    getItem: (k: string) => (k === LANG_STORAGE_KEY ? val : null),
  });

  it("prefers ?lang query parameter over storage and navigator", () => {
    expect(detectInitialLang("?lang=en", makeStorage("zh"), ["zh-CN"])).toBe("en");
    expect(detectInitialLang("?lang=zh-CN", makeStorage("en"), ["en-US"])).toBe("zh");
  });

  it("falls back to localStorage when query param is absent", () => {
    expect(detectInitialLang("", makeStorage("en"), ["zh-CN"])).toBe("en");
    expect(detectInitialLang("", makeStorage("zh"), ["en-US"])).toBe("zh");
  });

  it("falls back to navigator.languages when storage is empty", () => {
    expect(detectInitialLang("", makeStorage(null), ["zh-Hans-CN", "en"])).toBe("zh");
    expect(detectInitialLang("", makeStorage(null), ["en-US", "zh-CN"])).toBe("en");
    expect(detectInitialLang("", makeStorage(null), ["fr-FR"])).toBe("en");
    expect(detectInitialLang("", makeStorage(null), [])).toBe("zh");
  });
});
