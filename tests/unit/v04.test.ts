import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { loadProduct, validateProduct } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { analyzePhoto } from "../../src/photos.ts";
import { parseCsv, readTable } from "../../src/table.ts";
import { importTable } from "../../src/import.ts";
import { previewTimes, readMeta } from "../../src/preview.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v04-"));
const load = (rel: string, o?: Record<string, unknown>) => {
  const r = loadProduct(path.resolve(root, rel), o); // resolve: absolute paths (another drive on Windows) stay as they are
  assert.ok(r.ok, JSON.stringify(r.errors));
  return r.product!;
};
const opm = (...args: string[]) => spawnSync(process.execPath, [path.join(root, "dist/cli.js"), ...args], { cwd: root, encoding: "utf8" });
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("Japanese, Korean and Traditional Chinese each ship their own Noto font", () => {
  for (const [rel, family] of [
    ["tests/fixtures/long-ja/product.json", "Noto Sans JP"],
    ["tests/fixtures/long-ko/product.json", "Noto Sans KR"],
    ["tests/fixtures/zh-tw/product.json", "Noto Sans TC"],
  ] as const) {
    const p = load(rel);
    const dir = tmp();
    generateProject(p, { outDir: dir, format: "portrait" });
    const html = readFileSync(path.join(dir, "index.html"), "utf8");
    assert.match(html, new RegExp(`font-family: "${family}"`));
    assert.doesNotMatch(html, /font-family: "Noto Sans SC"/, `${rel} must not fall back to Simplified Chinese glyphs`);
    assert.ok(readdirSync(path.join(dir, "fonts")).includes(`LICENSE-${family.replace(/ /g, "")}.txt`));
    rmSync(dir, { recursive: true });
  }
  assert.equal(load("tests/fixtures/long-ja/product.json").labels.specs, "仕様");
});

test("photos: cut-outs are left alone, plain backgrounds are detected", { skip: !hasFfmpeg && "ffmpeg not installed" }, () => {
  assert.equal(analyzePhoto(path.join(root, "examples/tidewren-bottle/assets/hero.png"))!.transparent, true);
  const white = analyzePhoto(path.join(root, "tests/fixtures/photos/bottle-on-white.jpg"))!;
  assert.equal(white.transparent, false);
  assert.match(white.background!, /^#F[C-F]F[C-F]F[C-F]$/);
  assert.ok(white.content!.w < 0.3, "the bottle is narrow inside a wide white frame");
  const grey = analyzePhoto(path.join(root, "tests/fixtures/photos/lamp-on-grey.jpg"))!;
  assert.ok(grey.background && grey.background !== "#FFFFFF");
});

test("opaque photos are cropped and framed on a card of their own color", { skip: !hasFfmpeg && "ffmpeg not installed" }, () => {
  const p = load("tests/fixtures/opaque-photos/product.json");
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "landscape" });
  assert.ok(g.notes.some((n) => /images.hero: cropped the plain #F/.test(n)));
  const size = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(dir, "assets/hero.jpg")], { encoding: "utf8" }).stdout.trim();
  const [w, h] = size.split(",").map(Number);
  assert.ok(w! < 800 && h! < 1200, `cropped hero is ${size}`);
  const intro = readFileSync(path.join(dir, "compositions/01-intro.html"), "utf8");
  assert.match(intro, /class="product-img on-card" style="--photo-bg:#F/);
  const detail = readFileSync(path.join(dir, "compositions/03-detail.html"), "utf8");
  assert.match(detail, /class="detail-card on-card" style="--photo-bg:#E/);
  // a transparent product photo is not put on a card
  const t = tmp();
  generateProject(load("examples/tidewren-bottle/product.json"), { outDir: t, format: "landscape" });
  assert.doesNotMatch(readFileSync(path.join(t, "compositions/01-intro.html"), "utf8"), /on-card/);
  rmSync(dir, { recursive: true });
  rmSync(t, { recursive: true });
});

test("4:5 format has its own layout; presets choose formats", () => {
  const p = load("examples/tidewren-bottle/product.json");
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "feed" });
  assert.equal(g.width, 1080);
  assert.equal(g.height, 1350);
  const index = readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(index, /4:5 layout/);
  assert.match(index, /data-width="1080" data-height="1350"/);
  assert.match(readFileSync(path.join(dir, "compositions/06-outro.html"), "utf8"), /outro-hero/);
  rmSync(dir, { recursive: true });

  const out = tmp();
  const r = opm("generate", "examples/brightquill-lamp/product.json", "--preset", "instagram", "--out", out, "--force");
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readdirSync(out).sort(), ["feed", "portrait"]);
  assert.equal(opm("generate", "examples/brightquill-lamp/product.json", "--preset", "myspace", "--out", out).status, 1);
  rmSync(out, { recursive: true });
});

test("meta.json records scene timing and a cover moment inside the opener", () => {
  const dir = tmp();
  generateProject(load("examples/tidewren-bottle/product.json", { duration: 30 }), { outDir: dir, format: "square" });
  const meta = readMeta(dir);
  assert.equal(meta.duration, 30);
  assert.equal(meta.scenes[0]!.id, "intro");
  assert.ok(meta.coverAt > 0 && meta.coverAt < meta.scenes[0]!.duration);
  const times = previewTimes(meta);
  assert.equal(times.length, meta.scenes.length);
  meta.scenes.forEach((s, i) => assert.ok(times[i]! > s.start && times[i]! < s.start + s.duration));
  rmSync(dir, { recursive: true });
});

test("CSV: quotes, embedded commas and newlines, semicolon and tab delimiters, BOM", () => {
  assert.deepEqual(parseCsv('﻿name,note\n"Lamp, large","said ""hi""\nline 2"\n\n'), [
    ["name", "note"],
    ["Lamp, large", 'said "hi"\nline 2'],
  ]);
  assert.deepEqual(parseCsv("name;sku\r\nA;1\r\n"), [["name", "sku"], ["A", "1"]]);
  assert.deepEqual(parseCsv("name\tsku\nA\t1"), [["name", "sku"], ["A", "1"]]);
});

test("Excel .xlsx: shared strings, inline strings, numbers and gaps are read from the first sheet", () => {
  const dir = tmp();
  const xml = (s: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`);
  const zip = zipSync({
    "[Content_Types].xml": xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "xl/workbook.xml": xml('<workbook xmlns:r="r"><sheets><sheet name="Products" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": xml('<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/sharedStrings.xml": xml('<sst><si><t>name</t></si><si><t>spec: Power</t></si><si><r><t>Arc 12 </t></r><r><t>Lamp &amp; Co</t></r></si></sst>'),
    "xl/worksheets/sheet1.xml": xml(
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>12</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>Kettle</t></is></c></row></sheetData></worksheet>',
    ),
  });
  const file = path.join(dir, "products.xlsx");
  writeFileSync(file, zip);
  assert.deepEqual(readTable(file), [
    ["name", "", "spec: Power"],
    ["Arc 12 Lamp & Co", "", "12"],
    ["Kettle"],
  ]);
  rmSync(dir, { recursive: true });
});

test("import: one product.json per row, empty cells left out, brand kit linked", () => {
  const out = tmp();
  const r = importTable(path.join(root, "examples/catalog/products.csv"), { outDir: out, brandKit: path.join(root, "examples/catalog/brand.json") });
  assert.deepEqual(r.products.map((p) => p.folder), ["bottle", "lamp"]);
  assert.deepEqual(r.unknownColumns, []);
  const lampRaw = JSON.parse(readFileSync(path.join(out, "lamp/product.json"), "utf8"));
  assert.deepEqual(lampRaw.specs, [{ label: "Power", value: "12 W" }], "empty spec cells are not filled in");
  assert.equal(lampRaw.tagline, undefined);
  assert.equal(lampRaw.images.gallery, undefined);
  const lamp = load(path.join(out, "lamp/product.json"));
  assert.equal(lamp.brand.name, "Harbor & Pine Trading");
  assert.equal(lamp.style, "minimal");
  assert.equal(lamp.cta!.headline, "Ask for our full catalog");
  assert.equal(lamp.brand.colors.accent, "#C8553D");
  const bottle = load(path.join(out, "bottle/product.json"));
  assert.equal(bottle.gallery.length, 3);
  assert.equal(bottle.details[1]!.caption, "Silicone ring seals the lid");
  // existing files are kept unless forced
  const again = importTable(path.join(root, "examples/catalog/products.csv"), { outDir: out });
  assert.equal(again.products.length, 0);
  assert.equal(again.skipped.length, 2);
  rmSync(out, { recursive: true });
});

test("brand kit: product fields win, colors merge key by key, a missing kit is an error", () => {
  const dir = tmp();
  writeFileSync(path.join(dir, "brand.json"), JSON.stringify({ brand: { name: "Kit Co", colors: { primary: "#112233", accent: "#AA5500" } }, style: "premium", bogus: 1 }));
  const hero = path.join(root, "examples/tidewren-bottle/assets/hero.png");
  const r = validateProduct({ brandKit: "brand.json", name: "X", images: { hero }, brand: { colors: { accent: "#00AA55" } }, style: "industrial" }, dir);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(r.product!.brand.name, "Kit Co");
  assert.equal(r.product!.brand.colors.primary, "#112233");
  assert.equal(r.product!.brand.colors.accent, "#00AA55");
  assert.equal(r.product!.style, "industrial");
  assert.ok(r.warnings.some((w) => w.path === "brandKit.bogus"));
  const missing = validateProduct({ brandKit: "nope.json", name: "X", images: { hero } }, dir);
  assert.match(missing.errors[0]!.message, /brand kit not found/);
  rmSync(dir, { recursive: true });
});

test("CLI import then batch uses the folder's brand.json for every product", () => {
  const src = tmp();
  mkdirSync(path.join(src, "one"));
  writeFileSync(path.join(src, "brand.json"), JSON.stringify({ brand: { name: "Folder Brand" }, style: "minimal" }));
  writeFileSync(path.join(src, "one/product.json"), JSON.stringify({ name: "One", images: { hero: path.join(root, "examples/tidewren-bottle/assets/hero.png") } }));
  const out = tmp();
  const r = opm("batch", src, "--out", out, "--format", "square", "--generate-only", "--skip-check");
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(path.join(out, "one/index.html"), "utf8"), /style-minimal/);
  assert.match(readFileSync(path.join(out, "one/compositions/02-outro.html"), "utf8"), /Folder Brand/);
  const imp = opm("import", "examples/catalog/products.csv", "--out", path.join(out, "imported"));
  assert.equal(imp.status, 0, imp.stderr);
  assert.match(imp.stdout, /2\/2 product\(s\) valid/);
  assert.ok(existsSync(path.join(out, "imported/bottle/product.json")));
  rmSync(src, { recursive: true });
  rmSync(out, { recursive: true });
});
