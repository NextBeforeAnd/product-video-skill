import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { planScenes, TIMING } from "../../src/plan.ts";
import { loadProduct, validateProduct, DEFAULT_LABELS, LANGUAGES } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { STYLES, styleMotion } from "../../src/styles.ts";
import { SHOT_IDS } from "../../src/shots.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v03-"));
const load = (rel: string, o?: Record<string, unknown>) => {
  const r = loadProduct(path.join(root, rel), o);
  assert.ok(r.ok, JSON.stringify(r.errors));
  return r.product!;
};
// The six shots every product could fill before v0.5.
const all = SHOT_IDS.filter((s) => ["intro", "gallery", "detail", "specs", "features", "outro"].includes(s));
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("no target: every shot at its default length", () => {
  const p = planScenes({ shots: all, featureCount: 4 });
  assert.deepEqual(p.scenes.map((s) => s.id), all);
  assert.equal(p.duration, 24.5);
});

test("15, 30 and 60 seconds hit the target exactly", () => {
  for (const target of [15, 30, 60]) {
    const p = planScenes({ shots: all, featureCount: 4, target });
    assert.equal(p.duration, target, `${target}: ${JSON.stringify(p.scenes)}`);
    for (const s of p.scenes) {
      assert.ok(s.duration >= TIMING[s.shot].min - 0.11 && s.duration <= TIMING[s.shot].max + 0.11, `${s.id} ${s.duration}`);
    }
  }
});

test("short targets drop shots, long ones add a spotlight per feature", () => {
  const short = planScenes({ shots: all, featureCount: 4, target: 15 });
  assert.ok(!short.scenes.some((s) => s.shot === "gallery"));
  assert.equal(short.scenes[0]!.id, "intro");
  assert.equal(short.scenes.at(-1)!.id, "outro");
  assert.ok(short.notes.some((n) => /left out the gallery/.test(n)));
  const long = planScenes({ shots: all, featureCount: 3, target: 60 });
  assert.deepEqual(long.scenes.filter((s) => s.shot === "spotlight").map((s) => s.index), [0, 1, 2]);
  const fi = long.scenes.findIndex((s) => s.id === "features");
  assert.equal(long.scenes[fi + 1]!.id, "spotlight-1");
});

test("explicit shot lists are never trimmed; impossible targets say so", () => {
  const fixed = planScenes({ shots: all, featureCount: 4, target: 10, fixed: true });
  assert.equal(fixed.scenes.length, 6);
  assert.ok(fixed.notes.some((n) => /too short/.test(n)));
  const thin = planScenes({ shots: ["intro", "outro"], featureCount: 0, target: 60 });
  assert.equal(thin.duration, TIMING.intro.max + TIMING.outro.max);
  assert.ok(thin.notes.some((n) => /not enough material/.test(n)));
});

test("duration is validated; the CLI flag overrides product.json", () => {
  const bad = validateProduct({ name: "X", duration: 3, images: { hero: "assets/hero.png" } }, path.join(root, "examples/tidewren-bottle"));
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0]!.message, /between 8 and 120/);
  const p = load("examples/tidewren-bottle/product.json", { duration: 30 });
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "landscape" });
  assert.equal(g.duration, 30);
  assert.match(readFileSync(path.join(dir, "index.html"), "utf8"), /data-composition-id="main" data-start="0" data-duration="30"/);
  rmSync(dir, { recursive: true });
});

test("60 s video gets spotlight scene files with one feature each", () => {
  const p = load("examples/tidewren-bottle/product.json", { duration: 60, music: undefined });
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "portrait" });
  assert.equal(g.duration, 60);
  const files = readdirSync(path.join(dir, "compositions"));
  assert.equal(files.filter((f) => f.includes("spotlight")).length, p.features.length);
  const spot = readFileSync(path.join(dir, "compositions", files.find((f) => f.includes("spotlight-2"))!), "utf8");
  assert.ok(spot.includes(p.features[1]!));
  assert.ok(!spot.includes(p.features[0]!));
  rmSync(dir, { recursive: true });
});

test("style presets: palette fills unset colors only, motion is restyled", () => {
  const base = { name: "X", images: { hero: "assets/hero.png" } };
  const dir = path.join(root, "examples/tidewren-bottle");
  const prem = validateProduct({ ...base, style: "premium" }, dir).product!;
  assert.deepEqual(prem.brand.colors, STYLES.premium.palette);
  const mixed = validateProduct({ ...base, style: "industrial", brand: { colors: { accent: "#123456" } } }, dir).product!;
  assert.equal(mixed.brand.colors.accent, "#123456");
  assert.equal(mixed.brand.colors.background, STYLES.industrial.palette.background);
  assert.equal(validateProduct({ ...base, style: "retro" }, dir).ok, false);
  const line = `tl.fromTo(S+" .a",{opacity:0,x:-70,y:20},{opacity:1,x:0,y:0,duration:1,ease:"power3.out"},T+0.3)`;
  const slow = styleMotion(line, STYLES.premium, false);
  assert.match(slow, /duration:1.4/);
  assert.match(slow, /"expo.out"/);
  assert.match(slow, /T\+0.3\)/, "start times are kept");
  assert.match(styleMotion(line, STYLES.classic, true), /x:70/, "RTL mirrors horizontal motion");
  assert.equal(styleMotion(line + " /*keep-time*/", STYLES.premium, false).includes("duration:1,"), true);
});

test("each style writes its own CSS and the generated project names it", () => {
  for (const style of Object.keys(STYLES)) {
    const p = load("examples/brightquill-lamp/product.json", { style });
    const dir = tmp();
    generateProject(p, { outDir: dir, format: "square" });
    const html = readFileSync(path.join(dir, "index.html"), "utf8");
    assert.match(html, new RegExp(`style-${style}`));
    if (style !== "classic") assert.match(html, new RegExp(`/\\* style: ${style} \\*/`));
    rmSync(dir, { recursive: true });
  }
});

test("every language has all labels; Arabic is right to left with Arabic fonts", () => {
  for (const lang of LANGUAGES) {
    for (const v of Object.values(DEFAULT_LABELS[lang])) assert.ok(v.length > 0 && v.length <= 32, `${lang}: ${v}`);
  }
  const p = load("examples/brightquill-lamp-ar/product.json");
  for (const format of ["landscape", "portrait"] as const) {
    const dir = tmp();
    generateProject(p, { outDir: dir, format });
    const html = readFileSync(path.join(dir, "index.html"), "utf8");
    assert.match(html, /<html lang="ar" dir="rtl">/);
    assert.match(html, /font-family: "Noto Sans Arabic"/);
    // 16:9 mirrors positions; 9:16 keeps them for the social safe area
    if (format === "landscape") assert.match(html, /\.intro-copy \{ position: absolute; right: 120px/);
    else assert.match(html, /\.intro-copy \{ position: absolute; left: 120px/);
    const fonts = readdirSync(path.join(dir, "fonts"));
    assert.ok(fonts.includes("LICENSE-NotoSansArabic.txt"));
    assert.ok(!fonts.some((f) => f.startsWith("noto-sans-sc")));
    rmSync(dir, { recursive: true });
  }
});

test("Cyrillic and accented Latin text ship the Inter subsets they need", () => {
  const ru = load("tests/fixtures/ru/product.json");
  const dir = tmp();
  generateProject(ru, { outDir: dir, format: "landscape" });
  const fonts = readdirSync(path.join(dir, "fonts"));
  assert.ok(fonts.includes("inter-cyrillic-600-normal.woff2"));
  assert.ok(fonts.includes("inter-latin-400-normal.woff2"));
  rmSync(dir, { recursive: true });
});

test("music: validated, copied, faded, and looped when shorter than the video", { skip: !hasFfmpeg && "ffmpeg not installed" }, () => {
  const dir = path.join(root, "examples/tidewren-bottle");
  const bad = validateProduct({ name: "X", images: { hero: "assets/hero.png" }, music: { src: "assets/hero.png" } }, dir);
  assert.match(bad.errors[0]!.message, /unsupported audio extension/);
  const missing = validateProduct({ name: "X", images: { hero: "assets/hero.png" }, music: "assets/nope.mp3" }, dir);
  assert.match(missing.errors[0]!.message, /file not found/);
  const vol = validateProduct({ name: "X", images: { hero: "assets/hero.png" }, music: { src: "assets/music.m4a", volume: 5 } }, dir);
  assert.equal(vol.ok, false);

  const p = load("examples/tidewren-bottle/product.json");
  assert.equal(p.music!.volume, 0.7);
  const out = tmp();
  const g = generateProject(p, { outDir: out, format: "landscape" });
  const html = readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(html, /<audio id="music" src="assets\/music.m4a" data-start="0" data-duration="24.5" data-media-start="0" data-volume="0.7" data-fade-in="1" data-fade-out="2"/);
  assert.ok(g.notes.some((n) => /looped to fill 24.5s/.test(n)));
  const len = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(out, "assets/music.m4a")], { encoding: "utf8" }).stdout);
  assert.ok(Math.abs(len - 24.5) < 0.1, `looped music is ${len}s`);
  rmSync(out, { recursive: true });

  const short = load("examples/tidewren-bottle/product.json", { duration: 12 });
  const out2 = tmp();
  generateProject(short, { outDir: out2, format: "landscape" });
  assert.ok(existsSync(path.join(out2, "assets/music.m4a")));
  assert.match(readFileSync(path.join(out2, "index.html"), "utf8"), /data-duration="12" data-media-start="0"/);
  rmSync(out2, { recursive: true });
});

test("batch: every product folder is processed, failures are reported, the rest go on", () => {
  const src = tmp();
  for (const name of ["a-bottle", "b-lamp", "c-broken"]) mkdirSync(path.join(src, name));
  const ex = (rel: string) => JSON.parse(readFileSync(path.join(root, rel), "utf8"));
  const fixPaths = (o: Record<string, unknown>, from: string) =>
    JSON.parse(JSON.stringify(o).replace(/"(assets\/[^"]+|\.\.\/[^"]+)"/g, (_m, rel: string) => JSON.stringify(path.join(root, from, rel))));
  const bottle = fixPaths(ex("examples/tidewren-bottle/product.json"), "examples/tidewren-bottle");
  delete bottle.$schema;
  writeFileSync(path.join(src, "a-bottle/product.json"), JSON.stringify(bottle));
  const lamp = fixPaths(ex("examples/brightquill-lamp/product.json"), "examples/brightquill-lamp");
  delete lamp.$schema;
  writeFileSync(path.join(src, "b-lamp/product.json"), JSON.stringify(lamp));
  writeFileSync(path.join(src, "c-broken/product.json"), JSON.stringify({ name: "Broken", images: { hero: "missing.png" } }));
  const out = tmp();
  const r = spawnSync(process.execPath, [path.join(root, "dist/cli.js"), "batch", src, "--out", out, "--format", "landscape", "--generate-only", "--skip-check", "--duration", "15"], {
    encoding: "utf8",
  });
  assert.equal(r.status, 1, "a failed product makes the batch exit 1");
  const report = JSON.parse(readFileSync(path.join(out, "batch-report.json"), "utf8"));
  assert.deepEqual(report.products.map((p: { folder: string; ok: boolean }) => [p.folder, p.ok]), [["a-bottle", true], ["b-lamp", true], ["c-broken", false]]);
  assert.match(report.products[2].error, /file not found/);
  assert.equal(report.products[0].duration, 15);
  assert.ok(existsSync(path.join(out, "b-lamp/index.html")));
  assert.match(readFileSync(path.join(out, "batch-report.md"), "utf8"), /2 of 3 product\(s\) done/);
  rmSync(src, { recursive: true });
  rmSync(out, { recursive: true });
});
