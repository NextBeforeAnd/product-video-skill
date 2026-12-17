import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v14-home-"));
const { matchFixes, measureLook, measureLoudness, TARGET_LUFS } = await import("../../src/match.ts");
const { sentenceSpan } = await import("../../src/speech.ts");
const { readPeople, recapFootage } = await import("../../src/recap.ts");
const { loadProduct } = await import("../../src/schema.ts");
const { generateProject } = await import("../../src/project.ts");
const { collectTexts } = await import("../../src/translate.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v14-"));
const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
function video(file: string, vf = "null", gain = "0dB", sound = true, d = 4) {
  mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc2=s=640x360:d=${d}:r=25`, ...(sound ? ["-f", "lavfi", "-i", `sine=f=300:d=${d}`, "-af", `volume=${gain}`, "-shortest", "-c:a", "aac"] : []), "-vf", vf, ...enc, file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}
function still(file: string) {
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=1200x1200", "-frames:v", "1", file]);
}

// --- 1 color and sound brought together -----------------------------------------------------------

test("match: a darker, bluer, quieter clip is moved toward the others; one clip has no picture to match", () => {
  const ok = { look: { y: 120, u: 128, v: 128, sat: 100 }, lufs: -16.5 };
  const off = { look: { y: 90, u: 136, v: 124, sat: 70 }, lufs: -30 };
  const [a, b, c] = matchFixes([ok, off, ok]);
  assert.deepEqual(a, { vf: [], af: [], said: [] }, "a clip already in the middle is left as it is");
  assert.deepEqual(c, a);
  assert.match(b!.vf[0]!, /^eq=brightness=0\.1:saturation=1\.3$/, "capped: +10% light, 1.3x color");
  assert.match(b!.vf[1]!, /lutyuv=u='clip\(val-8,16,240\)':v='clip\(val\+4,16,240\)'/);
  assert.deepEqual(b!.af, ["volume=12dB", "alimiter=limit=0.95"], "sound capped at +12 dB");
  assert.deepEqual(b!.said, ["brighter", "more color", "warmer", "sound +12 dB"]);
  const [solo] = matchFixes([off]);
  assert.deepEqual(solo!.vf, [], "one clip: nothing to match the picture to");
  assert.equal(solo!.af[0], `volume=${Math.min(12, TARGET_LUFS + 30)}dB`);
});

test("match: measured on real clips, the fixed clip ends up close to the rest, and the notes say so", needsFfmpeg, () => {
  const dir = tmp();
  video(path.join(dir, "a.mp4"));
  video(path.join(dir, "b.mp4"), "eq=brightness=-0.15,lutyuv=u='val+12'", "-20dB");
  video(path.join(dir, "c.mp4"));
  const look = (f: string) => measureLook(path.join(dir, f), 0, 4)!;
  const [la, lb] = [look("a.mp4"), look("b.mp4")];
  assert.ok(la.y - lb.y > 20 && lb.u - la.u > 8, JSON.stringify({ la, lb }));
  const lufs = measureLoudness(path.join(dir, "b.mp4"), 0, 4)!;
  assert.ok(lufs < -35, String(lufs));
  assert.equal(measureLoudness(path.join(dir, "silent.mp4"), 0, 4), undefined);

  still(path.join(dir, "hero.jpg"));
  const file = path.join(dir, "product.json");
  const raw = { name: "Expo", images: { hero: "hero.jpg" }, layout: "footage", shots: ["intro", "clips", "outro"], soundtrack: false, sfx: false, clips: ["a.mp4", { src: "b.mp4", sound: true }, "c.mp4"] };
  writeFileSync(file, JSON.stringify(raw));
  const out = path.join(dir, "out");
  const r = generateProject(loadProduct(file).product!, { format: "landscape", outDir: out });
  const note = r.notes.find((n) => n.startsWith("matchClips"));
  assert.match(note ?? "", /clip 2 brighter.*cooler|clip 2 brighter.*warmer|clip 2 brighter/);
  assert.match(note ?? "", /sound \+/);
  const fixed = measureLook(path.join(out, "assets", "clip-2.mp4"), 0, 4)!;
  assert.ok(Math.abs(fixed.y - la.y) < Math.abs(lb.y - la.y) / 2, `luma ${lb.y} → ${fixed.y}, target ${la.y}`);
  assert.ok(Math.abs(fixed.u - la.u) < Math.abs(lb.u - la.u) / 2, `u ${lb.u} → ${fixed.u}, target ${la.u}`);
  assert.ok(measureLoudness(path.join(out, "assets", "clip-2.mp4"), 0, 4)! > lufs + 8);

  writeFileSync(file, JSON.stringify({ ...raw, matchClips: false }));
  const off = generateProject(loadProduct(file).product!, { format: "landscape", outDir: path.join(dir, "out2") });
  assert.ok(!off.notes.some((n) => n.startsWith("matchClips")));
  writeFileSync(file, JSON.stringify({ ...raw, matchClips: "yes" }));
  assert.ok(!loadProduct(file).ok);
});

// --- 2 whole sentences ----------------------------------------------------------------------------

test("sentences: a clip starts and ends where someone starts and stops speaking", () => {
  const lines = [{ start: 1, end: 3.4 }, { start: 4, end: 6.5 }, { start: 7, end: 12 }];
  // starts mid-sentence (2.2 in a line from 1) and stops mid-sentence (6 in a line to 6.5)
  assert.deepEqual(sentenceSpan(lines, 2.2, 3.8, 20), { start: 0.8, length: 5.9 });
  // the line running past the end is too long to reach: it is left out
  assert.deepEqual(sentenceSpan(lines, 4, 4.5, 20), { start: 4, length: 2.7 });
  // the line it starts in began long ago: the clip starts with the next sentence
  assert.deepEqual(sentenceSpan([{ start: 0, end: 5 }, { start: 5.5, end: 8 }], 4.5, 3.5, 20), { start: 5.3, length: 2.7 });
  // already whole, or nothing is said: nothing changes
  assert.equal(sentenceSpan(lines, 0.9, 2.7, 20), undefined);
  assert.equal(sentenceSpan(lines, 13, 4, 20), undefined);
  // the end of the file is the limit
  assert.deepEqual(sentenceSpan([{ start: 0.5, end: 4.9 }], 0, 4, 5), { start: 0, length: 5 });
});

test("sentences: a speaking clip with sound plays all of its footage instead of being cut at 4.5 s", needsFfmpeg, () => {
  const dir = tmp();
  video(path.join(dir, "talk.mp4"), "null", "0dB", true, 9);
  video(path.join(dir, "b.mp4"), "null", "0dB", true, 9);
  still(path.join(dir, "hero.jpg"));
  const file = path.join(dir, "product.json");
  writeFileSync(file, JSON.stringify({
    name: "Expo", images: { hero: "hero.jpg" }, shots: ["intro", "clips", "outro"], soundtrack: false, sfx: false, matchClips: false,
    clips: [{ src: "talk.mp4", sound: true, speech: "en", start: 0.2, duration: 6.6, transcript: [{ start: 0.3, end: 6.7, text: "Hello" }] }, "b.mp4"],
  }));
  const out = path.join(dir, "out");
  generateProject(loadProduct(file).product!, { format: "landscape", outDir: out });
  const all = readdirSync(path.join(out, "compositions")).map((n) => readFileSync(path.join(out, "compositions", n), "utf8")).join("\n");
  const d = (id: string) => Number(all.match(new RegExp(`id="${id}-video"[^>]*data-duration="([\\d.]+)"`))?.[1]);
  assert.equal(d("clip-1"), 6.6, "the whole sentence");
  assert.equal(d("clip-2"), 4.5, "a clip without speech keeps the usual length");
});

// --- 3 name bars ----------------------------------------------------------------------------------

test("people: people.csv names who speaks; the name is never translated, the title is", () => {
  const p = readPeople('file,name,title\n"talk.mp4","Dana Lee","Head of Product, Robotics"\nceo\t王明\t总经理\nb.mp4,Sam\n# note\n');
  assert.deepEqual(p.get("talk.mp4"), { name: "Dana Lee", title: "Head of Product, Robotics" });
  assert.deepEqual(p.get("ceo"), { name: "王明", title: "总经理" });
  assert.deepEqual(p.get("b.mp4"), { name: "Sam" });
  assert.equal(p.size, 3);
  const texts = collectTexts({ clips: [{ src: "a.mp4", speaker: { name: "Dana Lee", title: "Head of Product" } }, { src: "b.mp4", speaker: "Sam Ortiz" }] });
  assert.deepEqual(Object.keys(texts), ["clips.0.speaker.title"]);
});

test("people: recap puts the names from people.csv on the clips, and the video shows a name bar and the logo", needsFfmpeg, async () => {
  const dir = tmp();
  const f = path.join(dir, "footage");
  video(path.join(f, "talk.mp4"), "null", "0dB", false);
  video(path.join(f, "booth.mp4"), "hue=h=90", "0dB", false);
  writeFileSync(path.join(f, "people.csv"), "file,name,title\ntalk,Dana Lee,Head of Product\n");
  const r = await recapFootage(f, { theme: "Robotics expo highlights", engine: "none", log: () => {} });
  const raw = JSON.parse(readFileSync(r.product, "utf8"));
  const talk = raw.clips.find((c: { src: string }) => c.src.endsWith("talk.mp4"));
  assert.deepEqual(talk.speaker, { name: "Dana Lee", title: "Head of Product" });
  assert.ok(r.notes.some((n) => /people: 1 of 2 clip\(s\) got a name bar/.test(n)), r.notes.join("\n"));

  still(path.join(f, "logo.png"));
  raw.brand = { name: "Acme", logo: "logo.png" };
  writeFileSync(r.product, JSON.stringify(raw));
  const html = (format: "landscape" | "portrait", out: string) => {
    const v = loadProduct(r.product);
    assert.ok(v.ok, JSON.stringify(v.errors));
    generateProject(v.product!, { format, outDir: out });
    return readdirSync(path.join(out, "compositions")).map((n) => readFileSync(path.join(out, "compositions", n), "utf8")).join("\n") + readFileSync(path.join(out, "index.html"), "utf8");
  };
  let h = html("landscape", path.join(dir, "o1"));
  assert.match(h, /class="clip-speaker"[^]*Dana Lee[^]*Head of Product/);
  assert.equal((h.match(/class="clip-mark clip-mark-top-right"><img src="assets\/logo/g) ?? []).length, 2, "the logo on both clip scenes");
  assert.match(html("portrait", path.join(dir, "o2")), /clip-mark-top-right/);
  // no logo: the brand name; a corner; off
  raw.brand = { name: "Acme", watermark: "bottom-left" };
  writeFileSync(r.product, JSON.stringify(raw));
  h = html("landscape", path.join(dir, "o3"));
  assert.match(h, /clip-mark clip-mark-bottom-left clip-mark-text"><div class="fit clip-mark-name"[^>]*>Acme</);
  raw.brand = { name: "Acme", watermark: false };
  writeFileSync(r.product, JSON.stringify(raw));
  assert.doesNotMatch(html("landscape", path.join(dir, "o4")), /class="clip-mark/);
  raw.brand = { name: "Acme", watermark: "middle" };
  writeFileSync(r.product, JSON.stringify(raw));
  assert.ok(!loadProduct(r.product).ok);
  raw.brand = { name: "Acme" };
  raw.clips[0].speaker = { name: "" };
  writeFileSync(r.product, JSON.stringify(raw));
  assert.ok(!loadProduct(r.product).ok);
});
