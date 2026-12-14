import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { selectShots } from "../../src/shots.ts";
import { buildComposition, esc } from "../../src/template.ts";
import { planScenes } from "../../src/plan.ts";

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

test("full example: 6 shots, 24.5 s, three sizes", () => {
  const p = load("examples/tidewren-bottle/product.json");
  for (const [format, w, h] of [["landscape", 1920, 1080], ["portrait", 1080, 1920], ["square", 1080, 1080]] as const) {
    const dir = tmp();
    const g = generateProject(p, { outDir: dir, format, force: true });
    assert.deepEqual(g.shots, ["intro", "gallery", "detail", "specs", "features", "outro"]);
    assert.equal(g.duration, 24.5);
    const index = readFileSync(path.join(dir, "index.html"), "utf8");
    assert.match(index, new RegExp(`data-width="${w}" data-height="${h}"`));
    assert.match(index, /data-duration="24.5"/);
    assert.ok(existsSync(path.join(dir, "assets/gallery-3.png")));
    // English-only text needs no CJK font files
    assert.ok(!readdirSync(path.join(dir, "fonts")).some((f) => f.startsWith("noto-sans-sc")));
    for (const f of ["vendor/gsap.min.js", "fonts/inter-latin-800-normal.woff2", "fonts/LICENSE-Inter.txt", "assets/hero.png", "assets/logo.png", "assets/detail-1.png", "assets/detail-2.png"]) {
      assert.ok(existsSync(path.join(dir, f)), `${f} missing`);
    }
    assert.equal(readdirSync(path.join(dir, "compositions")).length, 6);
    rmSync(dir, { recursive: true });
  }
});

test("landscape and portrait are laid out separately, not cropped from one another", () => {
  const p = load("examples/tidewren-bottle/product.json");
  const { scenes } = planScenes({ shots: selectShots(p).shots.filter((s) => s !== "gallery"), featureCount: p.features.length });
  const assets = { hero: "assets/hero.png", logo: "assets/logo.png", details: ["assets/detail-1.png", "assets/detail-2.png"], gallery: [] };
  const l = buildComposition({ product: p, scenes, format: "landscape", assets, fps: 30 }).files;
  const pt = buildComposition({ product: p, scenes, format: "portrait", assets, fps: 30 }).files;
  assert.match(l["index.html"]!, /16:9 layout/);
  assert.match(pt["index.html"]!, /9:16 layout/);
  const sq = buildComposition({ product: p, scenes, format: "square", assets, fps: 30 }).files;
  assert.match(sq["index.html"]!, /1:1 layout/);
  assert.match(sq["index.html"]!, /data-width="1080" data-height="1080"/);
  // portrait keeps detail captions in the safe area above the cards
  assert.match(pt["compositions/02-detail.html"]!, /detail-captions/);
  assert.doesNotMatch(l["compositions/02-detail.html"]!, /detail-captions/);
  // product photos are always fitted whole, never cropped to fill (only your own footage fills the frame)
  assert.match(l["index.html"]!, /object-fit: contain/);
  assert.doesNotMatch(l["index.html"]! + pt["index.html"]!, /\.product-img[^}]*object-fit: cover/);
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

test("writes its own unedited project again, but refuses edited or foreign folders without force", () => {
  const p = load("tests/fixtures/minimal/product.json");
  const dir = tmp();
  generateProject(p, { outDir: dir, format: "landscape" });
  // unchanged since opm wrote it (and files HyperFrames adds next to it do not count): written again
  mkdirSync(path.join(dir, ".hyperframes"), { recursive: true });
  writeFileSync(path.join(dir, ".hyperframes", "cache.json"), "{}");
  generateProject(p, { outDir: dir, format: "landscape" });
  assert.ok(existsSync(path.join(dir, ".hyperframes", "cache.json")), "files opm did not write are kept");
  // edited by hand: refused, naming the file
  writeFileSync(path.join(dir, "index.html"), readFileSync(path.join(dir, "index.html"), "utf8") + "<!-- mine -->");
  assert.throws(() => generateProject(p, { outDir: dir, format: "landscape" }), /edited by hand[\s\S]*index\.html[\s\S]*--force/);
  generateProject(p, { outDir: dir, format: "landscape", force: true });
  generateProject(p, { outDir: dir, format: "landscape" });
  rmSync(dir, { recursive: true });
  // a folder opm did not make (or made before 0.9): refused
  const other = tmp();
  writeFileSync(path.join(other, "notes.txt"), "mine");
  assert.throws(() => generateProject(p, { outDir: other, format: "landscape" }), /not made by this version of opm[\s\S]*--force/);
  rmSync(other, { recursive: true });
});

test("a project that fails half-way is not left behind", () => {
  const p = load("tests/fixtures/minimal/product.json");
  const dir = path.join(tmp(), "fails");
  const broken = { ...p, hero: { ...p.hero, absPath: path.join(dir, "..", "gone.png") } };
  assert.throws(() => generateProject(broken, { outDir: dir, format: "landscape" }));
  assert.ok(!existsSync(dir), "the half-written folder was removed");
});

test("user text is HTML-escaped", () => {
  assert.equal(esc(`<b>"Tom" & 'Jerry'</b>`), "&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;");
});

test("Chinese example: only JSON differs, CJK font subsets are bundled, labels are Chinese", () => {
  const p = load("examples/tidewren-bottle-zh/product.json");
  const dir = tmp();
  generateProject(p, { outDir: dir, format: "portrait" });
  const html = allHtml(dir);
  assert.match(html, /<html lang="zh-CN" dir="ltr">/);
  assert.match(html, /产品卖点/);
  assert.match(html, /font-family: "Noto Sans SC"/);
  const fonts = readdirSync(path.join(dir, "fonts"));
  assert.ok(fonts.includes("LICENSE-NotoSansSC.txt"));
  const subsets = fonts.filter((f) => f.startsWith("noto-sans-sc"));
  assert.ok(subsets.length > 0 && subsets.length < 120, `${subsets.length} subset files`);
  rmSync(dir, { recursive: true });
});
