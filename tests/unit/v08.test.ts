import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Add-ons and caches go to a fresh folder: none is installed.
const home = mkdtempSync(path.join(tmpdir(), "opm-v08-home-"));
process.env.OPM_HOME = home;

const { loadProduct, validateProduct } = await import("../../src/schema.ts");
const { generateProject } = await import("../../src/project.ts");
const voice = await import("../../src/voice.ts");
const { planScenes } = await import("../../src/plan.ts");
const { addonStatus, VOICE_MODELS, CUTOUT_MODELS } = await import("../../src/addons.ts");
const { cutoutMissing, wantsCutout } = await import("../../src/cutout.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v08-"));
const cli = path.join(root, "dist/cli.js");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const fake = path.join(root, "tests/fixtures/voice/fake-tts.mjs");
const q = (s: string) => `"${s}"`;

function bottle(extra: Record<string, unknown> = {}) {
  const raw = JSON.parse(readFileSync(path.join(root, "examples/tidewren-bottle/product.json"), "utf8"));
  delete raw.$schema;
  return { ...raw, ...extra };
}
const base = path.join(root, "examples/tidewren-bottle");

test("voiceover: true, a voice name, or settings; errors and warnings for bad values", () => {
  let r = validateProduct(bottle({ voiceover: true }), base);
  assert.ok(r.ok);
  assert.deepEqual(r.product!.voiceover, { engine: "auto", speed: 1, volume: 1, duck: 0.35, script: {} });
  r = validateProduct(bottle({ voiceover: "kokoro:5" }), base);
  assert.equal(r.product!.voiceover!.voice, "kokoro:5");
  r = validateProduct(bottle({ voiceover: false }), base);
  assert.equal(r.product!.voiceover, undefined);
  r = validateProduct(bottle({ voiceover: { engine: "say", speed: 3, script: { intro: 5, nope: "x", outro: false, "spotlight-2": "Hi" } } }), base);
  assert.ok(!r.ok);
  const errs = r.errors.map((e) => e.path).sort();
  assert.deepEqual(errs, ["voiceover.engine", "voiceover.script.intro", "voiceover.speed"]);
  assert.ok(r.warnings.some((w) => w.path === "voiceover.script.nope"));
  r = validateProduct(bottle({ voiceover: { engine: "command" } }), base);
  assert.ok(r.errors.some((e) => e.path === "voiceover.command"));
  r = validateProduct(bottle({ voiceover: { engine: "command", command: "tts --to x.wav" } }), base);
  assert.match(r.errors.find((e) => e.path === "voiceover.command")!.message, /\{out\}/);
  r = validateProduct(bottle({ voiceover: { script: { outro: "", "spotlight-2": "Hi" } } }), base);
  assert.deepEqual(r.product!.voiceover!.script, { outro: false, "spotlight-2": "Hi" });
  // --voice turns the voiceover on and names the voice.
  r = validateProduct(bottle(), base, { voice: "Samantha" });
  assert.equal(r.product!.voiceover!.voice, "Samantha");
});

test("cutout: true (cluttered photos), all, false; translations and versions can change the voiceover", () => {
  assert.equal(validateProduct(bottle({ cutout: true }), base).product!.cutout, "cluttered");
  assert.equal(validateProduct(bottle({ cutout: "all" }), base).product!.cutout, "all");
  assert.equal(validateProduct(bottle({ cutout: false }), base).product!.cutout, undefined);
  assert.ok(!validateProduct(bottle({ cutout: "yes" }), base).ok);
  const p = bottle({
    voiceover: { voice: "kokoro", script: { intro: "Meet the Trailflask." } },
    translations: { "zh-CN": { name: "水壶", voiceover: { script: { intro: "认识一下这款水壶。" } } } },
    versions: [{ name: "quiet", voiceover: false }],
  });
  const zh = validateProduct(p, base, { lang: "zh-CN" }).product!;
  assert.equal(zh.voiceover!.script.intro, "认识一下这款水壶。");
  assert.equal(zh.voiceover!.voice, "kokoro");
  assert.equal(validateProduct(p, base, { version: "quiet" }).product!.voiceover, undefined);
});

test("--voiceover on keeps the product's own settings; --cutout keeps \"all\"", () => {
  const dir = tmp();
  try {
    cpSync(path.join(base, "assets"), path.join(dir, "assets"), { recursive: true });
    writeFileSync(path.join(dir, "product.json"), JSON.stringify(bottle({ voiceover: { voice: "piper-de", speed: 1.1 }, cutout: "all" })));
    const r = loadProduct(path.join(dir, "product.json"), { voiceover: true, cutout: true });
    assert.equal(r.product!.voiceover!.voice, "piper-de");
    assert.equal(r.product!.voiceover!.speed, 1.1);
    assert.equal(r.product!.cutout, "all");
    assert.equal(loadProduct(path.join(dir, "product.json"), { voiceover: false }).product!.voiceover, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("spoken text: numbers and units in words, symbols and addresses left out; sentences split", () => {
  assert.equal(voice.englishNumber(750), "seven hundred fifty");
  assert.equal(voice.englishNumber(1200), "one thousand two hundred");
  assert.equal(voice.englishNumber(78), "seventy-eight");
  assert.equal(voice.spoken("Size Ø 78 × 265 mm", "en"), "Size seventy-eight by two hundred sixty-five millimeters");
  assert.equal(voice.spoken("18/8 steel, 2.5 kg, 1,200 mAh", "en"), "eighteen eight steel, two point five kilograms, one thousand two hundred milliamp hours");
  assert.equal(voice.spoken("容量 750 ml，18/8 不锈钢", "zh-CN"), "容量 750毫升，18 8 不锈钢");
  assert.equal(voice.spoken("Mail sales@tidewren.example now", "en"), "Mail now");
  assert.equal(voice.spoken("3000–5000 K, 5 V / 3 A", "en"), "three thousand to five thousand K, five volts, three amps");
  assert.equal(voice.spoken("3000–5000 كلفن", "ar"), "3000 إلى 5000 كلفن");
  assert.deepEqual(voice.sentences("One. Two! 三。四？ Version 2.5 is out"), ["One.", "Two!", "三。", "四？", "Version 2.5 is out"]);
  const l = voice.lines("Capacity 750 ml. Visit https://x.example", "en");
  assert.deepEqual(l, [
    { show: "Capacity 750 ml.", say: "Capacity seven hundred fifty milliliters." },
    { show: "Visit.", say: "Visit." },
  ]);
  assert.deepEqual(voice.lines("双层真空保温", "zh-CN"), [{ show: "双层真空保温。", say: "双层真空保温。" }]);
});

test("narration per scene: from the copy, nothing added; spotlights take the selling points; your script wins", () => {
  const p = validateProduct(bottle({ voiceover: { script: { outro: "Order a sample today.", gallery: false } } }), base).product!;
  const plan = planScenes({ shots: ["intro", "gallery", "specs", "features", "outro"], featureCount: 4, target: 60 });
  const by = Object.fromEntries(plan.scenes.map((s) => [s.id, voice.sceneNarration(p, s, plan.scenes).map((l) => l.show)]));
  assert.deepEqual(by.intro, ["Trailflask 750 Insulated Steel Bottle.", "Double-wall bottle for long days outdoors."]);
  assert.deepEqual(by.gallery, []);
  assert.deepEqual(by.features, []);
  assert.deepEqual(by["spotlight-2"], ["Powder-coated grip finish."]);
  assert.deepEqual(by.specs, ["Capacity 750 ml.", "Material 18/8 stainless steel.", "Size Ø 78 × 265 mm."]);
  assert.deepEqual(by.outro, ["Order a sample today."]);
  // Without spotlights the features scene says them all; the CTA detail (an e-mail address) is not read.
  const p2 = validateProduct(bottle({ voiceover: true }), base).product!;
  const plan2 = planScenes({ shots: ["features", "outro"], featureCount: 4 });
  assert.equal(voice.sceneNarration(p2, plan2.scenes[0]!, plan2.scenes).length, 4);
  assert.deepEqual(voice.sceneNarration(p2, plan2.scenes[1]!, plan2.scenes).map((l) => l.show), ["Request a sample."]);
});

test("command lines, music ducking and subtitle cues", () => {
  assert.deepEqual(voice.splitCommand(`"C:\\Program Files\\tts.exe" --out {out} -t 'a b'`), ["C:\\Program Files\\tts.exe", "--out", "{out}", "-t", "a b"]);
  const placed = [
    { start: 0.35, end: 2, text: "A", file: "", scene: "intro" },
    { start: 2.3, end: 3, text: "B", file: "", scene: "intro" },
    { start: 6, end: 7, text: "C", file: "", scene: "outro" },
  ];
  assert.deepEqual(voice.duckWindows(placed), [[0.35, 3], [6, 7]]);
  const expr = voice.duckExpression(voice.duckWindows(placed), 0.35);
  assert.match(expr, /^1-0\.650\*min\(1,clip/);
  assert.equal(voice.duckExpression([], 0.35), "1");
  const long = "Double-wall vacuum insulation keeps drinks cold for a whole day, and the powder coat keeps your grip";
  const cues = voice.voiceCues([{ start: 1, end: 6, text: long, file: "", scene: "x" }]);
  assert.equal(cues.length, 2);
  assert.equal(cues[0]!.start, 1);
  assert.equal(cues[1]!.end, 6);
  assert.ok(cues[0]!.text.endsWith(","));
});

test("no add-ons installed: setup list, clear messages, and a cut-out request leaves the photos as they are", () => {
  assert.ok(addonStatus().some((l) => l.startsWith("– voice runtime")));
  assert.match(cutoutMissing()!, /opm setup cutout/);
  const v = { engine: "local" as const, speed: 1, volume: 1, duck: 0.35, script: {} };
  assert.throws(() => voice.resolveVoice(v, "en"), /opm setup voice/);
  assert.throws(() => voice.resolveVoice({ ...v, engine: "http" as const, voice: undefined }, "en") && voice.synthesize(["Hi"], { ...v, engine: "http" }, "en"), /OPENAI_API_KEY/);
  assert.ok(Object.values(VOICE_MODELS).every((m) => m.url.startsWith("https://github.com/")));
  assert.ok(Object.values(CUTOUT_MODELS).every((m) => m.url.startsWith("https://github.com/")));
  const r = spawnSync(process.execPath, [cli, "setup", "list"], { encoding: "utf8", env: { ...process.env, OPM_HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /voice kokoro/);
  assert.match(r.stdout, /cutout isnet/);
  const bad = spawnSync(process.execPath, [cli, "setup", "voice", "nope"], { encoding: "utf8", env: { ...process.env, OPM_HOME: home } });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /unknown voice model "nope"/);
});

test("cutout without the add-on: the project is made with the photos as they are", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const out = tmp();
  try {
    const photo = path.join(root, "tests/fixtures/photos/bottle-on-white.jpg");
    assert.equal(wantsCutout(photo, "cluttered"), false);
    assert.equal(wantsCutout(photo, "all"), true);
    assert.equal(wantsCutout(path.join(base, "assets/hero.png"), "all"), false);
    const p = validateProduct(bottle({ cutout: "all", music: undefined, images: { hero: photo } }), base).product!;
    const g = generateProject(p, { outDir: path.join(out, "p"), format: "square" });
    assert.ok(g.notes.some((n) => /cutout: the background removal add-on is not installed/.test(n)), g.notes.join("\n"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("voiceover end to end with a command engine: scenes fit the voice, subtitles follow it, music ducks, cache reused", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const out = tmp();
  const calls = path.join(out, "calls.txt");
  try {
    const vo = { engine: "command", command: `${q(process.execPath)} ${q(fake)} {out} ${q(calls)}`, script: { outro: "Request a sample today. Mail us for prices." } };
    const p = validateProduct(bottle({ voiceover: vo, duration: 30 }), base).product!;
    const g = generateProject(p, { outDir: path.join(out, "a"), format: "landscape" });
    const meta = JSON.parse(readFileSync(path.join(g.dir, "meta.json"), "utf8"));
    const lines = meta.voiceover.lines as { scene: string; start: number; end: number; text: string }[];
    assert.ok(lines.length >= 6, JSON.stringify(lines));
    // Every sentence sits inside its scene, with the lead-in and the gap between sentences.
    for (const l of lines) {
      const sc = meta.scenes.find((s: { id: string }) => s.id === l.scene);
      assert.ok(l.start >= sc.start + voice.LEAD - 0.01 && l.end <= sc.start + sc.duration, `${l.text} ${l.start}-${l.end} in ${sc.id} ${sc.start}+${sc.duration}`);
      // fake TTS: 0.06 s per character (of the spoken text), silence trimmed
      assert.ok(l.end - l.start > 0.3);
    }
    assert.deepEqual(lines.filter((l) => l.scene === "outro").map((l) => l.text), ["Request a sample today.", "Mail us for prices."]);
    // Subtitles are the spoken sentences, at their times.
    const srt = readFileSync(path.join(g.dir, "captions.srt"), "utf8");
    assert.match(srt, /Mail us for prices\./);
    assert.ok(!/sales@tidewren/.test(srt));
    const first = lines[0]!;
    assert.match(srt, new RegExp(`^1\\n00:00:00,${String(Math.round(first.start * 1000)).padStart(3, "0")} --> `));
    const html = readFileSync(path.join(g.dir, "index.html"), "utf8");
    assert.match(html, /<audio id="voice" src="assets\/voice\.m4a"[^>]*data-track-index="2"/);
    assert.match(html, /<audio id="music" src="assets\/music-ducked\.m4a" data-start="0"[^>]*data-media-start="0"/);
    assert.ok(existsSync(path.join(g.dir, "assets/voice.m4a")));
    assert.ok(!existsSync(path.join(g.dir, "assets/music.m4a")));
    assert.ok(g.notes.some((n) => /voiceover: \d+ sentence\(s\), command/.test(n)), g.notes.join("\n"));
    // The voice track is as long as the video.
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(g.dir, "assets/voice.m4a")], { encoding: "utf8" });
    assert.ok(Math.abs(Number(probe.stdout) - g.duration) < 0.1, `${probe.stdout} vs ${g.duration}`);
    // A second format reuses the cached sentences.
    const n = readFileSync(calls, "utf8").trim().split("\n").length;
    generateProject(p, { outDir: path.join(out, "b"), format: "portrait" });
    assert.equal(readFileSync(calls, "utf8").trim().split("\n").length, n);
    // The spoken text has numbers in words.
    assert.match(readFileSync(calls, "utf8"), /seven hundred fifty milliliters/);
    // Without the voiceover the subtitles are the text on screen again.
    const g2 = generateProject(p, { outDir: path.join(out, "c"), format: "square", noVoiceover: true });
    assert.ok(!readFileSync(path.join(g2.dir, "index.html"), "utf8").includes('id="voice"'));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("voiceover in a short video: less important scenes stay quiet; a long scene keeps moving", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const out = tmp();
  try {
    const vo = { engine: "command", command: `${q(process.execPath)} ${q(fake)} {out}` };
    const p = validateProduct(bottle({ voiceover: vo, duration: 15, music: undefined }), base).product!;
    const g = generateProject(p, { outDir: path.join(out, "a"), format: "portrait" });
    assert.ok(g.notes.some((n) => /voiceover: no narration in .*specs/.test(n)), g.notes.join("\n"));
    assert.ok(g.duration <= 15 * 1.15, String(g.duration));
    const meta = JSON.parse(readFileSync(path.join(g.dir, "meta.json"), "utf8"));
    assert.ok(meta.voiceover.lines.some((l: { scene: string }) => l.scene === "intro"));
    assert.ok(meta.voiceover.lines.some((l: { scene: string }) => l.scene === "outro"));
    // Your own long line: the scene grows past its usual length, and a glow drifts across it.
    const long = "Double-wall vacuum insulation keeps cold drinks cold and hot drinks hot through a long day outdoors, on the trail or at work.";
    const p2 = validateProduct(bottle({ voiceover: { ...vo, script: { specs: long } }, music: undefined, shots: ["intro", "specs", "outro"] }), base).product!;
    const g2 = generateProject(p2, { outDir: path.join(out, "b"), format: "square" });
    const specs = JSON.parse(readFileSync(path.join(g2.dir, "meta.json"), "utf8")).scenes.find((s: { id: string }) => s.id === "specs");
    assert.ok(specs.duration > 8, String(specs.duration));
    const html = readFileSync(path.join(g2.dir, "compositions", readdirSync(path.join(g2.dir, "compositions")).find((f) => f.includes("specs"))!), "utf8");
    assert.match(html, /<div class="drift"/);
    assert.match(html, /fromTo\(S\+" \.drift"/);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("voiceover: a clip scene speaks faster or leaves sentences out instead of growing past its footage", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const out = tmp();
  try {
    cpSync(path.join(base, "assets"), path.join(out, "assets"), { recursive: true });
    const clip = path.join(out, "clip.mp4");
    spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30:duration=3", "-pix_fmt", "yuv420p", clip]);
    const vo = { engine: "command", command: `${q(process.execPath)} ${q(fake)} {out}`, script: { "clip-1": "This sentence is written to be far too long for three seconds of footage. And here is another one." } };
    const p = validateProduct(bottle({ voiceover: vo, music: undefined, clips: [{ src: clip }], shots: ["intro", "clips", "outro"] }), out).product!;
    const g = generateProject(p, { outDir: path.join(out, "p"), format: "square" });
    const meta = JSON.parse(readFileSync(path.join(g.dir, "meta.json"), "utf8"));
    const sc = meta.scenes.find((s: { id: string }) => s.id === "clip-1");
    assert.ok(sc.duration <= 3);
    assert.ok(g.notes.some((n) => /clip-1 is (too short|as long as its footage)/.test(n)), g.notes.join("\n"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
