import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "..");
const DIST_HTML = path.join(SITE_DIR, "dist", "index.html");
const SSR_OUT = path.join(SITE_DIR, ".prerender-tmp");

async function main() {
  if (!fs.existsSync(DIST_HTML)) {
    throw new Error("dist/index.html not found; run vite build first.");
  }

  try {
    await build({
      root: SITE_DIR,
      logLevel: "silent",
      build: {
        ssr: path.join(SITE_DIR, "src", "entry-server.tsx"),
        outDir: SSR_OUT,
        emptyOutDir: true,
        rollupOptions: {
          output: {
            format: "esm",
            entryFileNames: "entry-server.mjs",
          },
        },
      },
    });

    const entryUrl = pathToFileURL(path.join(SSR_OUT, "entry-server.mjs")).href;
    const mod = (await import(entryUrl)) as { renderZh: () => string };
    const appHtml = mod.renderZh();

    const template = fs.readFileSync(DIST_HTML, "utf8");
    const marker = '<div id="root"></div>';
    if (!template.includes(marker)) {
      throw new Error("Could not find <div id=\"root\"></div> in dist/index.html");
    }

    const rendered = template.replace(marker, `<div id="root">${appHtml}</div>`);
    fs.writeFileSync(DIST_HTML, rendered, "utf8");
    console.log(`Prerendered Chinese HTML into dist/index.html (${appHtml.length} chars)`);
  } finally {
    fs.rmSync(SSR_OUT, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
