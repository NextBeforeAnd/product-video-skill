#!/usr/bin/env node
// Rasterize the sample products' SVG drawings (examples/*/art/*.svg) to transparent PNGs in examples/*/assets/.
// Text in the SVGs uses Inter from node_modules/@fontsource/inter. Needs Chrome/Chromium: set CHROME_PATH.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chrome = process.env.CHROME_PATH || "google-chrome";
const font = (w) => pathToFileURL(path.join(root, `node_modules/@fontsource/inter/files/inter-latin-${w}-normal.woff2`)).href;
const tmp = mkdtempSync(path.join(tmpdir(), "opm-art-"));

for (const ex of readdirSync(path.join(root, "examples"))) {
  const artDir = path.join(root, "examples", ex, "art");
  let files;
  try { files = readdirSync(artDir).filter((f) => f.endsWith(".svg")); } catch { continue; }
  const outDir = path.join(root, "examples", ex, "assets");
  mkdirSync(outDir, { recursive: true });
  for (const f of files) {
    const svg = readFileSync(path.join(artDir, f), "utf8");
    const w = Number(svg.match(/width="(\d+)"/)[1]);
    const h = Number(svg.match(/height="(\d+)"/)[1]);
    const html = `<!doctype html><html><head><style>
      @font-face{font-family:Inter;font-weight:400;src:url(${font(400)})}
      @font-face{font-family:Inter;font-weight:800;src:url(${font(800)})}
      html,body{margin:0;background:transparent}svg{display:block}</style></head><body>${svg}</body></html>`;
    const page = path.join(tmp, `${ex}-${f}.html`);
    writeFileSync(page, html);
    const out = path.join(outDir, f.replace(/\.svg$/, ".png"));
    execFileSync(chrome, [
      "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
      "--default-background-color=00000000", "--virtual-time-budget=2000",
      `--window-size=${w},${h}`, `--screenshot=${out}`, pathToFileURL(page).href,
    ], { stdio: "ignore" });
    console.log(`wrote ${path.relative(root, out)} (${w}x${h})`);
  }
}
rmSync(tmp, { recursive: true, force: true });
