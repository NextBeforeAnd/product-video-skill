import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v17-home-"));
const { punchIn, prepareClip, PUNCH_IN } = await import("../../src/clips.ts");
const { pickFaces, faceReady, trackFace } = await import("../../src/face.ts");
const { findReactions, reactionClip, pickReactions, RATE } = await import("../../src/reactions.ts");
const { markReactions, scoreQuote } = await import("../../src/quotes.ts");
const { addonStatus } = await import("../../src/addons.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v17-"));

/** 40 s of speech-like sound (a voice rising and falling four times a second) with applause from 20 to 25 s. */
function talkWithApplause(): Float32Array {
  const n = RATE * 40;
  const s = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const env = Math.max(0, Math.sin(2 * Math.PI * 4 * t)) ** 2 * (Math.floor(t) % 3 !== 2 ? 1 : 0.05);
    let v = 0.1 * env * (Math.sin(2 * Math.PI * 140 * t) + 0.5 * Math.sin(2 * Math.PI * 280 * t) + 0.3 * Math.sin(2 * Math.PI * 420 * t));
    if (t > 20 && t < 25) v += 0.35 * rnd();
    if (t > 32 && t < 32.8) v += 0.35 * rnd(); // a cough: too short to be a reaction
    s[i] = v + 0.002 * rnd();
  }
  return s;
}

test("punch-in: every other part of a tightened clip is closer, toward the framing point; off with punchIn false", () => {
  assert.doesNotMatch(punchIn({}, 0), /crop/);
  assert.match(punchIn({}, 1), new RegExp(`scale=iw\\*${PUNCH_IN}:ih\\*${PUNCH_IN},crop=`));
  assert.match(punchIn({}, 1), /\(iw-ow\)\*0\.5:\(ih-oh\)\*0\.4/);
  assert.match(punchIn({ framing: { x: 0.2, y: 0.7 } }, 3), /\(iw-ow\)\*0\.2:\(ih-oh\)\*0\.7/);
  assert.doesNotMatch(punchIn({ punchIn: false }, 1), /crop/);
  for (const k of [0, 1]) assert.match(punchIn({}, k), /^scale=trunc\(iw\/2\)\*2:trunc\(ih\/2\)\*2,setsar=1/);
});

test("punch-in: the parts join into one clip of the frame size and the spans' length", needsFfmpeg, () => {
  const dir = tmp();
  const src = path.join(dir, "talk.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=638x358:r=30:d=6", "-f", "lavfi", "-i", "sine=d=6", "-shortest", "-pix_fmt", "yuv420p", src]);
  const clip = { absPath: src, input: "talk.mp4", start: 0, length: 4, sound: true, spans: [{ start: 0, end: 1.5 }, { start: 2, end: 3 }, { start: 4, end: 5.5 }] };
  prepareClip(clip as never, dir, "out");
  const p = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path.join(dir, "out.mp4")], { encoding: "utf8" });
  const j = JSON.parse(p.stdout);
  assert.equal(j.streams[0].width, 638);
  assert.equal(j.streams[0].height, 358);
  assert.ok(Math.abs(Number(j.format.duration) - 4) < 0.15);
});

test("faces: the biggest face is followed, the same person is kept while close in size, crowds and tiny faces give nothing", () => {
  const a = [0.1, 0.2, 0.3, 0.6, 0.9] as [number, number, number, number, number];
  const b = [0.6, 0.2, 0.75, 0.5, 0.9] as [number, number, number, number, number];
  const pts = pickFaces([[a], [a, b], [[0.6, 0.2, 0.85, 0.65, 0.9]], [[0.4, 0.4, 0.42, 0.42, 0.9]], Array.from({ length: 6 }, (_, i) => [i / 6, 0.3, i / 6 + 0.1, 0.5, 0.9] as [number, number, number, number, number])]);
  assert.equal(pts[0]!.x, 0.2);
  assert.ok(pts[0]!.y > 0.4 && pts[0]!.y < 0.6, "a little below the middle of the face");
  assert.equal(pts[1]!.x, 0.2, "the speaker keeps the frame while the other face is not much bigger");
  assert.ok(Math.abs(pts[2]!.x - 0.725) < 1e-9);
  assert.equal(pts[3], undefined, "too small to be the speaker");
  assert.equal(pts[4], undefined, "a crowd");
});

test("faces: optional; without opm setup face nothing changes", () => {
  assert.equal(faceReady(), false);
  assert.equal(trackFace("/nowhere.mp4", 1920, 1080), undefined);
  assert.ok(addonStatus().some((l) => /^– face\s+ultraface/.test(l)));
});

test("reactions: applause is found by sound; speech and a cough are not", () => {
  const r = findReactions(talkWithApplause());
  assert.equal(r.length, 1);
  assert.ok(Math.abs(r[0]!.start - 20) <= 0.3, `starts near 20 s, got ${r[0]!.start}`);
  assert.ok(Math.abs(r[0]!.end - 25) <= 0.3, `ends near 25 s, got ${r[0]!.end}`);
  assert.ok(r[0]!.lift >= 6);
  assert.deepEqual(findReactions(new Float32Array(RATE * 5)), []);
});

test("reactions: the clip is the lead-up and the start of the reaction", () => {
  assert.deepEqual(reactionClip({ start: 20, end: 25, lift: 12 }, 40), { start: 14, end: 23 });
  assert.deepEqual(reactionClip({ start: 3, end: 4.5, lift: 12 }, 40, 6), { start: 0, end: 4.5 });
});

test("quotes: a passage the audience answered counts for more", () => {
  const lines = [{ start: 10, end: 14, text: "We ship it today." }, { start: 30, end: 34, text: "We ship it today." }];
  const q = [{ file: 0, start: 10, end: 14, text: lines[0]!.text, lines: [lines[0]!] }, { file: 0, start: 30, end: 34, text: lines[1]!.text, lines: [lines[1]!] }];
  markReactions(q, [[{ start: 15, end: 19, lift: 10 }]]);
  assert.equal(q[0]!.reaction, true);
  assert.equal(q[1]!.reaction, undefined);
  assert.ok(scoreQuote(q[0]!, lines) > scoreQuote(q[1]!, lines));
});

test("opm reactions: adds the moments to product.json as clips with sound", needsFfmpeg, () => {
  const dir = tmp();
  const wav = path.join(dir, "talk.wav");
  const s = talkWithApplause();
  const pcm = Buffer.alloc(s.length * 2);
  for (let i = 0; i < s.length; i++) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s[i]! * 32767))), i * 2);
  writeFileSync(path.join(dir, "talk.raw"), pcm);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", path.join(dir, "talk.raw"), wav]);
  const video = path.join(dir, "talk.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=s=320x180:r=10:d=40", "-i", wav, "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", video]);
  const product = path.join(dir, "product.json");
  writeFileSync(product, JSON.stringify({ name: "Demo" }));
  const r = pickReactions([video], { write: product, log: () => {} });
  assert.equal(r.moments.length, 1);
  const clips = JSON.parse(readFileSync(product, "utf8")).clips;
  assert.equal(clips.length, 1);
  assert.equal(clips[0].src, "talk.mp4");
  assert.equal(clips[0].sound, true);
  assert.ok(Math.abs(clips[0].start - 14) <= 0.4);
});
