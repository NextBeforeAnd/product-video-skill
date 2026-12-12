import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct, validateProduct, LIMITS } from "../../src/schema.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const fx = (name: string) => path.join(root, "tests/fixtures", name, "product.json");
const ex = (name: string) => path.join(root, "examples", name, "product.json");
const heroDir = path.join(root, "examples/tidewren-bottle");

test("both public examples validate", () => {
  for (const name of ["tidewren-bottle", "brightquill-lamp"]) {
    const r = loadProduct(ex(name));
    assert.equal(r.ok, true, JSON.stringify(r.errors));
  }
});

test("long English product name within the limit is accepted", () => {
  const r = loadProduct(fx("long-name"));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.ok(r.product!.name.length > 80);
});

test("a name over the limit is rejected with a clear message", () => {
  const r = validateProduct({ name: "x".repeat(LIMITS.name + 1), images: { hero: "assets/hero.png" } }, heroDir);
  assert.equal(r.ok, false);
  assert.match(r.errors[0]!.message, /limit is 90/);
});

test("bad image paths give explicit errors naming the field and the path", () => {
  const r = loadProduct(fx("bad-path"));
  assert.equal(r.ok, false);
  const byPath = Object.fromEntries(r.errors.map((e) => [e.path, e.message]));
  assert.match(byPath["images.hero"]!, /file not found: "assets\/does-not-exist.png"/);
  assert.match(byPath["images.hero"]!, /looked for .*does-not-exist\.png/);
  assert.match(byPath["brand.logo"]!, /file not found/);
  assert.match(byPath["images.details[0]"]!, /is a URL/);
  assert.match(byPath["images.details[1]"]!, /unsupported image extension/);
});

test("a file with an image extension but other content is rejected", () => {
  const r = validateProduct({ name: "X", images: { hero: "product.json" } }, heroDir);
  assert.equal(r.ok, false);
  const r2 = validateProduct({ name: "X", images: { hero: "../../README.md" } }, heroDir);
  assert.equal(r2.ok, false);
});

test("missing optional fields stay missing; empty spec values are dropped", () => {
  const r = loadProduct(fx("minimal"));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const p = r.product!;
  assert.equal(p.sku, undefined);
  assert.equal(p.tagline, undefined);
  assert.equal(p.cta, undefined);
  assert.equal(p.brand.logo, undefined);
  assert.equal(p.brand.name, undefined);
  assert.deepEqual(p.specs, [{ label: "Capacity", value: "750 ml" }]);
  assert.ok(r.warnings.some((w) => w.message.includes("Certification")));
});

test("name and hero image are required", () => {
  const r = validateProduct({}, heroDir);
  assert.equal(r.ok, false);
  const paths = r.errors.map((e) => e.path);
  assert.ok(paths.includes("name"));
  assert.ok(paths.includes("images"));
});

test("invalid colors and too many features are errors", () => {
  const r = validateProduct(
    {
      name: "X",
      images: { hero: "assets/hero.png" },
      brand: { colors: { primary: "teal" } },
      features: ["a", "b", "c", "d", "e"],
    },
    heroDir,
  );
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.path === "brand.colors.primary"));
  assert.ok(r.errors.some((e) => e.path === "features"));
});

test("unknown shot ids are rejected", () => {
  const r = validateProduct({ name: "X", images: { hero: "assets/hero.png" }, shots: ["intro", "spin"] }, heroDir);
  assert.equal(r.ok, false);
  assert.match(r.errors[0]!.message, /unknown shot "spin"/);
});

test("Chinese text counts double width against the limits", async () => {
  const { textWidth } = await import("../../src/schema.ts");
  assert.equal(textWidth("Bottle"), 6);
  assert.equal(textWidth("保温水壶"), 8);
  const r = validateProduct({ name: "保".repeat(46), images: { hero: "assets/hero.png" } }, heroDir);
  assert.equal(r.ok, false);
  assert.match(r.errors[0]!.message, /Chinese, Japanese and Korean characters count as 2/);
  assert.equal(validateProduct({ name: "保".repeat(45), images: { hero: "assets/hero.png" } }, heroDir).ok, true);
});

test("language sets default labels; labels can be overridden", () => {
  const zh = validateProduct({ name: "水壶", language: "zh-CN", images: { hero: "assets/hero.png" } }, heroDir);
  assert.equal(zh.product!.labels.features, "产品卖点");
  const en = validateProduct(
    { name: "X", images: { hero: "assets/hero.png" }, labels: { features: "Why buyers choose it", bogus: "x" } },
    heroDir,
  );
  assert.equal(en.product!.labels.features, "Why buyers choose it");
  assert.equal(en.product!.labels.specs, "Specifications");
  assert.ok(en.warnings.some((w) => w.path === "labels.bogus"));
  assert.equal(validateProduct({ name: "X", language: "th", images: { hero: "assets/hero.png" } }, heroDir).ok, false);
});

test("gallery needs at least two images", () => {
  const one = validateProduct({ name: "X", images: { hero: "assets/hero.png", gallery: ["assets/hero.png"] } }, heroDir);
  assert.equal(one.product!.gallery.length, 0);
  assert.ok(one.warnings.some((w) => w.path === "images.gallery"));
  const bad = validateProduct({ name: "X", images: { hero: "assets/hero.png", gallery: ["assets/hero.png", "assets/nope.png"] } }, heroDir);
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0]!.message, /file not found/);
});

test("image sizes are read from PNG, JPEG and WebP headers; small images warn", async () => {
  const { imageSize } = await import("../../src/schema.ts");
  const dir = path.join(root, "tests/fixtures/images");
  for (const f of ["small.png", "small.jpg", "small.webp"]) {
    assert.deepEqual(imageSize(path.join(dir, f)), { width: 64, height: 48 }, f);
  }
  const r = validateProduct({ name: "X", images: { hero: "small.jpg" } }, dir);
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.path === "images.hero" && /64x48px/.test(w.message)));
});
