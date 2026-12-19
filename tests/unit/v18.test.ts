import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v18-home-"));
const { addShortVersions } = await import("../../src/shorts.ts");
const { findReactions, pickReactions, RATE } = await import("../../src/reactions.ts");
const { alignWords } = await import("../../src/speech.ts");
const { timedWords } = await import("../../src/captions.ts");
const { planCutaways, CUTAWAY_SECONDS } = await import("../../src/clips.ts");
const { framingPreview } = await import("../../src/framingpreview.ts");
const { studioHtml } = await import("../../src/studio.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v18-"));

/** Speech-like sound with applause from 20 to 25 s at the same level as the talk (a broadcast or phone recording). */
function evenApplause(): Float32Array {
  const n = RATE * 40;
  const s = new Float32Array(n);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const env = Math.max(0, Math.sin(2 * Math.PI * 4 * t)) ** 2;
    const talk = 0.2 * env * (Math.sin(2 * Math.PI * 140 * t) + 0.5 * Math.sin(2 * Math.PI * 280 * t));
    s[i] = t > 20 && t < 25 ? 0.08 * rnd() : talk + 0.002 * rnd();
  }
  return s;
}

test("reactions: applause no louder than the talk is found by being steady and noisy", () => {
  const r = findReactions(evenApplause());
  assert.equal(r.length, 1);
  assert.ok(Math.abs(r[0]!.start - 20) <= 0.6 && Math.abs(r[0]!.end - 25) <= 0.6, JSON.stringify(r[0]));
  assert.ok(r[0]!.lift < 6, "not louder than the talk by much");
});

test("shorts: one version per clip; earlier shorts are replaced, other versions kept", () => {
  const raw: Record<string, unknown> = { versions: [{ name: "teaser", keepClips: [1] }, { name: "short-1", keepClips: [9] }] };
  assert.deepEqual(addShortVersions(raw, [2, 3]), ["short-1", "short-2"]);
  assert.deepEqual(raw.versions, [
    { name: "teaser", keepClips: [1] },
    { name: "short-1", layout: "footage", shots: ["intro", "clips", "outro"], keepClips: [2] },
    { name: "short-2", layout: "footage", shots: ["intro", "clips", "outro"], keepClips: [3] },
  ]);
});

test("opm reactions --shorts: a short per moment, and running it again adds nothing twice", needsFfmpeg, () => {
  const dir = tmp();
  const s = evenApplause();
  const pcm = Buffer.alloc(s.length * 2);
  for (let i = 0; i < s.length; i++) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s[i]! * 32767))), i * 2);
  writeFileSync(path.join(dir, "talk.raw"), pcm);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=s=320x180:r=10:d=40", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", path.join(dir, "talk.raw"), "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", path.join(dir, "talk.mp4")]);
  const product = path.join(dir, "product.json");
  writeFileSync(product, JSON.stringify({ name: "Demo", clips: [{ src: "other.mp4" }] }));
  for (let k = 0; k < 2; k++) pickReactions([path.join(dir, "talk.mp4")], { write: product, shorts: true, log: () => {} });
  const p = JSON.parse(readFileSync(product, "utf8"));
  assert.equal(p.clips.length, 2);
  assert.equal(p.versions.length, 1);
  assert.deepEqual({ ...p.versions[0], hook: undefined }, { name: "short-1", layout: "footage", shots: ["intro", "clips", "outro"], keepClips: [2], hook: undefined });
  assert.equal(p.versions[0].hook.src, "talk.mp4", "a reaction's short opens on the applause");
});

test("word times: the recognizer's timed tokens line up with the caption words", () => {
  const tokens = ["▁OUR", " NEW", " RO", "BOT", " ARM"].map((t) => t.replace("▁", " "));
  assert.deepEqual(alignWords("Our new robot arm.", tokens, [1, 1.3, 1.6, 1.8, 2.1], "en"), [1, 1.3, 1.6, 2.1]);
  assert.deepEqual(alignWords("机械臂很稳。", ["机", "械", "臂", "很", "稳"], [0.5, 0.7, 0.9, 1.2, 1.4], "zh-CN").at(0), 0.5);
  assert.equal(alignWords("It lifts 20 kilos", [" IT", " LIFTS", " TWENTY", " KILOS"], [0, 0.2, 0.5, 0.9], "en"), undefined, "the text says 20, the model said twenty");
});

test("word times: each word lights when it is said; without times they are spread by length", () => {
  const w = timedWords("Our new robot arm.", [1, 1.3, 1.6, 2.1], 1, 2.6, "en");
  assert.deepEqual(w.map((x) => [x.start, x.end]), [[1, 1.3], [1.3, 1.6], [1.6, 2.1], [2.1, 2.6]]);
  const spread = timedWords("Our new robot arm.", [1, 1.3], 1, 2.6, "en");
  assert.equal(spread.length, 4);
  assert.equal(spread[0]!.start, 1);
  assert.notEqual(spread[1]!.start, 1.3);
});

test("cutaways: none in short clips; spread out, clear of the first and last seconds, photos in turn", () => {
  assert.deepEqual(planCutaways(7.5, ["a.jpg"]), []);
  assert.deepEqual(planCutaways(20, []), []);
  const c = planCutaways(25, ["a.jpg", "b.jpg"]);
  assert.equal(c.length, 3);
  assert.deepEqual(c.map((x) => x.src), ["a.jpg", "b.jpg", "a.jpg"]);
  for (const x of c) {
    assert.equal(x.duration, CUTAWAY_SECONDS);
    assert.ok(x.at >= 2.5 && x.at + x.duration <= 25 - 2, JSON.stringify(x));
  }
  assert.ok(c[1]!.at - c[0]!.at > CUTAWAY_SECONDS);
});

test("studio: a crop preview per clip, in both languages", () => {
  const html = studioHtml("t");
  assert.match(html, /\/api\/framing/);
  assert.match(html, /预览裁剪/);
  assert.match(html, /Preview crop/);
});

test("crop preview: a set point or the middle, the parts tightening keeps, and the punch-in", needsFfmpeg, () => {
  const dir = tmp();
  const f = path.join(dir, "c.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=s=640x360:r=10:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", f]);
  const point = framingPreview(f, { framing: { x: 0.2, y: 0.3 } });
  assert.ok(!("error" in point));
  if ("error" in point) return;
  assert.equal(point.method, "point");
  assert.deepEqual(point.path, [{ t: 0, x: 0.2, y: 0.3 }]);
  assert.equal(point.width, 640);
  const tight = framingPreview(f, { sound: true, transcript: [{ start: 0.2, end: 1.5, text: "One." }, { start: 3.5, end: 5, text: "Two." }] });
  assert.ok(!("error" in tight) && tight.spans?.length === 2 && tight.punchIn > 1);
  const plain = framingPreview(f, { punchIn: false });
  assert.ok(!("error" in plain) && plain.method === "center" && plain.punchIn === 1);
});
