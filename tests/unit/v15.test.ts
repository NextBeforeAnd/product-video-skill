import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v15-home-"));
const { tightSpans, spanTime } = await import("../../src/tighten.ts");
const { cleanSpeech } = await import("../../src/speech.ts");
const { quoteCandidates, pickLocal, themeTerms } = await import("../../src/quotes.ts");
const { planScenes } = await import("../../src/plan.ts");
const { loadProduct } = await import("../../src/schema.ts");
const { generateProject } = await import("../../src/project.ts");
const { recapFootage } = await import("../../src/recap.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v15-"));
const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
function video(file: string, d = 4, src = "testsrc2") {
  mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${src}=s=640x360:d=${d}:r=25`, "-f", "lavfi", "-i", `sine=f=300:d=${d}`, "-shortest", "-c:a", "aac", ...enc, file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}
const dur = (f: string) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout);

// --- 2 pauses cut ---------------------------------------------------------------------------------

test("tighten: pauses longer than a breath are cut; times in the file map to times in the clip", () => {
  const lines = [{ start: 0.5, end: 2 }, { start: 2.3, end: 3 }, { start: 4, end: 6 }, { start: 8.5, end: 9.5 }];
  const spans = tightSpans(lines, 0, 10)!;
  assert.deepEqual(spans, [{ start: 0.35, end: 3.25 }, { start: 3.85, end: 6.25 }, { start: 8.35, end: 9.75 }]);
  assert.equal(+spanTime(0.5, 0, spans)!.toFixed(2), 0.15);
  assert.equal(+spanTime(4, 0, spans)!.toFixed(2), 3.05, "2.9 s of the first part, then 0.15 s into the second");
  assert.equal(+spanTime(8.5, 0, spans)!.toFixed(2), 5.45);
  assert.equal(spanTime(3, 2), 1, "not tightened: seconds from the start");
  // speech without long pauses, or no speech: nothing to cut
  assert.equal(tightSpans([{ start: 0.2, end: 3.6 }], 0, 4), undefined);
  assert.equal(tightSpans([], 0, 4), undefined);
  // only the part used: lines outside it do not count
  assert.deepEqual(tightSpans(lines, 3.5, 3), [{ start: 3.85, end: 6.25 }]);
});

test("tighten: lines of nothing but fillers are not subtitles, so their time is a pause", () => {
  const segs = [
    { start: 0, end: 1, text: "嗯，那个" },
    { start: 1, end: 2, text: "Um, uh..." },
    { start: 2, end: 3, text: "えーと" },
    { start: 3, end: 5, text: "那个产品很好" },
    { start: 5, end: 7, text: "Um, it is fast." },
  ];
  assert.deepEqual(cleanSpeech(segs).map((s) => s.text), ["那个产品很好", "Um, it is fast."]);
});

test("tighten: a speaking clip plays without its pauses, and its subtitles move with it", needsFfmpeg, () => {
  const dir = tmp();
  video(path.join(dir, "talk.mp4"), 10);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=1200x1200", "-frames:v", "1", path.join(dir, "hero.jpg")]);
  const file = path.join(dir, "product.json");
  const raw = {
    name: "Expo", images: { hero: "hero.jpg" }, layout: "footage", shots: ["intro", "clips", "outro"], soundtrack: false, sfx: false,
    clips: [{ src: "talk.mp4", sound: true, speech: "en", transcript: [{ start: 0.5, end: 2, text: "One" }, { start: 4, end: 6, text: "Two" }, { start: 8.5, end: 9.5, text: "Three" }] }],
  };
  writeFileSync(file, JSON.stringify(raw));
  const p = loadProduct(file).product!;
  assert.equal(p.clips[0]!.length, 5.7);
  assert.equal(p.clips[0]!.cutPauses, 4.3);
  const out = path.join(dir, "out");
  const r = generateProject(p, { format: "landscape", outDir: out });
  assert.ok(r.notes.some((n) => /tighten: .*clip 1 4\.3s/.test(n)), r.notes.join("\n"));
  assert.ok(Math.abs(dur(path.join(out, "assets", "clip-1.mp4")) - 5.7) < 0.15);
  const srt = readFileSync(path.join(out, "captions.srt"), "utf8");
  const at = (t: string) => srt.match(new RegExp(`(\\d\\d:\\d\\d:\\d\\d,\\d+) --> [^\\n]+\\n${t}\\n`))?.[1];
  const sec = (s: string) => s.split(/[:,]/).map(Number).reduce((a, x, i) => (i < 3 ? a * 60 + x : a + x / 1000), 0);
  const intro = sec(at("One")!) - 0.15;
  assert.ok(Math.abs(sec(at("Two")!) - intro - 2.05) < 0.05, srt);
  assert.ok(Math.abs(sec(at("Three")!) - intro - 4.45) < 0.05, srt);
  writeFileSync(file, JSON.stringify({ ...raw, clips: [{ ...raw.clips[0], tighten: false }] }));
  assert.equal(loadProduct(file).product!.clips[0]!.length, 10);
});

// --- 1 quotes -------------------------------------------------------------------------------------

test("quotes: passages of whole lines, 4 to 15 s, that keep to the theme, not overlapping", () => {
  const lines = [
    { start: 0, end: 3, text: "Good morning everyone." },
    { start: 3.2, end: 7, text: "The weather is nice this week." },
    { start: 9, end: 13, text: "Our new robot arm picks parts twice as fast." },
    { start: 13.2, end: 17, text: "It uses less power." },
    { start: 25, end: 30, text: "Lunch is at noon." },
  ];
  const c = quoteCandidates(lines);
  assert.ok(c.every((q) => q.end - q.start >= 4 && q.end - q.start <= 15));
  assert.ok(!c.some((q) => q.start < 17 && q.end > 25), "no passage runs over a long gap");
  assert.deepEqual(themeTerms("Our new robot arm at the expo"), ["new", "robot", "arm", "expo"]);
  assert.deepEqual(themeTerms("机器人展会"), ["机器", "器人", "人展", "展会"]);
  const [best] = pickLocal(c, [lines], 1, themeTerms("robot arm"));
  assert.match(best!.text, /robot arm/);
  const two = pickLocal(c, [lines], 2, themeTerms("robot arm"));
  assert.equal(two.length, 2);
  assert.ok(two[0]!.end <= two[1]!.start, "in the order they are said, not overlapping");
});

// --- 3 long and short ------------------------------------------------------------------------------

test("teaser: a short target leaves out the last clips first, even with a chosen shot list", () => {
  const p = planScenes({ shots: ["intro", "clips", "outro"], featureCount: 0, target: 15, fixed: true, clipLengths: [8, 8, 8, 8, 8], clipsFull: true });
  const clips = p.scenes.filter((s) => s.shot === "clips").map((s) => s.index);
  assert.ok(clips.length >= 1 && clips.length < 5);
  assert.deepEqual(clips, clips.map((_, i) => i), "the first clips stay");
  assert.ok(p.notes.some((n) => /left out \d of 5 clip/.test(n)));
  assert.ok(p.scenes.some((s) => s.shot === "intro") && p.scenes.some((s) => s.shot === "outro"));
  const full = planScenes({ shots: ["intro", "clips", "outro"], featureCount: 0, fixed: true, clipLengths: [8, 8, 8, 8, 8], clipsFull: true });
  assert.equal(full.scenes.filter((s) => s.shot === "clips").length, 5);
});

test("teaser: recap writes a 15 s version with the strongest clips; keepClips picks clips by number", needsFfmpeg, async () => {
  const dir = tmp();
  const f = path.join(dir, "footage");
  for (const [n, src] of [["a", "testsrc2"], ["b", "testsrc"], ["c", "smptebars"], ["d", "rgbtestsrc"]] as const) video(path.join(f, `${n}.mp4`), 4, src);
  const r = await recapFootage(f, { theme: "Robotics expo highlights", engine: "none", log: () => {} });
  const raw = JSON.parse(readFileSync(r.product, "utf8"));
  assert.ok(raw.clips.length >= 3, `${raw.clips.length} clips`);
  const v = raw.versions?.[0];
  assert.equal(v?.name, "teaser");
  assert.equal(v.duration, 15);
  assert.equal(v.keepClips.length, 3);
  assert.deepEqual(v.keepClips, [...v.keepClips].sort((a: number, b: number) => a - b));
  const teaser = loadProduct(r.product, undefined, { version: "teaser" });
  assert.ok(teaser.ok, JSON.stringify(teaser.errors));
  assert.deepEqual(teaser.product!.clips.map((c) => c.input), v.keepClips.map((k: number) => raw.clips[k - 1].src));
  assert.equal(teaser.product!.duration, 15);
  assert.equal(loadProduct(r.product).product!.clips.length, raw.clips.length, "the full video keeps every clip");
  writeFileSync(r.product, JSON.stringify({ ...raw, versions: [{ name: "teaser", keepClips: [1, 1] }] }));
  assert.ok(!loadProduct(r.product, undefined, { version: "teaser" }).ok);
  const again = await recapFootage(f, { theme: "Robotics expo highlights", engine: "none", force: true, teaser: false, log: () => {} });
  assert.equal(JSON.parse(readFileSync(again.product, "utf8")).versions, undefined);
});
