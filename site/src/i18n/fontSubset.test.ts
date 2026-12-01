import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectDisplayText } from "./index";
import manifest from "./font-subset-manifest.json";

const SITE_DIR = path.resolve(__dirname, "..", "..");

function missingChars(text: string, covered: string): string[] {
  const set = new Set(Array.from(covered));
  return Array.from(new Set(Array.from(text)))
    .filter((ch) => ch.trim().length > 0 && !set.has(ch));
}

describe("font subset & static assets", () => {
  it("covers all Display / H2 Chinese glyphs in noto-serif-sc-sub.woff2", () => {
    const missing = missingChars(collectDisplayText("zh"), manifest.zh.chars);
    expect(
      missing,
      `Missing Chinese glyphs (${missing.join("")}); run: pnpm --filter visrecall-site fonts:subset`,
    ).toEqual([]);
  });

  it("covers all Display / H2 English glyphs in noto-serif-en-sub.woff2", () => {
    const missing = missingChars(collectDisplayText("en"), manifest.en.chars);
    expect(
      missing,
      `Missing English glyphs (${missing.join("")}); run: pnpm --filter visrecall-site fonts:subset`,
    ).toEqual([]);
  });

  it("keeps subset woff2 and paper texture within size budgets", () => {
    const zhPath = path.join(SITE_DIR, "public", "fonts", manifest.zh.file);
    const enPath = path.join(SITE_DIR, "public", "fonts", manifest.en.file);
    const paperPath = path.join(SITE_DIR, "public", "textures", "paper.webp");

    expect(fs.existsSync(zhPath)).toBe(true);
    expect(fs.existsSync(enPath)).toBe(true);
    expect(fs.existsSync(paperPath)).toBe(true);

    expect(fs.statSync(zhPath).size).toBeLessThan(80 * 1024);
    expect(fs.statSync(enPath).size).toBeLessThan(20 * 1024);
    expect(fs.statSync(paperPath).size).toBeLessThanOrEqual(20 * 1024);
  });
});
