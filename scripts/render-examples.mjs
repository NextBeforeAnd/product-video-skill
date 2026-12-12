#!/usr/bin/env node
// Render the public examples to opm-out/examples/. Used to make the release demo videos.
// Each example in 16:9, 9:16, 1:1 and 4:5, the bottle at 15 s and 60 s, the lamp in every style,
// the v0.5 bottle (footage, variants, steps, box, size drawing, QR) in English and Chinese, the v0.6
// bottle (reviews, marks, comparison, before/after, custom scene, theme, bumper) with its versions,
// and the catalog table imported and batch-rendered with the instagram preset. Every MP4 gets a cover PNG.
// Extra arguments (for example --quality draft) are passed to every `make`.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const opm = (...args) => {
  const r = spawnSync(process.execPath, [path.join(root, "dist/cli.js"), ...args], { cwd: root, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const make = (product, out, ...args) => opm("make", product, "--out", out, "--force", ...args, ...process.argv.slice(2));
for (const name of ["tidewren-bottle", "brightquill-lamp", "tidewren-bottle-zh", "brightquill-lamp-ar"]) {
  make(`examples/${name}/product.json`, `opm-out/examples/${name}`, "--format", "all");
}
// --lang all writes opm-out/examples/tidewren-bottle-plus/<lang>/<format>.
make("examples/tidewren-bottle-plus/product.json", "opm-out/examples/tidewren-bottle-plus", "--format", "all", "--lang", "all");
// v0.6: the product as written in every format, its versions in 9:16, and the Chinese 9:16.
make("examples/tidewren-bottle-pro/product.json", "opm-out/examples/tidewren-bottle-pro", "--format", "all", "--versions", "main");
make("examples/tidewren-bottle-pro/product.json", "opm-out/examples/tidewren-bottle-pro-versions", "--format", "portrait", "--versions", "short,classic");
make("examples/tidewren-bottle-pro/product.json", "opm-out/examples/tidewren-bottle-pro-zh", "--format", "portrait,feed", "--versions", "main", "--lang", "zh-CN");
for (const d of ["15", "60"]) {
  make("examples/tidewren-bottle/product.json", `opm-out/examples/tidewren-bottle-${d}s`, "--format", "landscape,portrait", "--duration", d);
}
// Style demos: the lamp without its own brand colors, so each preset's palette shows.
const lampDir = path.join(root, "examples/brightquill-lamp");
const lamp = JSON.parse(readFileSync(path.join(lampDir, "product.json"), "utf8"));
delete lamp.$schema;
delete lamp.brand.colors;
lamp.brand.logo = path.join(lampDir, lamp.brand.logo);
lamp.images.hero = path.join(lampDir, lamp.images.hero);
for (const d of lamp.images.details) d.src = path.join(lampDir, d.src);
const demo = path.join(root, "opm-out/examples/style-demo");
mkdirSync(demo, { recursive: true });
writeFileSync(path.join(demo, "product.json"), JSON.stringify(lamp, null, 2));
for (const style of ["minimal", "industrial", "premium"]) {
  make(path.join(demo, "product.json"), `opm-out/examples/brightquill-lamp-${style}`, "--format", "landscape", "--style", style);
}
// v0.7: a product made from the team template examples/opm-templates/harbor, with a distribution pack.
make("examples/tidewren-bottle-team/product.json", "opm-out/examples/tidewren-bottle-team", "--format", "landscape,portrait,feed", "--pack", "all");
// Catalog: one row per product in a CSV, shared brand.json, rendered for Instagram (9:16 and 4:5).
opm("import", "examples/catalog/products.csv", "--brand", "examples/catalog/brand.json", "--out", "opm-out/examples/catalog-products", "--force");
opm("batch", "opm-out/examples/catalog-products", "--out", "opm-out/examples/catalog", "--preset", "instagram", "--force", ...process.argv.slice(2));
