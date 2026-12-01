import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import subsetFont from "subset-font";
import { collectDisplayTextFromMessages } from "../src/i18n/displayText.ts";
import { en } from "../src/i18n/en.ts";
import { zh } from "../src/i18n/zh.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "..");
const CACHE_DIR = path.join(SITE_DIR, ".font-cache");
const OUT_DIR = path.join(SITE_DIR, "public", "fonts");
const MANIFEST_PATH = path.join(SITE_DIR, "src", "i18n", "font-subset-manifest.json");

const SOURCES = {
  zh: {
    fileName: "NotoSerifSC-SemiBold.otf",
    outFile: "noto-serif-sc-sub.woff2",
    urls: [
      "https://raw.githubusercontent.com/notofonts/noto-cjk/main/Serif/OTF/SimplifiedChinese/NotoSerifCJKsc-SemiBold.otf",
      "https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Serif/OTF/SimplifiedChinese/NotoSerifCJKsc-SemiBold.otf",
    ],
  },
  en: {
    fileName: "NotoSerif-SemiBold-static.ttf",
    outFile: "noto-serif-en-sub.woff2",
    urls: [
      "https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/NotoSerif/hinted/ttf/NotoSerif-SemiBold.ttf",
      "https://cdn.jsdelivr.net/npm/@fontsource/noto-serif/files/noto-serif-latin-600-normal.woff",
    ],
  },
} as const;

async function ensureSourceFont(fileName: string, urls: readonly string[]): Promise<Buffer> {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, fileName);
  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }
  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      console.log(`Downloading ${fileName} from ${url}...`);
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(cachePath, buf);
      return buf;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`Failed to download ${fileName}`);
}

function uniqueSortedChars(text: string): string {
  return Array.from(new Set(Array.from(text)))
    .filter((ch) => ch.trim().length > 0)
    .sort()
    .join("");
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const zhChars = uniqueSortedChars(collectDisplayTextFromMessages(zh));
  const enChars = uniqueSortedChars(collectDisplayTextFromMessages(en));

  const [zhBuf, enBuf] = await Promise.all([
    ensureSourceFont(SOURCES.zh.fileName, SOURCES.zh.urls),
    ensureSourceFont(SOURCES.en.fileName, SOURCES.en.urls),
  ]);

  const [zhSub, enSub] = await Promise.all([
    subsetFont(zhBuf, zhChars, { targetFormat: "woff2" }),
    subsetFont(enBuf, enChars, { targetFormat: "woff2" }),
  ]);

  const zhOutPath = path.join(OUT_DIR, SOURCES.zh.outFile);
  const enOutPath = path.join(OUT_DIR, SOURCES.en.outFile);
  fs.writeFileSync(zhOutPath, zhSub);
  fs.writeFileSync(enOutPath, enSub);

  const manifest = {
    zh: {
      file: SOURCES.zh.outFile,
      bytes: zhSub.byteLength,
      chars: zhChars,
    },
    en: {
      file: SOURCES.en.outFile,
      bytes: enSub.byteLength,
      chars: enChars,
    },
  };
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(
    `Generated font subsets: zh=${(zhSub.byteLength / 1024).toFixed(1)} KB (${zhChars.length} glyphs), en=${(enSub.byteLength / 1024).toFixed(1)} KB (${enChars.length} glyphs)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
