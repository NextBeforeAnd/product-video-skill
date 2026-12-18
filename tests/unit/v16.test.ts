import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v16-home-"));
const { moodOfName, moodOfTempo, pickTrack, listTracks } = await import("../../src/library.ts");
const { loadProduct } = await import("../../src/schema.ts");
const { generateProject } = await import("../../src/project.ts");
const { recapFootage } = await import("../../src/recap.ts");
const { sceneNarration } = await import("../../src/voice.ts");
const { studioHtml } = await import("../../src/studio.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v16-"));
const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
function video(file: string, src = "testsrc2", d = 4) {
  mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${src}=s=640x360:d=${d}:r=25`, ...enc, file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}
function tone(file: string, seconds = 20) {
  mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc=0.3*sin(2*PI*220*t)*gt(mod(t\\,0.5)\\,0.4):d=${seconds}`, file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

// --- 1 music library ------------------------------------------------------------------------------

test("library: a track's mood from its name or its tempo; the video's mood first, then the nearest", () => {
  assert.equal(moodOfName("calm-piano-loop"), "calm");
  assert.equal(moodOfName("Epic Trailer 02"), "bold");
  assert.equal(moodOfName("欢快 片头"), "upbeat");
  assert.equal(moodOfName("track 7"), undefined);
  assert.equal(moodOfTempo(140), "bold");
  assert.equal(moodOfTempo(112), "upbeat");
  assert.equal(moodOfTempo(95), "elegant");
  assert.equal(moodOfTempo(70), "calm");
  const t = (file: string, mood: "calm" | "bold" | "upbeat" | "elegant" | undefined, length = 60) => ({ file, mood, by: "name" as const, length });
  const lib = [t("a", "calm"), t("b", "bold"), t("c", "bold", 10), t("d", "upbeat")];
  assert.equal(pickTrack(lib, "bold", 0, 30)!.track.file, "b", "long enough for the video");
  assert.equal(pickTrack(lib, "elegant", 0, 30)!.track.file, "a", "elegant is nearest to calm");
  assert.match(pickTrack(lib, "elegant", 0, 30)!.why, /calm, nearest to elegant/);
  const two = [t("x", "upbeat"), t("y", "upbeat")];
  assert.notEqual(pickTrack(two, "upbeat", 0, 30)!.track.file, pickTrack(two, "upbeat", 1, 30)!.track.file, "a different track per product");
  assert.equal(pickTrack([], "calm", 0, 30), undefined);
});

test("library: a music folder in product.json picks a track per style, tracks.csv wins over names, cuts follow its beat", needsFfmpeg, () => {
  const dir = tmp();
  tone(path.join(dir, "music", "calm-piano.mp3"));
  tone(path.join(dir, "music", "epic-drive.mp3"));
  tone(path.join(dir, "music", "song.mp3"));
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=1200x1200", "-frames:v", "1", path.join(dir, "hero.jpg")]);
  const file = path.join(dir, "product.json");
  const base = { name: "Lamp", images: { hero: "hero.jpg" }, features: ["Bright", "Small"], music: "music/" };
  writeFileSync(file, JSON.stringify({ ...base, style: "minimal" }));
  let p = loadProduct(file);
  assert.ok(p.ok, JSON.stringify(p.errors));
  assert.equal(p.product!.music!.input, "music/calm-piano.mp3");
  assert.equal(p.product!.music!.beatSync, true);
  const r = generateProject(p.product!, { format: "landscape", outDir: path.join(dir, "out") });
  assert.ok(r.notes.some((n) => /music: "music\/calm-piano\.mp3" from the 3 track\(s\) in music\/: calm \(its name\)/.test(n)), r.notes.join("\n"));
  writeFileSync(file, JSON.stringify({ ...base, style: "industrial" }));
  assert.equal(loadProduct(file).product!.music!.input, "music/epic-drive.mp3");
  writeFileSync(file, JSON.stringify({ ...base, music: { src: "music/", mood: "bold", beatSync: false } }));
  p = loadProduct(file);
  assert.equal(p.product!.music!.input, "music/epic-drive.mp3");
  assert.equal(p.product!.music!.beatSync, false);
  writeFileSync(path.join(dir, "music", "tracks.csv"), "file,mood\nsong.mp3,calm\ncalm-piano.mp3,bold\n");
  assert.deepEqual(listTracks(path.join(dir, "music")).map((t) => [path.basename(t.file), t.mood, t.by]), [["calm-piano.mp3", "bold", "list"], ["epic-drive.mp3", "bold", "name"], ["song.mp3", "calm", "list"]]);
  writeFileSync(file, JSON.stringify({ ...base, style: "minimal" }));
  assert.equal(loadProduct(file).product!.music!.input, "music/song.mp3");
  mkdirSync(path.join(dir, "empty"));
  writeFileSync(file, JSON.stringify({ ...base, music: "empty/" }));
  assert.match(loadProduct(file).errors.map((e) => e.message).join("\n"), /no music in "empty\/"/);
});

// --- 2 voiceover on recaps ------------------------------------------------------------------------

test("voiceover: recap drafts a line per scene with the model, none over clips that play their own sound", needsFfmpeg, async () => {
  const dir = tmp();
  const f = path.join(dir, "footage");
  video(path.join(f, "a.mp4"), "testsrc2");
  video(path.join(f, "b.mp4"), "testsrc");
  const asked: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const system = JSON.parse(body).messages[0].content as string;
      asked.push(system);
      const answer = /review one shot/.test(system)
        ? { description: "a robot arm sorts parts", product: 0.9, feature: null, quality: 8, defects: [], keepFrom: 0, keepTo: 1, caption: "Sorting demo" }
        : /voiceover/.test(system)
          ? { intro: "Welcome to our booth.", clips: ["Watch the arm sort parts.", "Another look."], outro: "Follow us for more." }
          : { title: "Robot expo", tagline: "Live from the floor", closing: "Follow us", hashtags: ["robotics"] };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const port = (server.address() as { port: number }).port;
  try {
    const r = await recapFootage(f, { theme: "Robotics expo highlights", engine: "openai", model: "m", url: `http://127.0.0.1:${port}/v1/chat/completions`, jobs: 1, voiceover: true, log: () => {} });
    const raw = JSON.parse(readFileSync(r.product, "utf8"));
    assert.deepEqual(raw.voiceover.script, { intro: "Welcome to our booth.", "clip-1": "Watch the arm sort parts.", "clip-2": "Another look.", outro: "Follow us for more." });
    const prompt = asked.find((s) => /voiceover/.test(s))!;
    assert.match(prompt, /a robot arm sorts parts/);
    assert.match(prompt, /no made-up numbers/);
    assert.match(prompt, /words/, "each line sized to its scene");
    assert.ok(r.drafted.includes("voiceover intro: Welcome to our booth."));
    // with speech, the clips are heard instead
    const s = await recapFootage(f, { theme: "Robotics expo highlights", engine: "openai", model: "m", url: `http://127.0.0.1:${port}/v1/chat/completions`, jobs: 1, voiceover: true, speech: true, force: true, log: () => {} });
    const raw2 = JSON.parse(readFileSync(s.product, "utf8"));
    assert.equal(raw2.voiceover.script["clip-1"], false);
    assert.equal(raw2.voiceover.script["clip-2"], false);
    assert.equal(raw2.voiceover.script.intro, "Welcome to our booth.");
  } finally {
    server.close();
  }
  // without a model: the title and captions are read
  const n = await recapFootage(f, { theme: "Robotics expo highlights", engine: "none", voiceover: true, force: true, log: () => {} });
  assert.deepEqual(JSON.parse(readFileSync(n.product, "utf8")).voiceover, { script: {} });
  assert.ok(n.notes.some((x) => /voiceover: no model/.test(x)));
});

test("voiceover: in a version with keepClips each clip keeps its own line; a clip with its sound is not talked over", needsFfmpeg, () => {
  const dir = tmp();
  for (const n of ["a", "b", "c"]) video(path.join(dir, `${n}.mp4`));
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=1200x1200", "-frames:v", "1", path.join(dir, "hero.jpg")]);
  const file = path.join(dir, "product.json");
  writeFileSync(file, JSON.stringify({
    name: "Expo", images: { hero: "hero.jpg" }, layout: "footage", shots: ["intro", "clips", "outro"],
    clips: [{ src: "a.mp4", caption: "A" }, { src: "b.mp4", caption: "B" }, { src: "c.mp4", caption: "C" }],
    voiceover: { script: { intro: "Hi.", "clip-1": "One.", "clip-3": "Three." } },
    versions: [{ name: "teaser", duration: 15, keepClips: [3, 2] }],
  }));
  const t = loadProduct(file, undefined, { version: "teaser" }).product!;
  assert.deepEqual(t.voiceover!.script, { intro: "Hi.", "clip-1": "Three." });
  assert.deepEqual(t.clips.map((c) => c.caption), ["C", "B"]);
  const p = loadProduct(file).product!;
  p.clips[1]!.sound = true;
  const scene = { id: "clip-2", shot: "clips" as const, duration: 4, index: 1 };
  assert.deepEqual(sceneNarration(p, scene, [scene]), [], "clip 2 plays its own sound");
  p.clips[1]!.sound = false;
  assert.equal(sceneNarration(p, scene, [scene]).length, 1, "otherwise its caption is read");
});

// --- 3 clips in the browser -----------------------------------------------------------------------

test("studio: the page has a footage panel to set start and end from the player, sound, order and leaving clips out", () => {
  const html = studioHtml("t");
  for (const s of ["function clipsBox", "起点设为当前", "Start here", "没用上的片段", "Clips left out", 'sec("clips"', "v.currentTime"]) assert.ok(html.includes(s), s);
});
