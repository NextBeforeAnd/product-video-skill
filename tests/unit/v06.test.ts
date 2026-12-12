import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import jsQR from "jsqr";
import { loadProduct, validateProduct } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { planScenes, timingOf } from "../../src/plan.ts";
import { qrMatrix } from "../../src/qr.ts";
import { buildCues, postText, toSrt, toVtt } from "../../src/publish.ts";
import { qcVideo } from "../../src/quality.ts";
import { fingerprint } from "../../src/state.ts";
import { scaledFeedCopy, FEED_SCALE } from "../../src/render.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v06-"));
const pro = path.join(root, "examples/tidewren-bottle-pro/product.json");
const opm = (...args: string[]) => spawnSync(process.execPath, [path.join(root, "dist/cli.js"), ...args], { cwd: root, encoding: "utf8" });
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const base = () => JSON.parse(readFileSync(pro, "utf8")) as Record<string, unknown>;
const proDir = path.dirname(pro);

test("v0.6 fields: reviews, certs, compare, before/after, custom scenes, bumpers, theme, hashtags, versions", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  const r = loadProduct(pro);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const p = r.product!;
  assert.equal(p.reviews.length, 2);
  assert.equal(p.reviews[1]!.rating, 4.5);
  assert.deepEqual(p.certs.map((c) => c.name), ["Certificate A", "Certificate B", "Quality checked"]);
  assert.ok(p.certs[2]!.image!.absPath.endsWith("shield.png"));
  assert.equal(p.compare!.highlight, 1);
  assert.equal(p.compare!.rows.length, 4);
  assert.ok(p.beforeAfter!.before.absPath.endsWith("before.png"));
  assert.equal(p.customScenes[0]!.after, "certs");
  assert.equal(p.bumpers.close!.kind, "video");
  assert.equal(p.bumpers.close!.duration, 2.5);
  assert.equal(p.theme!.name, "Harbor");
  assert.equal(p.theme!.transition, "slide");
  assert.equal(p.cta!.qrLogo, true);
  assert.deepEqual(p.hashtags, ["Tidewren", "Trailflask", "InsulatedBottle"]);
  assert.deepEqual(p.versions, ["short", "classic"]);
  assert.ok(r.warnings.some((w) => /real reviews/.test(w.message)), "reviews always carry a reminder");

  const short = loadProduct(pro, undefined, { version: "short" });
  assert.ok(short.ok, JSON.stringify(short.errors));
  assert.equal(short.product!.duration, 15);
  assert.equal(short.product!.version, "short");
  const classic = loadProduct(pro, undefined, { version: "classic" });
  assert.equal(classic.product!.theme, undefined, "theme: null drops the theme");
  assert.equal(classic.product!.style, "classic");
  const kept = loadProduct(pro, { duration: 30 }, { version: "short", keep: ["duration"] });
  assert.equal(kept.product!.duration, 30, "a value from the command line wins over the version");
  assert.ok(!loadProduct(pro, undefined, { version: "nope" }).ok);
});

test("v0.6 validation: bad values are errors with a path", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  const bad = (patch: Record<string, unknown>, where: RegExp) => {
    const r = validateProduct({ ...base(), ...patch }, proDir);
    assert.ok(!r.ok, `expected an error for ${JSON.stringify(patch)}`);
    assert.ok(r.errors.some((e) => where.test(e.path)), `${where}: ${JSON.stringify(r.errors)}`);
  };
  bad({ reviews: [{ text: "Good", rating: 6 }] }, /^reviews\[0\]\.rating$/);
  bad({ compare: { columns: ["A"], rows: [{ label: "x", values: ["1"] }] } }, /^compare/);
  bad({ compare: { columns: ["A", "B"], rows: [{ label: "x", values: ["1"] }] } }, /^compare\.rows\[0\]/);
  bad({ versions: [{ name: "Has Space" }] }, /^versions\[0\]\.name$/);
  const ignored = validateProduct({ ...base(), versions: [{ name: "x", brand: {} }] }, proDir);
  assert.ok(ignored.warnings.some((w) => w.path === "versions[0].brand"), "a version cannot change the brand: warned and ignored");
  bad({ bumpers: { open: { src: "assets/missing.mp4" } } }, /^bumpers\.open/);
  bad({ hashtags: ["a,b"] }, /^hashtags\[0\]$/);

  const dir = tmp();
  cpSync(proDir, dir, { recursive: true });
  const fix = (rel: string, text: string) => writeFileSync(path.join(dir, rel), text);
  fix("scenes/evil.html", `<div>{{text.a}}</div><script>alert(1)</script>`);
  let r = validateProduct({ ...base(), images: { hero: path.join(root, "examples/tidewren-bottle/assets/hero.png") }, customScenes: [{ id: "evil", file: "scenes/evil.html", text: { a: "x" } }] }, dir);
  assert.ok(r.errors.some((e) => /only <script data-opm-motion>/.test(e.message)), JSON.stringify(r.errors));
  fix("scenes/undef.html", `<div>{{text.missing}}</div>`);
  r = validateProduct({ ...base(), customScenes: [{ id: "u", file: "scenes/undef.html", text: {} }] }, dir);
  assert.ok(!r.ok, "a {{text.x}} that is not defined is an error");
  fix("themes/web.css", `@import url("https://fonts.example/x.css");`);
  fix("themes/web.json", JSON.stringify({ name: "Web", css: "web.css" }));
  r = validateProduct({ ...base(), theme: "themes/web.json" }, dir);
  assert.ok(r.errors.some((e) => /from the internet/.test(e.message)), JSON.stringify(r.errors));
  fix("themes/fast.json", JSON.stringify({ motion: { speed: 9 } }));
  r = validateProduct({ ...base(), theme: "themes/fast.json" }, dir);
  assert.ok(r.errors.some((e) => /speed/.test(e.path)), JSON.stringify(r.errors));
});

test("planner: custom scenes after a shot, bumpers keep their exact length", () => {
  const plan = planScenes({
    shots: ["brand-in", "intro", "certs", "features", "custom", "outro", "brand-out"],
    featureCount: 3,
    target: 30,
    customScenes: [{ id: "warranty", duration: 4, after: "certs" }, { id: "free", duration: 3 }],
    bumpers: { open: 2, close: 2.5 },
  });
  const ids = plan.scenes.map((s) => s.id);
  assert.deepEqual(ids.slice(0, 4), ["brand-in", "intro", "certs", "custom-warranty"]);
  assert.ok(ids.indexOf("custom-free") > ids.indexOf("features") && ids.indexOf("custom-free") < ids.indexOf("outro"));
  assert.equal(ids.at(-1), "brand-out");
  const by = (id: string) => plan.scenes.find((s) => s.id === id)!;
  assert.equal(by("brand-in").duration, 2);
  assert.equal(by("brand-out").duration, 2.5);
  assert.equal(by("custom-warranty").duration, 4);
  assert.deepEqual(timingOf(by("custom-free")), { min: 3, base: 3, max: 3 });
  assert.ok(Math.abs(plan.duration - 30) < 0.6, `duration ${plan.duration}`);

  const none = planScenes({ shots: ["brand-in", "intro", "outro", "brand-out", "custom"], featureCount: 0 });
  assert.deepEqual(none.scenes.map((s) => s.id), ["intro", "outro"], "no bumpers or custom scenes: nothing added");
});

test("generate: pro example writes every v0.6 scene, the theme, subtitles and post text", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  const r = loadProduct(pro);
  const out = tmp();
  const g = generateProject(r.product!, { outDir: path.join(out, "feed"), format: "feed" });
  const comps = readdirSync(path.join(g.dir, "compositions")).join(" ");
  for (const id of ["beforeafter", "compare", "reviews", "certs", "custom-warranty", "brand-out"]) assert.match(comps, new RegExp(`-${id}\\.html`), id);
  assert.ok(g.scenes.indexOf("custom-warranty") === g.scenes.indexOf("certs") + 1);
  const index = readFileSync(path.join(g.dir, "index.html"), "utf8");
  assert.match(index, /class="fmt-feed style-minimal has-theme"/);
  assert.match(index, /Harbor theme|harbor/i);
  const warranty = readFileSync(path.join(g.dir, "compositions", comps.split(" ").find((f) => f.includes("custom-warranty"))!), "utf8");
  assert.match(warranty, /class="scene shot-custom fmt-feed has-theme"/);
  assert.match(warranty, /2 years/);
  assert.doesNotMatch(warranty, /\{\{/);
  const outro = readFileSync(path.join(g.dir, "compositions", comps.split(" ").find((f) => f.includes("-outro"))!), "utf8");
  assert.match(outro, /class="qr-logo"/);
  const bumper = readFileSync(path.join(g.dir, "compositions", comps.split(" ").find((f) => f.includes("brand-out"))!), "utf8");
  assert.match(bumper, /<video id="brand-out-video"[^>]*data-duration="2.5"/);
  assert.ok(existsSync(path.join(g.dir, "assets", "bumper-close.mp4")));
  const srt = readFileSync(path.join(g.dir, "captions.srt"), "utf8");
  assert.match(srt, /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\nTrailflask 750 Insulated Steel Bottle/);
  assert.match(readFileSync(path.join(g.dir, "captions.vtt"), "utf8"), /^WEBVTT\n\n00:00:00\.\d{3} --> /);
  const post = readFileSync(path.join(g.dir, "post.txt"), "utf8");
  assert.match(post, /^TITLE\nTrailflask 750 Insulated Steel Bottle: Double-wall bottle for long days outdoors\n/);
  assert.match(post, /HASHTAGS\n#Tidewren #Trailflask #InsulatedBottle/);
  assert.match(post, /https:\/\/tidewren\.example\/trailflask/);
  const meta = JSON.parse(readFileSync(path.join(g.dir, "meta.json"), "utf8"));
  assert.equal(meta.theme, "Harbor");
  assert.equal(meta.version, "main");
});

test("subtitles: cues follow the scenes, in SRT and WebVTT", () => {
  const r = validateProduct({ name: "Lamp", tagline: "Warm light", images: { hero: path.join(root, "examples/tidewren-bottle/assets/hero.png") }, features: ["Dimmable", "USB-C"], hashtags: ["Lamp"] }, root);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const cues = buildCues(r.product!, [
    { id: "intro", shot: "intro", duration: 3 },
    { id: "features", shot: "features", duration: 4 },
    { id: "outro", shot: "outro", duration: 3 },
  ]);
  assert.ok(cues.length >= 2);
  assert.equal(cues[0]!.start, 0);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i]!.start >= cues[i - 1]!.end - 1e-9, "no overlap");
  assert.match(toSrt(cues), /^1\n00:00:00,000 --> 00:00:0[0-3],\d{3}\nLamp/);
  assert.match(toVtt(cues), /^WEBVTT\n\n00:00:00\.000 --> /);
  assert.match(toSrt(cues), /Dimmable/);
  assert.match(postText(r.product!), /HASHTAGS\n#Lamp\n/);
});

test("QR code with a logo: error correction H still decodes with the middle covered", () => {
  const url = "https://tidewren.example/trailflask-750?utm_source=video";
  const m = qrMatrix(url, "H");
  const n = m.length;
  const q = 4;
  const scale = 8;
  const size = (n + 2 * q) * scale;
  const px = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (m[r]![c])
        for (let y = 0; y < scale; y++)
          for (let x = 0; x < scale; x++) {
            const i = (((r + q) * scale + y) * size + (c + q) * scale + x) * 4;
            px[i] = px[i + 1] = px[i + 2] = 0;
          }
  // The logo box in the outro: 24% of the tile, centered, white.
  const box = Math.round(size * 0.24);
  const from = Math.round((size - box) / 2);
  for (let y = from; y < from + box; y++) for (let x = from; x < from + box; x++) {
    const i = (y * size + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = 255;
  }
  const code = jsQR(px, size, size);
  assert.equal(code?.data, url);
});

test("4:5 above 1080p: only the top composition grows, scenes keep their layout", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  const r = loadProduct(pro);
  const out = tmp();
  const g = generateProject(r.product!, { outDir: path.join(out, "feed"), format: "feed" });
  const dest = path.join(out, "feed-4k");
  scaledFeedCopy(g.dir, dest, FEED_SCALE["feed-4k"]!);
  const html = readFileSync(path.join(dest, "index.html"), "utf8");
  assert.match(html, /<div id="root"[^>]*data-width="2160" data-height="2700"/);
  assert.match(html, /content="width=2160, height=2700"/);
  assert.match(html, /#root \{ transform: scale\(2\); transform-origin: 0 0; \}/);
  assert.doesNotMatch(html.replace(/<div id="root"[^>]*>/, ""), /data-width="2160"/, "scene mounts stay 1080x1350");
  assert.equal(readFileSync(path.join(g.dir, "index.html"), "utf8").includes("scale(2)"), false, "the original is not touched");
  const sq = generateProject(r.product!, { outDir: path.join(out, "square"), format: "square" });
  assert.throws(() => scaledFeedCopy(sq.dir, path.join(out, "sq-4k"), FEED_SCALE["feed-4k"]!), /not a 4:5/);
});

test("--changed-only fingerprint: changes with a file, an option or the tool version", () => {
  const dir = tmp();
  const f = path.join(dir, "hero.png");
  writeFileSync(f, "a");
  const prod = [{ name: "x", images: { hero: { absPath: f } } }];
  const a = fingerprint(prod, { format: "all" }, "0.6.0");
  assert.equal(fingerprint(prod, { format: "all" }, "0.6.0"), a);
  assert.notEqual(fingerprint(prod, { format: "portrait" }, "0.6.0"), a);
  assert.notEqual(fingerprint(prod, { format: "all" }, "0.6.1"), a);
  writeFileSync(f, "ab");
  utimesSync(f, new Date(), new Date(Date.now() + 5000));
  assert.notEqual(fingerprint(prod, { format: "all" }, "0.6.0"), a);
});

test("batch --changed-only skips products that did not change", () => {
  const src = tmp();
  for (const n of ["a", "b"]) {
    mkdirSync(path.join(src, n));
    writeFileSync(path.join(src, n, "product.json"), JSON.stringify({ name: `Product ${n}`, images: { hero: path.join(root, "examples/tidewren-bottle/assets/hero.png") }, features: ["One", "Two"] }));
  }
  const out = path.join(tmp(), "out");
  let r = opm("batch", src, "--out", out, "--generate-only", "--changed-only", "--format", "square");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  r = opm("batch", src, "--out", out, "--generate-only", "--changed-only", "--format", "square");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  let rep = JSON.parse(readFileSync(path.join(out, "batch-report.json"), "utf8"));
  assert.deepEqual(rep.products.map((p: { unchanged?: boolean }) => !!p.unchanged), [true, true]);
  writeFileSync(path.join(src, "b", "product.json"), JSON.stringify({ name: "Product b2", images: { hero: path.join(root, "examples/tidewren-bottle/assets/hero.png") }, features: ["One", "Two"] }));
  r = opm("batch", src, "--out", out, "--generate-only", "--changed-only", "--format", "square");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  rep = JSON.parse(readFileSync(path.join(out, "batch-report.json"), "utf8"));
  assert.deepEqual(rep.products.map((p: { unchanged?: boolean }) => !!p.unchanged), [true, false]);
});

test("generate --versions writes one folder per version and language", { skip: !hasFfmpeg && "needs ffprobe" }, () => {
  const out = tmp();
  const r = opm("generate", pro, "--out", out, "--format", "square", "--lang", "all", "--versions", "main,short");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const v of ["main", "short"]) for (const l of ["en", "zh-CN"]) assert.ok(existsSync(path.join(out, v, l, "meta.json")), `${v}/${l}`);
  const short = JSON.parse(readFileSync(path.join(out, "short", "en", "meta.json"), "utf8"));
  assert.equal(short.version, "short");
  assert.ok(short.duration < 20, `short is ${short.duration} s`);
  assert.equal(opm("generate", pro, "--out", tmp(), "--versions", "nope").status, 1);
});

test("quality check: finds black picture, loud sound and platform limits", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const dir = tmp();
  const bad = path.join(dir, "bad.mp4");
  const mk = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:d=3:r=30", "-f", "lavfi", "-i", "sine=f=440:d=3:sample_rate=48000", "-filter_complex", "[1:a]volume=24dB[a]", "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", bad]);
  assert.equal(mk.status, 0, String(mk.stderr));
  const r = qcVideo(bad, ["facebook"]);
  assert.equal(r.ok, false);
  const ids = r.findings.map((f) => f.id);
  assert.ok(ids.includes("black"), ids.join(","));
  assert.ok(ids.includes("first-frame"), ids.join(","));
  assert.ok(ids.includes("loud") || ids.includes("clipping"), ids.join(","));

  const good = path.join(dir, "good.mp4");
  const mk2 = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x240:d=3:r=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", good]);
  assert.equal(mk2.status, 0, String(mk2.stderr));
  const g = qcVideo(good, ["tiktok", "youtube-shorts"]);
  assert.equal(g.ok, true, JSON.stringify(g.findings));
  assert.deepEqual(g.findings.map((f) => f.id), ["no-sound"]);
  assert.equal(g.width, 320);
});
