import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadProduct, validateProduct, mergeTranslation } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { planScenes, snapToBeats, cutsOnBeat, timingOf } from "../../src/plan.ts";
import { beatsFromSamples } from "../../src/beats.ts";
import { qrMatrix, qrSvg } from "../../src/qr.ts";
import { detectShop, htmlBullets, htmlText, importShop, shorten } from "../../src/shop.ts";
import { exportVideo } from "../../src/export.ts";
import { SHOT_IDS } from "../../src/shots.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v05-"));
const plus = path.join(root, "examples/tidewren-bottle-plus/product.json");
const hero = path.join(root, "examples/tidewren-bottle/assets/hero.png");
const opm = (...args: string[]) => spawnSync(process.execPath, [path.join(root, "dist/cli.js"), ...args], { cwd: root, encoding: "utf8" });
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("v0.5 fields: clips, variants, steps, box, dimensions, promo, cta.url, brand fonts and look", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  const r = loadProduct(plus);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const p = r.product!;
  assert.equal(p.clips.length, 1);
  assert.equal(p.clips[0]!.start, 0.5);
  assert.ok(Math.abs(p.clips[0]!.length - 5.5) < 0.1, `clip length ${p.clips[0]!.length}`);
  assert.equal(p.clips[0]!.sound, false);
  assert.deepEqual(p.variants.map((v) => v.name), ["Lagoon", "Plum", "Forest", "Sand"]);
  assert.equal(p.steps.length, 3);
  assert.equal(p.box!.items.length, 4);
  assert.deepEqual(p.dimensions && { w: p.dimensions.width, h: p.dimensions.height }, { w: "Ø 78 mm", h: "265 mm" });
  assert.deepEqual(p.promo, { text: "-15%", detail: "Trade show orders" });
  assert.equal(p.cta!.url, "https://tidewren.example/trailflask-750");
  assert.ok(p.brand.fonts!.heading!.absPath.endsWith("PlayfairDisplay-700.woff2"));
  assert.deepEqual(p.brand.look, { radius: 14, shadow: "soft", motion: "calm" });
  assert.equal(p.music!.beatSync, true);
  assert.deepEqual(p.translations, ["zh-CN"]);
});

test("v0.5 fields report mistakes clearly", () => {
  const dir = path.join(root, "examples/tidewren-bottle");
  const r = validateProduct(
    {
      name: "X",
      images: { hero: "assets/hero.png" },
      steps: [{ text: "One", image: "assets/hero.png" }, { text: "Two" }],
      cta: { headline: "Hi", url: "ftp://example.com" },
      brand: { look: { radius: 99, shadow: "huge" }, fonts: { heading: "assets/hero.png" } },
      dimensions: { weight: "1 kg" },
      promo: { detail: "no text" },
      variants: [{ image: "assets/hero.png" }],
    },
    dir,
  );
  assert.equal(r.ok, false);
  const msgs = r.errors.map((e) => `${e.path}: ${e.message}`).join("\n");
  for (const want of [/steps: give every step an image, or none/, /cta.url: must start with https:/, /brand.look.radius: must be a number of pixels from 0 to 60/, /brand.look.shadow: must be none, soft or strong/, /brand.fonts.heading: .*unsupported font extension/, /dimensions: needs at least width or height/, /promo.text: is required/, /variants\[0\].name: is required/]) {
    assert.match(msgs, want);
  }
});

test("translations: text is laid over the product, images and numbers stay; --lang picks one", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  assert.deepEqual(mergeTranslation({ specs: [{ label: "A", value: "1" }, { label: "B", value: "2" }], name: "x" }, { specs: [{ label: "甲" }], name: "y" }), {
    specs: [{ label: "甲", value: "1" }],
    name: "y",
  });
  const zh = loadProduct(plus, undefined, { lang: "zh-CN" });
  assert.ok(zh.ok, JSON.stringify(zh.errors));
  const p = zh.product!;
  assert.equal(p.language, "zh-CN");
  assert.equal(p.labels.box, "包装清单");
  assert.equal(p.name, "Trailflask 750 真空保温不锈钢水壶");
  assert.deepEqual(p.specs[0], { label: "容量", value: "750 ml" }, "untranslated values are kept");
  assert.equal(p.details[0]!.caption, "带提环的防滑钢盖");
  assert.ok(p.details[0]!.absPath.endsWith("detail-cap.png"), "image paths come from the product");
  assert.equal(p.variants[3]!.name, "沙色");
  assert.ok(p.variants[3]!.image.absPath.endsWith("variant-sand.png"));
  const missing = loadProduct(plus, undefined, { lang: "ja" });
  assert.equal(missing.ok, false);
  assert.match(missing.errors[0]!.message, /no "ja" translation in this product \(has: en, zh-CN\)/);
});

test("clips: one scene per clip, never longer than the footage; new shots drop before the core ones", () => {
  const all = [...SHOT_IDS];
  const p = planScenes({ shots: all, featureCount: 3, clipLengths: [2.2, 9] });
  const clips = p.scenes.filter((s) => s.shot === "clips");
  assert.deepEqual(clips.map((s) => s.id), ["clip-1", "clip-2"]);
  assert.ok(clips[0]!.duration <= 2.2);
  const long = planScenes({ shots: all, featureCount: 3, clipLengths: [2.2, 9], target: 90 });
  for (const s of long.scenes) assert.ok(s.duration <= timingOf(s).max + 0.11, `${s.id} ${s.duration}`);
  assert.ok(long.scenes.find((s) => s.id === "clip-1")!.duration <= 2.2);
  const short = planScenes({ shots: all, featureCount: 3, clipLengths: [4], target: 20 });
  const kept = short.scenes.map((s) => s.shot);
  assert.ok(kept.includes("features") && kept.includes("specs"), kept.join(","));
  assert.ok(!kept.includes("box") && !kept.includes("gallery"), kept.join(","));
  assert.equal(short.duration, 20);
});

test("beat sync: cuts move onto beats within limits and the total length never changes", () => {
  const plan = planScenes({ shots: ["intro", "gallery", "detail", "specs", "features", "outro"], featureCount: 4, target: 30 });
  const before = plan.scenes.reduce((a, s) => a + s.duration, 0);
  const beats = Array.from({ length: 80 }, (_, i) => 0.21 + i * (60 / 97));
  const moved = snapToBeats(plan.scenes, beats, { fps: 30 });
  const after = plan.scenes.reduce((a, s) => a + s.duration, 0);
  assert.ok(Math.abs(after - before) < 1e-6, `${before} → ${after}`);
  assert.ok(moved > 0);
  assert.ok(cutsOnBeat(plan.scenes, beats, 30) >= plan.scenes.length - 2, "nearly every cut lands on a beat");
  for (const s of plan.scenes) assert.ok(s.duration >= timingOf(s).min - 1e-6 && s.duration <= timingOf(s).max + 1e-6, `${s.id} ${s.duration}`);
});

test("beat detection finds the tempo of a click track", () => {
  const rate = 11025;
  for (const bpm of [96, 128]) {
    const x = new Float32Array(rate * 12);
    for (let t = 0.3; t < 12; t += 60 / bpm) {
      const i0 = Math.round(t * rate);
      for (let i = 0; i < 400 && i0 + i < x.length; i++) x[i0 + i] = Math.sin(i * 0.9) * Math.exp(-i / 80);
    }
    const g = beatsFromSamples(x, rate)!;
    assert.ok(Math.abs(g.bpm - bpm) < 1.5, `${bpm}: got ${g.bpm}`);
    assert.ok(g.beats.some((b) => Math.abs(b - (0.3 + 60 / bpm)) < 0.03), `phase ${g.beats.slice(0, 3)}`);
    assert.ok(g.confidence > 0.3, `confidence ${g.confidence}`);
  }
});

test("QR code: standard finder patterns in three corners, UTF-8 text, SVG with quiet zone", () => {
  const m = qrMatrix("https://tidewren.example/trailflask-750");
  const n = m.length;
  assert.ok(n >= 21 && (n - 17) % 4 === 0, `size ${n}`);
  const finder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      assert.equal(m[r0 + r]![c0 + c], ring !== 2, `finder at ${r0},${c0}`);
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);
  assert.ok(qrMatrix("扫码了解更多 https://example.com").length >= 21);
  const svg = qrSvg("https://example.com");
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 (\d+) \1"/);
});

test("generate: footage, variants, size drawing, steps, box, QR, promo, brand font and look end up in the project", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const p = loadProduct(plus).product!;
  const dir = tmp();
  const g = generateProject(p, { outDir: dir, format: "landscape" });
  assert.deepEqual(g.scenes, ["intro", "clip-1", "variants", "detail", "dimensions", "specs", "features", "steps", "box", "outro"]);
  const files = readdirSync(path.join(dir, "compositions"));
  const scene = (id: string) => readFileSync(path.join(dir, "compositions", files.find((f) => f.endsWith(`-${id}.html`))!), "utf8");
  assert.match(scene("clip-1"), /<video id="clip-1-video" class="clip-video" src="assets\/clip-1.mp4" data-start="0" data-duration="[\d.]+" data-media-start="0" muted playsinline/);
  const clip = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,codec_type", "-of", "csv=p=0", path.join(dir, "assets/clip-1.mp4")], { encoding: "utf8" }).stdout.trim();
  assert.equal(clip, "h264,video", "footage is H.264 with no sound track");
  assert.equal((scene("variants").match(/class="variant-card"/g) ?? []).length, 4);
  assert.match(scene("dimensions"), /class="dim-line dim-w"/);
  assert.match(scene("dimensions"), /265 mm/);
  assert.match(scene("steps"), /step-grid count-3/);
  assert.match(scene("box"), /Spare silicone seal/);
  assert.match(scene("intro"), /promo promo-sticker/);
  assert.match(scene("outro"), /src="assets\/qr.svg"/);
  assert.ok(existsSync(path.join(dir, "assets/qr.svg")));
  const html = readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(html, /@font-face \{ font-family: "Brand Heading"; src: url\("fonts\/brand-heading.woff2"\) format\("woff2"\)/);
  assert.match(html, /:root \{ --photo-radius: 14px; \}/);
  assert.ok(existsSync(path.join(dir, "fonts/brand-heading.woff2")));
  assert.ok(g.notes.some((n) => /beatSync: [\d.]+ BPM/.test(n)), g.notes.join("\n"));
  const portrait = tmp();
  generateProject(p, { outDir: portrait, format: "portrait" });
  const pf = readdirSync(path.join(portrait, "compositions"));
  const intro = readFileSync(path.join(portrait, "compositions", pf.find((f) => f.endsWith("-intro.html"))!), "utf8");
  assert.match(intro, /promo promo-inline/, "9:16 keeps the badge with the text, in the safe area");
  const variants = readFileSync(path.join(portrait, "compositions", pf.find((f) => f.endsWith("-variants.html"))!), "utf8");
  assert.match(variants, /variant-names/, "9:16 shows one variant at a time");
  rmSync(dir, { recursive: true });
  rmSync(portrait, { recursive: true });
});

test("shop exports: Shopify and WooCommerce columns, HTML cleaned, images downloaded, variants from variant images", async () => {
  assert.equal(detectShop(["Handle", "Title", "Body (HTML)", "Image Src"]), "shopify");
  assert.equal(detectShop(["URL handle", "Title", "Description", "Product image URL"]), "shopify");
  assert.equal(detectShop(["ID", "Type", "SKU", "Name", "Images"]), "woocommerce");
  assert.equal(detectShop(["name", "hero"]), undefined);
  assert.equal(htmlText("<p>Cold&nbsp;for 24 h &amp; more</p>"), "Cold for 24 h & more");
  assert.deepEqual(htmlBullets("<ul><li>One</li><li><b>Two</b></li></ul>"), ["One", "Two"]);
  assert.equal(shorten("First sentence here. Second one is much longer than the limit allows.", 30), "First sentence here.");
  const server = http.createServer((q, res) => {
    const f = path.join(root, "examples", decodeURIComponent(q.url ?? ""));
    if (existsSync(f)) {
      res.writeHead(200, { "content-type": "image/png" });
      createReadStream(f).pipe(res);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const work = tmp();
  try {
    for (const shop of ["shopify", "woocommerce"] as const) {
      const table = path.join(work, `${shop}.csv`);
      writeFileSync(table, readFileSync(path.join(root, `tests/fixtures/shop/${shop}.csv`), "utf8").replaceAll("{{BASE}}", base));
      const r = await importShop(table, { outDir: path.join(work, shop) });
      assert.equal(r.shop, shop);
      assert.equal(r.products.length, 2, JSON.stringify(r.skipped));
      const bottle = JSON.parse(readFileSync(r.products[0]!.file, "utf8"));
      assert.equal(bottle.name, "Trailflask 750 Insulated Steel Bottle");
      assert.deepEqual(bottle.features.slice(0, 2), ["Double-wall vacuum insulation", "Wide mouth fits ice cubes"]);
      assert.equal(bottle.images.hero, "images/hero.png");
      assert.equal(bottle.images.gallery.length, 3);
      assert.ok(bottle.variants.length >= 2);
      for (const p of r.products) {
        const v = loadProduct(p.file);
        assert.ok(v.ok, `${shop} ${p.folder}: ${JSON.stringify(v.errors)}`);
      }
      if (shop === "shopify") {
        assert.equal(r.skipped.length, 1);
        assert.match(r.skipped[0]!.reason, /HTTP 404/);
        assert.equal(bottle.sku, undefined, "several variant SKUs: no single SKU is invented");
        assert.deepEqual(bottle.specs, [{ label: "Size", value: "750 ml" }, { label: "Weight", value: "390 g" }]);
      } else {
        assert.deepEqual(bottle.dimensions, { width: "7.8 cm", height: "26.5 cm", depth: "7.8 cm", weight: "0.39 kg" });
        const lamp = JSON.parse(readFileSync(r.products[1]!.file, "utf8"));
        assert.deepEqual(lamp.specs, [{ label: "Power", value: "12 W" }, { label: "Material", value: "Aluminium / steel" }, { label: "Weight", value: "1.2 kg" }]);
      }
    }
    const offline = await importShop(path.join(work, "shopify.csv"), { outDir: path.join(work, "offline"), offline: true });
    assert.equal(offline.products.length, 0);
    assert.match(offline.skipped[0]!.reason, /run without --offline/);
  } finally {
    server.close();
    rmSync(work, { recursive: true });
  }
});

test("export: GIF and WebM from an MP4", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const dir = tmp();
  const mp4 = path.join(dir, "v.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", mp4]);
  const gif = exportVideo(mp4, "gif");
  const webm = exportVideo(mp4, "webm");
  const probe = (f: string) => spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim();
  assert.equal(probe(gif), "gif,960,540");
  assert.match(probe(webm), /^vp9,640,360\nopus/);
  rmSync(dir, { recursive: true });
});

test("CLI: --lang all writes one project per language; batch --retry-failed runs only what failed", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const out = tmp();
  const g = opm("generate", "examples/tidewren-bottle-plus/product.json", "--lang", "all", "--format", "square", "--out", out, "--force");
  assert.equal(g.status, 0, g.stderr);
  assert.ok(existsSync(path.join(out, "en/index.html")) && existsSync(path.join(out, "zh-CN/index.html")));
  assert.match(readFileSync(path.join(out, "zh-CN/index.html"), "utf8"), /<html lang="zh-CN"/);
  const bad = opm("generate", "examples/tidewren-bottle-plus/product.json", "--lang", "ko", "--out", out, "--force");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /no "ko" translation/);

  const src = tmp();
  for (const n of ["a", "b"]) mkdirSync(path.join(src, n));
  writeFileSync(path.join(src, "a/product.json"), JSON.stringify({ name: "A", images: { hero } }));
  writeFileSync(path.join(src, "b/product.json"), JSON.stringify({ name: "B", images: { hero: "missing.png" } }));
  const bo = path.join(out, "batch");
  const first = opm("batch", src, "--out", bo, "--format", "square", "--generate-only", "--skip-check");
  assert.equal(first.status, 1);
  assert.match(readFileSync(path.join(bo, "batch-report.md"), "utf8"), /--retry-failed/);
  writeFileSync(path.join(src, "b/product.json"), JSON.stringify({ name: "B", images: { hero } }));
  const again = opm("batch", src, "--out", bo, "--format", "square", "--generate-only", "--skip-check", "--retry-failed");
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /1 product\(s\) already done, 1 to run/);
  const report = JSON.parse(readFileSync(path.join(bo, "batch-report.json"), "utf8"));
  assert.deepEqual(report.products.map((r: { folder: string; ok: boolean }) => [r.folder, r.ok]), [["a", true], ["b", true]]);
  const typo = opm("make", "examples/tidewren-bottle/product.json", "--export", "avi");
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /--export must be/);
  rmSync(out, { recursive: true });
  rmSync(src, { recursive: true });
});
