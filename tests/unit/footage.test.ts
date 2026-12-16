import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const home = mkdtempSync(path.join(tmpdir(), "opm-footage-home-"));
process.env.OPM_HOME = home;

const fx = await import("../../src/footage.ts");
const { validateProduct } = await import("../../src/schema.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-footage-"));
const cli = path.join(root, "dist/cli.js");

function ffmpeg(args: string[]) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

/** A product folder (the bottle example) with five test clips under footage/. */
function setup() {
  const dir = tmp();
  cpSync(path.join(root, "examples/tidewren-bottle"), dir, { recursive: true });
  const f = path.join(dir, "footage");
  mkdirSync(f);
  const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:d=4:r=30", ...enc, path.join(f, "a-sharp.mp4")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:d=4:r=30", "-vf", "gblur=sigma=6", ...enc, path.join(f, "b-soft.mp4")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:d=4:r=30", "-vf", "eq=brightness=-0.4", ...enc, path.join(f, "c-dark.mp4")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:d=3:r=30", "-f", "lavfi", "-i", "smptebars=s=640x360:d=3:r=30", "-f", "lavfi", "-i", "testsrc2=s=640x360:d=1:r=30", "-filter_complex", "[0][1][2]concat=n=3:v=1[v]", "-map", "[v]", ...enc, path.join(f, "d-cuts.mp4")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=360x640:d=5:r=30", ...enc, path.join(f, "e-tall.mp4")]);
  return { dir, footage: f, product: path.join(dir, "product.json") };
}

test("footage: shots are split at cuts, pieces under 1.5 s are left out", () => {
  assert.deepEqual(fx.splitShots(10, [3, 4, 9.2]), [[0, 3], [4, 9.2]]);
  assert.deepEqual(fx.splitShots(6, []), [[0, 6]]);
  assert.deepEqual(fx.parseCuts("[scdet] lavfi.scd.score: 28, lavfi.scd.time: 3\nlavfi.scd.time=3\nlavfi.scd.time: 5.5"), [3, 5.5]);
});

test("footage: the model's answer is cleaned (numbers clamped, a wrong selling point dropped)", () => {
  const r = fx.cleanReview({ description: "Bottle on a desk", product: 3, feature: 7, quality: 14, defects: ["", "flicker"], keepFrom: 0.5, keepTo: 0.52 }, 4);
  assert.equal(r.product, 1);
  assert.equal(r.quality, 10);
  assert.equal(r.feature, null);
  assert.deepEqual(r.defects, ["flicker"]);
  assert.deepEqual([r.keepFrom, r.keepTo], [0, 1], "a part too small to use falls back to the whole shot");
  assert.equal(fx.cleanReview({ feature: 2 }, 4).feature, 2);
});

test("footage: warped hands or a low rating set a shot aside; the part to keep follows the model, at most 8 s", () => {
  const tech = { blur: 5, brightness: 120, motion: 2, jump: 3, flags: [], score: 1 };
  const ai = { description: "", product: 0.9, feature: 0, quality: 8, defects: [], keepFrom: 0, keepTo: 0.5 };
  const ok = fx.rankShot({ start: 2, end: 12, tech, ai });
  assert.equal(ok.rejected, undefined);
  assert.equal(ok.keep.start, 2.2);
  assert.ok(Math.abs(ok.keep.length - 4.8) < 0.02);
  assert.match(fx.rankShot({ start: 0, end: 6, tech, ai: { ...ai, defects: ["extra finger on the left hand"] } }).rejected ?? "", /flaw/);
  assert.match(fx.rankShot({ start: 0, end: 6, tech, ai: { ...ai, quality: 3 } }).rejected ?? "", /3\/10/);
  assert.match(fx.rankShot({ start: 0, end: 6, tech, ai: { ...ai, product: 0.1 } }).rejected ?? "", /hardly/);
  const long = fx.rankShot({ start: 0, end: 20, tech, ai: { ...ai, keepTo: 1 } });
  assert.ok(long.keep.length <= 8);
  assert.ok(Math.abs(long.keep.start - 6) < 0.01, "the middle of the good part");
});

test("footage: one shot per selling point first, in their order, at most two from one file", () => {
  const mk = (id: string, source: string, score: number, feature: number | null) =>
    ({ id, source, score, ai: { feature }, start: 0, end: 4, keep: { start: 0, length: 4 } }) as never;
  const shots = [mk("a", "1.mp4", 0.9, 2), mk("b", "1.mp4", 0.95, null), mk("c", "1.mp4", 0.8, 0), mk("d", "2.mp4", 0.7, 0), mk("e", "3.mp4", 0.6, null), mk("f", "2.mp4", 0.85, 1)];
  const chosen = fx.chooseShots(shots, { max: 4 }).map((s: { id: string }) => s.id);
  // points 0, 1, 2 first (c, f, a), then the best left that is not a third from 1.mp4 (d);
  // shown in selling-point order, so the two shots of point 0 stand together
  assert.deepEqual(chosen, ["c", "d", "f", "a"]);
});

test("footage: picture checks find soft and dark shots, and --engine none chooses from the clean ones and writes clips", needsFfmpeg, async () => {
  const s = setup();
  const r = await fx.reviewFootage(s.footage, { product: s.product, engine: "none", write: true, layout: "lead", log: () => {} });
  const ids = r.shots.map((x) => x.id);
  assert.deepEqual(ids, ["a-sharp#1", "b-soft#1", "c-dark#1", "d-cuts#1", "d-cuts#2", "e-tall#1"], "the 1 s piece after the second cut is left out");
  const by = (id: string) => r.shots.find((x) => x.id === id)!;
  assert.ok(by("b-soft#1").tech.flags.some((f) => /soft/.test(f)));
  assert.ok(by("c-dark#1").tech.flags.includes("dark"));
  assert.ok(by("d-cuts#2").tech.flags.includes("still picture"));
  assert.deepEqual(by("a-sharp#1").tech.flags, []);
  assert.ok(by("b-soft#1").rejected && by("c-dark#1").rejected);
  assert.ok(r.chosen.includes("a-sharp#1") && r.chosen.includes("e-tall#1"));
  assert.ok(!r.chosen.includes("b-soft#1") && !r.chosen.includes("c-dark#1"));
  const out = path.join(s.footage, "opm-footage");
  for (const f of ["footage-report.md", "footage-report.json", "footage-sheet.jpg"]) assert.ok(existsSync(path.join(out, f)), f);
  assert.ok(existsSync(`${s.product}.footage-backup`));
  const raw = JSON.parse(readFileSync(s.product, "utf8"));
  assert.deepEqual(raw.shots, ["intro", "clips", "outro"]);
  assert.equal(raw.layout, "footage");
  assert.equal(raw.clips.length, r.chosen.length);
  assert.equal(raw.clips[0].src.startsWith("footage/"), true);
  assert.ok(raw.clips.every((c: { caption?: string }) => c.caption === undefined), "no caption without a model's match to a selling point");
  const v = validateProduct(raw, s.dir);
  assert.deepEqual(v.errors, []);
  assert.equal(v.product!.clips.length, r.chosen.length);
});

test("footage: a vision model on an OpenAI-compatible server gets three frames per shot; its matches become captions", needsFfmpeg, async () => {
  const s = setup();
  let calls = 0;
  let images = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      calls++;
      const j = JSON.parse(body);
      const content = j.messages[1].content as { type: string }[];
      images += content.filter((c) => c.type === "image_url").length;
      assert.match(j.messages[0].content, /Double-wall vacuum insulation/);
      // the third call (alphabetical: c-dark) gets a warped-hand flaw; the rest match point 0 or none
      const n = calls;
      const answer = { description: `shot ${n}`, product: 0.9, feature: n % 2 ? 0 : null, quality: 8, defects: n === 3 ? ["warped hand"] : [], keepFrom: 0, keepTo: 1 };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const port = (server.address() as { port: number }).port;
  try {
    const r = await fx.reviewFootage(s.footage, { product: s.product, engine: "openai", model: "test-vision", url: `http://127.0.0.1:${port}/v1/chat/completions`, jobs: 1, max: 3, write: true, log: () => {} });
    assert.equal(calls, 6);
    assert.equal(images, 18);
    assert.equal(r.engine, "test-vision");
    assert.ok(r.shots.every((x) => x.ai));
    assert.equal(r.chosen.length, 3);
    const raw = JSON.parse(readFileSync(s.product, "utf8"));
    assert.equal(raw.clips[0].caption, "Double-wall vacuum insulation", "the selling point's own words");
    assert.equal(raw.shots, undefined, "layout mix keeps the product's shots");
    const md = readFileSync(path.join(s.footage, "opm-footage", "footage-report.md"), "utf8");
    assert.match(md, /warped hand/);
  } finally {
    server.close();
  }
});

test("footage: the CLI refuses --write without a product and runs with --engine none", needsFfmpeg, () => {
  const s = setup();
  const bad = spawnSync(process.execPath, [cli, "footage", s.footage, "--write"], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--product/);
  const ok = spawnSync(process.execPath, [cli, "footage", s.footage, "--engine", "none", "--max", "2"], { encoding: "utf8", env: { ...process.env, OPM_HOME: home } });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /2 chosen/);
});

test('layout "footage": clip scenes run their footage length; opener and closer show the picture full frame', needsFfmpeg, async () => {
  const { planScenes } = await import("../../src/plan.ts");
  const { generateProject } = await import("../../src/project.ts");
  const plain = planScenes({ shots: ["intro", "clips", "outro"], featureCount: 0, clipLengths: [7.3, 3] });
  const full = planScenes({ shots: ["intro", "clips", "outro"], featureCount: 0, clipLengths: [7.3, 3], clipsFull: true });
  assert.deepEqual(plain.scenes.filter((s) => s.shot === "clips").map((s) => s.duration), [4.5, 3]);
  assert.deepEqual(full.scenes.filter((s) => s.shot === "clips").map((s) => s.duration), [7.3, 3]);

  const bad = validateProduct({ name: "X", images: { hero: "assets/hero.png" }, layout: "poster" }, path.join(root, "examples/tidewren-bottle"));
  assert.ok(bad.errors.some((e) => e.path === "layout"));

  const s = setup();
  await fx.reviewFootage(s.footage, { product: s.product, engine: "none", write: true, layout: "lead", max: 2, log: () => {} });
  const v = validateProduct(JSON.parse(readFileSync(s.product, "utf8")), s.dir);
  assert.deepEqual(v.errors, []);
  assert.equal(v.product!.layout, "footage");
  for (const format of ["portrait", "landscape"] as const) {
    const out = path.join(tmp(), format);
    generateProject(v.product!, { outDir: out, format });
    const comp = (name: string) => readFileSync(path.join(out, "compositions", readdirSync(path.join(out, "compositions")).find((f) => f.endsWith(`-${name}.html`))!), "utf8");
    const intro = comp("intro");
    const outro = comp("outro");
    for (const html of [intro, outro]) {
      assert.match(html, /class="bleed-img"/);
      assert.doesNotMatch(html, /class="halo"/, "no product card circle");
    }
    assert.match(intro, /bleed-title/);
  }
  const card = path.join(tmp(), "card");
  generateProject({ ...v.product!, layout: undefined }, { outDir: card, format: "portrait" });
  assert.match(readFileSync(path.join(card, "compositions", "01-intro.html"), "utf8"), /class="halo"/, "the product layout keeps its card");
});

test("footage: shake is jitter around the camera's average motion, so a steady pan is not shake", () => {
  const trf = ["VID.STAB 1", "Frame 1 (List 2 [(LM 4 0 10 10 32 1 0),(LM 6 0 20 20 32 1 0)])", "Frame 2 (List 1 [(LM -3 2 10 10 32 1 0)])", "Frame 3 (List 0 [])"].join("\n");
  assert.deepEqual(fx.parseTransforms(trf), [[5, 0], [-3, 2], [0, 0]]);
  const pan = fx.jitter(Array.from({ length: 60 }, () => [5, 0] as [number, number]), 30);
  assert.ok(Math.max(...pan) < 0.01);
  const shaky = fx.jitter(Array.from({ length: 60 }, (_, i) => [i % 2 ? 12 : -12, 0] as [number, number]), 30);
  assert.ok(shaky.slice(5, 55).every((j) => j > 8));
});

test("footage: the longest steady stretch of a shaky shot is kept", () => {
  const fps = 30;
  // 2 s steady, then 2 s of shake
  const trace = { fps, jitter: Array.from({ length: 120 }, (_, i) => (i < 60 ? 0.3 : 9)) };
  const r = fx.shakeOf(trace, 0, 4);
  assert.ok(r.steady && r.steady[0] === 0 && r.steady[1] >= 1.7 && r.steady[1] <= 2.3, JSON.stringify(r));
  const shaky = fx.shakeOf({ fps, jitter: Array(120).fill(9) }, 0, 4);
  assert.equal(shaky.steady, undefined);
  assert.ok(shaky.shake > 4);
  const t = fx.techCheck([{ t: 0, blur: 3, y: 120, ydif: 2 }, { t: 2, blur: 3, y: 120, ydif: 2 }], 0, 4, shaky);
  assert.ok(t.flags.some((f: string) => /shaky/.test(f)));
  assert.ok(t.score < 0.6);
});

test("footage: a shaky clip is found from its picture", { skip: (!hasFfmpeg && "ffmpeg not installed") || (hasFfmpeg && !fx.hasVidstab() && "ffmpeg without vidstabdetect") }, () => {
  const dir = tmp();
  const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
  const steady = path.join(dir, "steady.mp4");
  const shaky = path.join(dir, "shaky.mp4");
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=800x500:d=3:r=30", "-vf", "crop=640:360:80:70", ...enc, steady]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=800x500:d=3:r=30", "-vf", "crop=640:360:'80+70*(random(1)-0.5)':'70+60*(random(2)-0.5)'", ...enc, shaky]);
  const a = fx.shakeTrace(steady, dir)!;
  const b = fx.shakeTrace(shaky, dir)!;
  assert.ok(fx.shakeOf(a, 0, 3).shake < 1, JSON.stringify(fx.shakeOf(a, 0, 3)));
  assert.ok(fx.shakeOf(b, 0, 3).shake > 4, JSON.stringify(fx.shakeOf(b, 0, 3)));
});
