import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v12-home-"));
const { motionCenter, trackSubject } = await import("../../src/framing.ts");
const fx = await import("../../src/footage.ts");
const { shotlist, templateShots } = await import("../../src/shotlist.ts");
const { platformText, PACK_PLATFORMS } = await import("../../src/pack.ts");
const { duckWindows } = await import("../../src/voice.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v12-"));

/** A noisy w×h RGB frame (a busy scene) with a bright block at (bx, by). */
function frame(w: number, h: number, bx: number, by: number, seed: number): Uint8Array {
  const f = new Uint8Array(w * h * 3);
  let r = seed;
  for (let i = 0; i < w * h; i++) {
    r = (r * 1103515245 + 12345) & 0x7fffffff;
    const v = 60 + ((i * 37) % 120) + (r % 5);
    f[i * 3] = v;
    f[i * 3 + 1] = (v * 7) % 200;
    f[i * 3 + 2] = (v * 13) % 220;
  }
  for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) for (let c = 0; c < 3; c++) f[(y * w + x) * 3 + c] = 250;
  return f;
}

test("framing: in a busy scene the crop follows what moves", () => {
  const w = 96, h = 54;
  const a = frame(w, h, 70, 20, 1);
  const b = frame(w, h, 74, 22, 1);
  const c = motionCenter(a, b, w, h)!;
  assert.ok(c.x > 0.7 && c.x < 0.85, JSON.stringify(c));
  assert.ok(c.y > 0.35 && c.y < 0.6, JSON.stringify(c));
  assert.equal(motionCenter(a, a, w, h), undefined, "nothing moves");
});

test("framing: a person crossing a busy frame is followed when cropping to 9:16", needsFfmpeg, () => {
  const f = path.join(tmp(), "busy.mp4");
  // a busy but still backdrop (one frame of a test pattern) with a white box moving on the right side
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:d=3:r=25,trim=end_frame=1,loop=loop=-1:size=1,setpts=N/25/TB,trim=duration=3", "-f", "lavfi", "-i", "color=white:s=60x120:d=3:r=25", "-filter_complex", "[0][1]overlay=x='460+20*sin(t*3)':y=120", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", f], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const p = trackSubject(f, 640, 360);
  assert.ok(p && p.length > 4);
  const mid = p![Math.floor(p!.length / 2)]!;
  assert.ok(mid.x > 0.6, `x ${mid.x}`);
});

const shot = (id: string, score: number, ai?: Record<string, unknown>, start = 0) =>
  ({ id, source: `${id}.mp4`, absPath: `/x/${id}.mp4`, start, end: start + 4, tech: { score: 1, flags: [], blur: 1, brightness: 120, motion: 1 }, frames: [], score, keep: { start, length: 4 }, ...(ai ? { ai: { description: "", product: 1, feature: null, quality: 8, defects: [], keepFrom: 0, keepTo: 1, ...ai } } : {}) }) as never;

test("story order: the strongest hook first, then wide to close", () => {
  const order = fx.storyOrder([shot("close", 0.9, { scale: "close", hook: 0.2 }), shot("wide", 0.7, { scale: "wide", hook: 0.3 }), shot("arm", 0.8, { scale: "medium", hook: 0.95 }), shot("people", 0.6, { scale: "medium", hook: 0.1 })]).map((s: { id: string }) => s.id);
  assert.deepEqual(order, ["arm", "wide", "people", "close"]);
  const plain = fx.storyOrder([shot("b", 0.5), shot("a", 0.9), shot("c", 0.6)]).map((s: { id: string }) => s.id);
  assert.deepEqual(plain, ["a", "b", "c"], "without the model: best first, the rest as filmed");
  assert.equal(fx.cleanReview({ scale: "huge", hook: 4 }, 0).hook, 1);
  assert.equal(fx.cleanReview({ scale: "huge" }, 0).scale, undefined);
});

test("prompts: a prompts file from Excel or a text editor names each clip's prompt", () => {
  const p = fx.parsePrompts('\uFEFFfile,prompt\nshot-01-wide,"Wide view, steady dolly"\nshot-02.mp4\tA robot arm sorts parts\n# note\n"a, b.mp4","He said ""hi"""\n');
  assert.equal(p.get("shot-01-wide"), "Wide view, steady dolly");
  assert.equal(p.get("shot-02.mp4"), "A robot arm sorts parts");
  assert.equal(p.get("a, b.mp4"), 'He said "hi"');
  assert.equal(p.has("file"), false);
  const dir = tmp();
  writeFileSync(path.join(dir, "prompts.csv"), "shot-01-wide,Wide view\n");
  const m = fx.footagePrompts(dir, ["shot-01-wide.mp4", "other.mp4"]);
  assert.equal(m.get("shot-01-wide.mp4"), "Wide view");
  assert.equal(m.size, 1);
  assert.ok(/does not match the prompt/.test("does not match the prompt: no robot") && fx.rankShot({ start: 0, end: 4, tech: { score: 1, flags: [], blur: 1, brightness: 120, motion: 1 }, ai: { description: "", product: 1, feature: null, quality: 8, defects: ["does not match the prompt: no robot"], keepFrom: 0, keepTo: 1 } } as never).rejected);
});

test("shot list: a plan from hook to close with a file name and prompt each, and prompts.csv to match", async () => {
  const t = templateShots("Robotics expo", ["Arm picks 30 parts a minute"], 6, "en");
  assert.equal(t.length, 6);
  assert.equal(t[0]!.scale, "medium");
  assert.equal(t[1]!.scale, "wide");
  assert.match(t[2]!.prompt, /Arm picks 30 parts a minute/);
  assert.equal(t[t.length - 1]!.purpose, "Closing view");
  const dir = tmp();
  const r = await shotlist({ theme: "机器人展会现场速递", engine: "none", out: dir });
  assert.match(r.shots[0]!.prompt, /^主题：机器人展会现场速递/);
  const csv = readFileSync(path.join(dir, "prompts.csv"), "utf8");
  const back = fx.parsePrompts(csv);
  assert.equal(back.get(r.shots[0]!.file), r.shots[0]!.prompt);
  assert.match(readFileSync(path.join(dir, "shotlist.md"), "utf8"), /opm recap/);
});

test("pack: LinkedIn gets a caption with hashtags and takes every format", () => {
  assert.deepEqual(PACK_PLATFORMS.linkedin!.formats, ["landscape", "square", "feed", "portrait"]);
  const t = platformText({ name: "机器人展会速递", tagline: "现场直击", language: "zh-CN", features: [], specs: [], hashtags: ["机器人", "automation"], cta: { headline: "关注我们" } }, "linkedin");
  assert.match(t.caption, /^机器人展会速递: 现场直击/);
  assert.match(t.caption, /#机器人 #automation/);
});

test("music goes down under clips with their own sound, as under the voice", () => {
  assert.deepEqual(duckWindows([{ start: 0, end: 2 }, { start: 2.5, end: 4 }, { start: 8, end: 9 }]), [[0, 4], [8, 9]]);
});

test("speech language: true means the product's language, a code the one spoken", needsFfmpeg, async () => {
  const { loadProduct } = await import("../../src/schema.ts");
  const dir = tmp();
  mkdirSync(path.join(dir, "a"));
  const clip = path.join(dir, "a", "talk.mp4");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:d=3:r=25", "-f", "lavfi", "-i", "sine=f=440:d=3", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-c:a", "aac", clip], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=1200x1200", "-frames:v", "1", path.join(dir, "a", "hero.jpg")]);
  const write = (speech: unknown) => {
    const f = path.join(dir, "product.json");
    writeFileSync(f, JSON.stringify({ name: "T", language: "en", images: { hero: "a/hero.jpg" }, clips: [{ src: "a/talk.mp4", sound: true, speech }] }));
    return loadProduct(f);
  };
  assert.equal(write(true).product!.clips[0]!.speech, "en");
  assert.equal(write("zh-CN").product!.clips[0]!.speech, "zh-CN");
  assert.equal(write(false).product!.clips[0]!.speech, undefined);
  assert.ok(!write("klingon").ok);
});
