import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { selectShots } from "../../src/shots.ts";
import { buildComposition, esc } from "../../src/template.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const load = (rel: string) => {
  const r = loadProduct(path.join(root, rel));
  assert.ok(r.ok, JSON.stringify(r.errors));
  return r.product!;
};
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-test-"));
const allHtml = (dir: string) =>
  ["index.html", ...readdirSync(path.join(dir, "compositions")).map((f) => `compositions/${f}`)]
    .map((f) => readFileSync(path.join(dir, f), "utf8"))
    .join("\n");

test("full example: 5 shots, 20 s, landscape and portrait sizes", () => {
  const p = load("examples/tidewren-bottle/product.json");
  for (const [format, w, h] of [["landscape", 1920, 1080], ["portrait", 1080, 1920]] as const) {
    const dir = tmp();
    const g = generateProject(p, { outDir: dir, format, force: true });
    assert.deepEqual(g.shots, ["intro", "detail", "specs", "features", "outro"]);
    assert.equal(g.duration, 20);
    const index = readFileSync(path.join(dir, "index.html"), "utf8");
    assert.match(index, new RegExp(`data-width="${w}" data-height="${h}"`));
    assert.match(index, /data-duration="20"/);
    for (const f of ["vendor/gsap.min.js", "fonts/inter-latin-800-normal.woff2", "fonts/LICENSE-Inter.txt", "assets/hero.png", "assets/logo.png", "assets/detail-1.png", "assets/detail-2.png"]) {
      assert.ok(existsSync(path.join(dir, f)), `${f} missing`);
    }
    assert.equal(readdirSync(path.join(dir, "compositions")).length, 5);
    rmSync(dir, { recursive: true });
  }
});

test("landscape and portrait are laid out separately, not cropped from one another", () => {
  const p = load("examples/tidewren-bottle/product.json");
  const shots = selectShots(p).shots;
  const assets = { hero: "assets/hero.png", logo: "assets/logo.png", details: ["assets/detail-1.png", "assets/detail-2.png"] };
  const l = buildComposition({ product: p, shots, format: "landscape", assets, fps: 30 }).files;
  const pt = buildComposition({ product: p, shots, format: "portrait", assets, fps: 30 }).files;
  assert.match(l["index.html"]!, /16:9 layout/);
  assert.match(pt["index.html"]!, /9:16 layout/);
  // portrait keeps detail captions in the safe area above the cards
  assert.match(pt["compositions/02-detail.html"]!, /detail-captions/);
  assert.doesNotMatch(l["compositions/02-detail.html"]!, /detail-captions/);
  // images are always fitted whole, never cropped to fill
  assert.match(l["index.html"]!, /object-fit: contain/);
  assert.doesNotMatch(l["index.html"]! + pt["index.html"]!, /object-fit: cover/);
});

test("fields that were not provided never appear in the video", () => {
  const p = load("tests/fixtures/minimal/product.json");
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "landscape" });
  assert.deepEqual(g.shots, ["intro", "specs", "features", "outro"]);
  assert.equal(g.duration, 16);
  const html = allHtml(dir);
  assert.match(html, /750 ml/);
  for (const absent of ["Certification", "MOQ", "SKU", "class=\"cta", "class=\"fit tagline", "class=\"brand-logo", "Close-up"]) {
    assert.ok(!html.includes(absent), `unexpected "${absent}" in output`);
  }
  rmSync(dir, { recursive: true });
});

test("second example reuses the same code with different JSON and assets", () => {
  const p = load("examples/brightquill-lamp/product.json");
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "portrait" });
  const html = allHtml(dir);
  assert.equal(g.shots.length, 5);
  assert.match(html, /Arc 12 LED Desk Lamp/);
  assert.match(html, /--accent: #F2B705/);
  assert.ok(!html.includes("Certification"));
  assert.ok(!html.includes("Tidewren"));
  rmSync(dir, { recursive: true });
});

test("asking for a shot without its data is an error", () => {
  const p = load("tests/fixtures/minimal/product.json");
  assert.throws(() => generateProject(p, { outDir: tmp(), format: "landscape", shots: ["intro", "detail"] }), /detail.*no images.details/);
});

test("refuses to overwrite a non-empty project without force", () => {
  const p = load("tests/fixtures/minimal/product.json");
  const dir = tmp();
  generateProject(p, { outDir: dir, format: "landscape" });
  assert.throws(() => generateProject(p, { outDir: dir, format: "landscape" }), /--force/);
  generateProject(p, { outDir: dir, format: "landscape", force: true });
  rmSync(dir, { recursive: true });
});

test("user text is HTML-escaped", () => {
  assert.equal(esc(`<b>"Tom" & 'Jerry'</b>`), "&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;");
});
