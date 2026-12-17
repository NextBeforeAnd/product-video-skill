import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Add-ons, FFmpeg and caches go to a fresh folder: nothing is installed there.
const home = mkdtempSync(path.join(tmpdir(), "opm-v09-home-"));
process.env.OPM_HOME = home;

const { validateProduct } = await import("../../src/schema.ts");
const { generateProject } = await import("../../src/project.ts");
const st = await import("../../src/soundtrack.ts");
const ff = await import("../../src/ffmpeg.ts");
const { ensureFfmpeg } = await import("../../src/render.ts");
const { scanFolder } = await import("../../src/view.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v09-"));
const cli = path.join(root, "dist/cli.js");
const base = path.join(root, "examples/tidewren-bottle");

/** The example bottle, without its music file unless asked. */
function bottle(extra: Record<string, unknown> = {}, keepMusic = false) {
  const raw = JSON.parse(readFileSync(path.join(base, "product.json"), "utf8"));
  delete raw.$schema;
  if (!keepMusic) delete raw.music;
  return { ...raw, ...extra };
}

const rms = (x: Float32Array, a = 0, b = x.length) => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, b - a));
};
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

// --- soundtrack -------------------------------------------------------------------------------

test("soundtrack: every mood makes music as long as the video, below -1 dBFS, the same each time", () => {
  for (const mood of st.MOODS) {
    const plan = st.planMusic(mood, 42, 12);
    const beat = 60 / plan.bpm;
    assert.ok(Math.abs(plan.beats[1]! - plan.beats[0]! - beat) < 1e-3, `${mood}: beats one beat apart`);
    const s = st.synthMusic(plan, 12, 42);
    assert.equal(s.l.length, 12 * 44100);
    assert.ok(peak(s.l) <= 0.9 && peak(s.r) <= 0.9, `${mood}: peak at most -1 dBFS`);
    assert.ok(rms(s.l) > 0.03, `${mood}: not silent`);
    // the last chord still sounds a little before the end, then the track is quieter at the very end
    assert.ok(rms(s.l, 10 * 44100, 11 * 44100) > 0.005, `${mood}: still playing near the end`);
    const again = st.synthMusic(st.planMusic(mood, 42, 12), 12, 42);
    assert.deepEqual(again.l.slice(0, 2000), s.l.slice(0, 2000), `${mood}: same product, same music`);
  }
  assert.equal(st.STYLE_MOOD.classic, "upbeat");
  assert.equal(st.STYLE_MOOD.premium, "elegant");
});

test("soundtrack: whooshes sound around each scene change and nowhere else", () => {
  const s = st.synthSfx([3, 7], 10, 1);
  const at = (t: number) => rms(s.l, Math.round((t - 0.3) * 44100), Math.round((t + 0.1) * 44100)) + rms(s.r, Math.round((t - 0.3) * 44100), Math.round((t + 0.1) * 44100));
  assert.ok(at(3) > 0.02 && at(7) > 0.02, "loud at the cuts");
  assert.ok(at(5) < at(3) / 20, "quiet between them");
  const wav = st.wavBytes(s);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.length, 44 + s.l.length * 4);
});

test("soundtrack and sfx: on by default; false, a mood, or settings; errors for bad values", () => {
  let r = validateProduct(bottle(), base);
  assert.ok(r.ok);
  assert.equal(r.product!.soundtrack, undefined);
  assert.equal(r.product!.sfx, undefined);
  r = validateProduct(bottle({ soundtrack: false, sfx: false }), base);
  assert.equal(r.product!.soundtrack, false);
  assert.equal(r.product!.sfx, false);
  r = validateProduct(bottle({ soundtrack: "calm", sfx: { volume: 0.2 } }), base);
  assert.deepEqual(r.product!.soundtrack, { mood: "calm", volume: 0.8 });
  assert.deepEqual(r.product!.sfx, { volume: 0.2 });
  r = validateProduct(bottle({ soundtrack: { mood: "bold", volume: 0.9, tempo: 3 } }), base);
  assert.deepEqual(r.product!.soundtrack, { mood: "bold", volume: 0.9 });
  assert.ok(r.warnings.some((w) => w.path === "soundtrack.tempo"));
  r = validateProduct(bottle({ soundtrack: "jazzy" }), base);
  assert.ok(!r.ok && r.errors.some((e) => e.path === "soundtrack" && /upbeat, calm, bold, elegant/.test(e.message)), JSON.stringify(r.errors));
  r = validateProduct(bottle({ sfx: { volume: 5 } }), base);
  assert.ok(!r.ok && r.errors.some((e) => e.path === "sfx.volume"));
});

test("generate: music made in the style's mood with cuts on its beat, whooshes on their own track", () => {
  const r = validateProduct(bottle({ style: "industrial" }), base);
  const dir = path.join(tmp(), "p");
  const g = generateProject(r.product!, { outDir: dir, format: "square" });
  const html = readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(html, /<audio id="music" src="assets\/music\.(m4a|wav)"[^>]*data-volume="0.8"/);
  assert.match(html, /<audio id="sfx" src="assets\/sfx\.(m4a|wav)"[^>]*data-track-index="3"/);
  const meta = JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8"));
  assert.equal(meta.soundtrack.mood, "bold");
  const beat = 60 / meta.soundtrack.bpm;
  const onBeat = meta.scenes.slice(1).filter((s: { start: number }) => Math.abs(s.start / beat - Math.round(s.start / beat)) * beat < 0.04).length;
  assert.ok(onBeat >= 1, `at least one cut on the beat (${onBeat})`);
  assert.ok(g.notes.some((n) => n.startsWith("soundtrack: bold music")), g.notes.join("\n"));
  rmSync(path.dirname(dir), { recursive: true });
});

test("generate: your own music file wins; soundtrack and sfx false give a silent video", () => {
  const own = validateProduct(bottle({}, true), base);
  let dir = path.join(tmp(), "own");
  generateProject(own.product!, { outDir: dir, format: "square" });
  assert.equal(JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8")).soundtrack, undefined, "no music made when you bring yours");
  assert.match(readFileSync(path.join(dir, "index.html"), "utf8"), /<audio id="sfx"/, "whooshes also play over your music");
  rmSync(path.dirname(dir), { recursive: true });

  const quiet = validateProduct(bottle({ soundtrack: false, sfx: false }), base);
  dir = path.join(tmp(), "q");
  generateProject(quiet.product!, { outDir: dir, format: "square" });
  assert.doesNotMatch(readFileSync(path.join(dir, "index.html"), "utf8"), /<audio/);
  assert.ok(!existsSync(path.join(dir, "assets", "music.m4a")) && !existsSync(path.join(dir, "assets", "music.wav")));
  rmSync(path.dirname(dir), { recursive: true });

  // CLI: --soundtrack and --sfx (the lamp example has no music file)
  const lamp = path.join(root, "examples/brightquill-lamp/product.json");
  const out = tmp();
  const gen = (name: string, ...more: string[]) => spawnSync(process.execPath, [cli, "generate", lamp, "--format", "square", "--out", path.join(out, name), ...more], { encoding: "utf8" });
  let c = gen("a", "--soundtrack", "off", "--sfx", "off");
  assert.equal(c.status, 0, c.stderr);
  assert.doesNotMatch(readFileSync(path.join(out, "a", "index.html"), "utf8"), /<audio/);
  c = gen("b", "--soundtrack", "calm");
  assert.equal(c.status, 0, c.stderr);
  assert.equal(JSON.parse(readFileSync(path.join(out, "b", "meta.json"), "utf8")).soundtrack.mood, "calm");
  c = gen("c", "--soundtrack", "loud");
  assert.notEqual(c.status, 0);
  assert.match(c.stderr, /--soundtrack must be on, off or a mood/);
  rmSync(out, { recursive: true });
});

// --- FFmpeg without a manual install ---------------------------------------------------------

test("ffmpeg: a pinned download with a checksum for each supported computer", () => {
  for (const p of ["win32-x64", "darwin-x64", "darwin-arm64", "linux-x64", "linux-arm64"]) {
    for (const t of ["ffmpeg", "ffprobe"]) assert.match(ff.FFMPEG_BUILD.sha256[`${t}-${p}`] ?? "", /^[0-9a-f]{64}$/, `${t}-${p}`);
  }
  assert.equal(ff.buildPlatform("win32", "x64"), "win32-x64");
  assert.equal(ff.buildPlatform("win32", "arm64"), undefined);
  assert.equal(ff.buildPlatform("freebsd", "x64"), undefined);
});

test("ffmpeg: opm's bin folder goes to the end of PATH, once", () => {
  const env: NodeJS.ProcessEnv = { PATH: ["/usr/bin", "/bin"].join(path.delimiter) };
  ff.useOpmBin(env);
  ff.useOpmBin(env);
  const parts = env.PATH!.split(path.delimiter);
  assert.equal(parts.at(-1), ff.binDir());
  assert.equal(parts.filter((p) => p === ff.binDir()).length, 1);
  assert.equal(parts[0], "/usr/bin", "an FFmpeg you installed yourself comes first");
});

test("ffmpeg: setup --from installs programs from a folder, and refuses a folder without them", { skip: process.platform === "win32" ? "needs a .exe on Windows" : false }, async () => {
  const src = tmp();
  for (const t of ["ffmpeg", "ffprobe"]) {
    writeFileSync(path.join(src, t), `#!/bin/sh\necho "${t} version 9.9-test"\n`);
    chmodSync(path.join(src, t), 0o755);
  }
  const lines: string[] = [];
  const got = await ff.installFfmpeg((l) => lines.push(l), { from: src });
  assert.equal(got.ffmpeg, path.join(home, "bin", "ffmpeg"));
  assert.ok(existsSync(got.ffprobe));
  assert.deepEqual(ff.installedFfmpeg(), got);
  assert.ok(lines.some((l) => l.includes("FFmpeg installed") && l.includes("9.9-test")), lines.join("\n"));
  // a second call keeps it
  const again: string[] = [];
  await ff.installFfmpeg((l) => again.push(l));
  assert.match(again.join("\n"), /already installed/);
  const empty = tmp();
  await assert.rejects(ff.installFfmpeg(() => {}, { from: empty, force: true }), /has neither ffmpeg/);
  assert.ok(existsSync(got.ffmpeg), "a failed reinstall leaves the working one in place");
  rmSync(path.join(home, "bin"), { recursive: true });
  rmSync(src, { recursive: true });
  rmSync(empty, { recursive: true });
});

test("ffmpeg: with OPM_AUTO_INSTALL=0 a missing FFmpeg is reported with opm setup ffmpeg, nothing is downloaded", async () => {
  const saved = { path: process.env.HYPERFRAMES_FFMPEG_PATH, auto: process.env.OPM_AUTO_INSTALL };
  process.env.HYPERFRAMES_FFMPEG_PATH = path.join(tmpdir(), "no-such-ffmpeg-here");
  process.env.OPM_AUTO_INSTALL = "0";
  try {
    assert.equal(ff.autoInstallAllowed(), false);
    await assert.rejects(ensureFfmpeg(() => assert.fail("nothing should be downloaded")), /not found[\s\S]*opm setup ffmpeg/);
  } finally {
    if (saved.path === undefined) delete process.env.HYPERFRAMES_FFMPEG_PATH;
    else process.env.HYPERFRAMES_FFMPEG_PATH = saved.path;
    if (saved.auto === undefined) delete process.env.OPM_AUTO_INSTALL;
    else process.env.OPM_AUTO_INSTALL = saved.auto;
  }
  // naming your own FFmpeg also turns the download off
  process.env.HYPERFRAMES_FFMPEG_PATH = "/somewhere/ffmpeg";
  try {
    assert.equal(ff.autoInstallAllowed(), false);
  } finally {
    if (saved.path === undefined) delete process.env.HYPERFRAMES_FFMPEG_PATH;
    else process.env.HYPERFRAMES_FFMPEG_PATH = saved.path;
  }
});

test("setup list and doctor name FFmpeg; setup knows ffmpeg and chrome", () => {
  const r = spawnSync(process.execPath, [cli, "setup", "list"], { encoding: "utf8", env: { ...process.env, OPM_HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ffmpeg/);
  assert.match(r.stdout, /opm setup ffmpeg/);
  const bad = spawnSync(process.execPath, [cli, "setup", "nope"], { encoding: "utf8", env: { ...process.env, OPM_HOME: home } });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /list\|ffmpeg\|chrome\|voice\|speech\|cutout/);
});

// --- nothing half-written left behind --------------------------------------------------------

test("view: a video still being written (hidden temporary file) is not listed", () => {
  const dir = tmp();
  writeFileSync(path.join(dir, "done.mp4"), "x");
  writeFileSync(path.join(dir, ".done.rendering-123.mp4"), "x");
  mkdirSync(path.join(dir, "sub"));
  const v = scanFolder(dir);
  const names = JSON.stringify(v);
  assert.match(names, /done\.mp4/);
  assert.doesNotMatch(names, /rendering-123/);
  rmSync(dir, { recursive: true });
});

test("make: a second run over its own output needs no --force", () => {
  const out = tmp();
  const args = [cli, "make", path.join(base, "product.json"), "--format", "square", "--generate-only", "--skip-check", "--out", out];
  let r = spawnSync(process.execPath, args, { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  r = spawnSync(process.execPath, args, { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  rmSync(out, { recursive: true });
});

// --- word-by-word captions -------------------------------------------------------------------

const cap = await import("../../src/captions.ts");

test("captions: words keep their punctuation; Chinese is split into words, not characters", () => {
  assert.deepEqual(cap.splitWords("Keeps drinks cold, for 24 hours.", "en"), ["Keeps ", "drinks ", "cold, ", "for ", "24 ", "hours."]);
  const zh = cap.splitWords("保冷二十四小时，保温十二小时。", "zh-CN");
  assert.equal(zh.join(""), "保冷二十四小时，保温十二小时。");
  assert.ok(zh.length >= 3 && zh.length < 14, zh.join("|"));
  assert.ok(zh.some((w) => w.endsWith("，")), "the comma stays on its word");
});

test("captions: words are spread over the voiced part of each sentence and grouped into short lines", () => {
  const rate = 1000;
  const samples = new Int16Array(3000);
  for (let i = 500; i < 2500; i++) samples[i] = 8000 * Math.sin(i);
  const r = cap.voicedRange(samples, rate)!;
  assert.ok(Math.abs(r[0] - 0.5) < 0.02 && Math.abs(r[1] - 2.5) < 0.02, JSON.stringify(r));
  const placed = [
    { start: 1, end: 3, text: "Cold for a whole day.", file: "/no/such.wav", scene: "a" },
    { start: 4, end: 5, text: "Light.", file: "/no/such.wav", scene: "b" },
  ];
  const words = cap.wordTimes(placed, "en");
  assert.equal(words.length, 6);
  assert.equal(words[0]!.start, 1);
  assert.ok(Math.abs(words[4]!.end - 3) < 0.01);
  for (let i = 1; i < 5; i++) assert.ok(words[i]!.start >= words[i - 1]!.start, "in order");
  const chunks = cap.chunkWords(words, 12);
  assert.ok(chunks.length >= 3, JSON.stringify(chunks.map((c) => c.words.map((w) => w.text).join(""))));
  assert.equal(chunks.at(-1)!.words[0]!.text, "Light.", "a new sentence starts a new line");
  for (const c of chunks) assert.ok(c.end > c.start);
  assert.equal(cap.highlightColor("#0B1F3A"), "#FFD84D", "a dark accent is not used on the dark box");
  assert.equal(cap.highlightColor("#F2C14E"), "#F2C14E");
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

test("captions: with a voiceover they become their own composition on top; without one, a note", { skip: hasFfmpeg ? false : "the voiceover needs FFmpeg" }, () => {
  const fake = path.join(root, "tests/fixtures/voice/fake-tts.mjs");
  const vo = { engine: "command", command: `"${process.execPath}" "${fake}" {out}` };
  const r = validateProduct(bottle({ voiceover: vo, captions: { position: "middle" } }), base);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(r.product!.captions, { position: "middle", size: 1 });
  const dir = path.join(tmp(), "c");
  const g = generateProject(r.product!, { outDir: dir, format: "portrait" });
  const html = readFileSync(path.join(dir, "index.html"), "utf8");
  assert.match(html, /<div id="captions" class="scene-mount captions-mount" data-track-kind="captions" data-composition-id="captions" data-composition-src="compositions\/captions.html"[^>]*data-track-index="4"/);
  assert.match(html, /\.captions-mount \{ z-index: 50/);
  const comp = readFileSync(path.join(dir, "compositions", "captions.html"), "utf8");
  assert.match(comp, /window.__timelines\["captions"\] = tl/);
  assert.match(comp, /className:"w on"/);
  assert.match(comp, /visibility:"visible"/);
  assert.ok(g.notes.some((n) => /captions: \d+ caption line/.test(n)), g.notes.join("\n"));
  rmSync(path.dirname(dir), { recursive: true });

  const silent = validateProduct(bottle({ captions: true }), base);
  const d2 = path.join(tmp(), "s");
  const g2 = generateProject(silent.product!, { outDir: d2, format: "portrait" });
  assert.ok(!existsSync(path.join(d2, "compositions", "captions.html")));
  assert.ok(g2.notes.some((n) => n.startsWith("captions: word-by-word captions follow the voiceover")));
  rmSync(path.dirname(d2), { recursive: true });

  const bad = validateProduct(bottle({ captions: { position: "top", size: 3 } }), base);
  assert.ok(!bad.ok);
  assert.ok(bad.errors.some((e) => e.path === "captions.position") && bad.errors.some((e) => e.path === "captions.size"));
});

// --- translate -------------------------------------------------------------------------------

const tr = await import("../../src/translate.ts");
const { createServer } = await import("node:http");

test("translate: only text is collected, and the translation keeps the shape product.json expects", () => {
  const raw = JSON.parse(readFileSync(path.join(root, "examples/tidewren-bottle-pro/product.json"), "utf8"));
  const texts = tr.collectTexts(raw);
  assert.equal(texts.name, raw.name);
  assert.ok(texts["features.0"]);
  assert.ok(texts["specs.0.label"] && texts["specs.0.value"]);
  assert.equal(texts["cta.headline"], "Request a sample");
  assert.ok(!Object.keys(texts).some((k) => /(^brand|\.src$|\.file$|\.url$|\.author$|cta\.detail|\.image$)/.test(k)), Object.keys(texts).join(", "));
  assert.ok(!Object.values(texts).some((v) => /@|https?:|\.png$/.test(v)));
  const t = tr.buildTranslation(raw, { "specs.1.value": "X", "features.0": "F0", "compare.rows.3.values.0": "标准口" });
  assert.equal((t.specs as unknown[]).length, raw.specs.length, "objects keep their positions");
  assert.deepEqual((t.specs as unknown[])[0], {});
  assert.equal(((t.specs as Record<string, string>[])[1]!).value, "X");
  assert.equal((t.features as string[]).length, raw.features.length, "a list of strings stays complete");
  assert.equal((t.features as string[])[1], raw.features[1]);
});

test("translate: numbers the translation lost are pointed out", () => {
  const issues = tr.numberIssues({ a: "750 ml", b: "Ships in 25 days", c: "1,000 pcs", d: "Hi" }, { a: "750 毫升", b: "二十五天内发货", c: "1000 件" });
  assert.deepEqual(issues, ['b: 25 not found in "二十五天内发货"', "d: not translated"]);
});

test("translate: engine from flags or OPM_LLM_*; Claude by default", () => {
  assert.deepEqual(tr.resolveEngine({}, {}), { engine: "anthropic", model: "claude-opus-5-5" });
  assert.deepEqual(tr.resolveEngine({ url: "http://127.0.0.1:11434/v1/chat/completions", model: "qwen3" }, {}), { engine: "openai", model: "qwen3", url: "http://127.0.0.1:11434/v1/chat/completions", keyEnv: "OPM_LLM_API_KEY or OPENAI_API_KEY", jsonMode: true });
  assert.deepEqual(tr.resolveEngine({}, { OPM_LLM_URL: "http://x/v1/chat/completions", OPM_LLM_MODEL: "m" }), { engine: "openai", model: "m", url: "http://x/v1/chat/completions", keyEnv: "OPM_LLM_API_KEY or OPENAI_API_KEY", jsonMode: true });
  assert.throws(() => tr.resolveEngine({ engine: "openai" }, {}), /needs a model name/);
  assert.throws(() => tr.resolveEngine({ engine: "palm" }, {}), /must be one of anthropic, openai/);
});

test("translate: CLI against an OpenAI-compatible endpoint writes marked translations that make a video in that language", async () => {
  const seen: { auth?: string; body?: { model: string; messages: { role: string; content: string }[] } } = {};
  const server = createServer((req, res) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      seen.auth = req.headers.authorization;
      seen.body = JSON.parse(b);
      const input = JSON.parse(seen.body!.messages[1]!.content) as Record<string, string>;
      // a stand-in translator: tags each text, and loses one number on purpose
      const out = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, k === "specs.0.value" ? "七百五十毫升" : `译 ${v}`]));
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const dir = tmp();
  const raw = JSON.parse(readFileSync(path.join(base, "product.json"), "utf8"));
  delete raw.translations;
  writeFileSync(path.join(dir, "product.json"), JSON.stringify({ ...raw, $schema: undefined }, null, 2));
  // paths in the example are relative to its folder
  const fix = JSON.parse(readFileSync(path.join(dir, "product.json"), "utf8"));
  const abs = (p: string) => path.join(base, p);
  fix.images.hero = abs(fix.images.hero);
  fix.images.gallery = fix.images.gallery?.map((g: string | { src: string }) => (typeof g === "string" ? abs(g) : { ...g, src: abs(g.src) }));
  fix.images.details = fix.images.details?.map((d: { src: string }) => ({ ...d, src: abs(d.src) }));
  if (fix.brand?.logo) fix.brand.logo = abs(fix.brand.logo);
  if (fix.music?.src) fix.music.src = abs(fix.music.src);
  writeFileSync(path.join(dir, "product.json"), JSON.stringify(fix, null, 2));
  try {
    const run = (...a: string[]) =>
      new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
        import("node:child_process").then(({ spawn }) => {
          const p = spawn(process.execPath, [cli, ...a], { env: { ...process.env, OPM_LLM_API_KEY: "test-key", OPM_LLM_URL: "", OPM_LLM_MODEL: "" } });
          let stdout = "";
          let stderr = "";
          p.stdout.on("data", (d) => (stdout += d));
          p.stderr.on("data", (d) => (stderr += d));
          p.on("close", (status) => resolve({ status, stdout, stderr }));
        });
      });
    const file = path.join(dir, "product.json");
    const r = await run("translate", file, "--to", "zh-CN,en", "--url", `http://127.0.0.1:${port}/v1/chat/completions`, "--model", "test-model");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /✓ zh-CN: \d+ text\(s\) translated/);
    assert.match(r.stdout, /= en: the product is written in this language/);
    assert.match(r.stdout, /check: specs\.0\.value: 750 not found/);
    assert.equal(seen.auth, "Bearer test-key");
    assert.equal(seen.body!.model, "test-model");
    assert.match(seen.body!.messages[0]!.content, /Keep every number exactly as written/);
    const saved = JSON.parse(readFileSync(file, "utf8"));
    const zh = saved.translations["zh-CN"];
    assert.equal(zh.name, `译 ${raw.name}`);
    assert.equal(zh.machineTranslated.by, "test-model");
    assert.ok(zh.machineTranslated.check.some((c: string) => c.startsWith("specs.0.value")));
    // a second run leaves it alone
    const again = await run("translate", file, "--to", "zh-CN", "--url", `http://127.0.0.1:${port}/v1/chat/completions`, "--model", "test-model");
    assert.match(again.stdout, /= zh-CN: already translated/);
    // the product loads in Chinese, with a warning to have it checked
    const v = validateProduct(saved, dir, { lang: "zh-CN" });
    assert.ok(v.ok, JSON.stringify(v.errors));
    assert.equal(v.product!.name, `译 ${raw.name}`);
    assert.ok(v.warnings.some((w) => w.path === "translations.zh-CN" && /machine translated by test-model[\s\S]*check it/.test(w.message)), JSON.stringify(v.warnings));
  } finally {
    server.close();
    rmSync(dir, { recursive: true });
  }
});

// --- framing ----------------------------------------------------------------------------------
const fr = await import("../../src/framing.ts");

/** A plain frame of `w`×`h` with a red square of side `s` centered at (cx, cy) pixels. */
function frame(w: number, h: number, cx: number, cy: number, s: number, bg = 245) {
  const f = new Uint8Array(w * h * 3).fill(bg);
  for (let y = Math.round(cy - s / 2); y < cy + s / 2; y++) for (let x = Math.round(cx - s / 2); x < cx + s / 2; x++) { const i = (y * w + x) * 3; f[i] = 220; f[i + 1] = 20; f[i + 2] = 30; }
  return f;
}

test("framing: the product is found against a plain background; a busy frame gives no guess", () => {
  const c = fr.subjectCenter(frame(96, 54, 70, 20, 12), 96, 54)!;
  assert.ok(Math.abs(c.x - 70 / 96) < 0.02 && Math.abs(c.y - 20 / 54) < 0.03, JSON.stringify(c));
  const noise = new Uint8Array(96 * 54 * 3).map((_, i) => (i * 2654435761) % 251);
  assert.equal(fr.subjectCenter(noise, 96, 54), undefined);
  assert.equal(fr.subjectCenter(frame(96, 54, 48, 27, 0), 96, 54), undefined, "nothing stands out");
});

test("framing: the path fills gaps, ignores a one-frame jump, and pans no faster than the limit", () => {
  const raw = [0.2, 0.2, undefined, 0.2, 0.9, 0.2, 0.2, 0.8, 0.8, 0.8, 0.8, 0.8].map((x) => (x === undefined ? undefined : { x, y: 0.5 }));
  const p = fr.smoothPath(raw)!;
  assert.equal(p.length, raw.length);
  assert.ok(p[4]!.x < 0.4, `outlier kept: ${p[4]!.x}`);
  for (let i = 1; i < p.length; i++) assert.ok(Math.abs(p[i]!.x - p[i - 1]!.x) <= 0.18 / 4 + 1e-9);
  assert.equal(fr.smoothPath([undefined, undefined, { x: 0.5, y: 0.5 }]), undefined, "mostly unsure: centered");
});

test("framing: object-position puts the product mid-frame as far as the crop allows", () => {
  // 16:9 footage in a 9:16 frame: only x can move.
  assert.deepEqual(fr.objectPosition(0.5, 0.5, 1920, 1080, 1080, 1920), [50, 50]);
  assert.deepEqual(fr.objectPosition(0, 0.2, 1920, 1080, 1080, 1920), [0, 50]);
  const [x] = fr.objectPosition(0.3, 0.5, 1920, 1080, 1080, 1920);
  // Scaled width 3413; the 1080 window centered on 0.3 starts at 484 of 2333 overflow.
  assert.ok(Math.abs(x - 20.8) < 0.2, String(x));
  const keys = fr.positionKeys([{ t: 0, x: 0.5, y: 0.5 }, { t: 0.25, x: 0.5005, y: 0.5 }, { t: 0.5, x: 0.7, y: 0.5 }], 1920, 1080, 1080, 1920, 5);
  assert.equal(keys.length, 2, "a still product gives one setting");
});

test("framing: a clip of another shape follows the product in the video; center and a fixed point are kept", { skip: hasFfmpeg ? false : "needs FFmpeg" }, () => {
  const dir = tmp();
  const clip = path.join(dir, "move.mp4");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=white:s=640x360:d=4:r=30[bg];color=c=red:s=80x80:d=4:r=30[box];[bg][box]overlay=x='40+t*120':y=150", "-pix_fmt", "yuv420p", clip]);
  assert.equal(r.status, 0, String(r.stderr));
  const make = (framing: unknown, format: "portrait" | "landscape" = "portrait") => {
    const out = path.join(dir, `out-${JSON.stringify(framing)}-${format}`.replace(/[^a-z0-9-]/gi, ""));
    const r = validateProduct(bottle({ clips: [{ src: clip, ...(framing === undefined ? {} : { framing }) }], shots: ["intro", "clips", "outro"], soundtrack: false, sfx: false }), base);
    assert.ok(r.product, JSON.stringify(r.errors));
    const res = generateProject(r.product, { outDir: out, format });
    return { html: readFileSync(path.join(out, "index.html"), "utf8") + readdirSafe(path.join(out, "compositions")), notes: res.notes };
  };
  const auto = make(undefined);
  const moves = auto.html.match(/objectPosition:"[\d.]+% 50%"/g) ?? [];
  assert.ok(moves.length >= 3, `expected a pan, got ${moves.length}`);
  assert.ok(auto.notes.some((n) => /clips\[0\]\.framing: followed the product/.test(n)), auto.notes.join("\n"));
  assert.ok(!make("center").html.includes("objectPosition"));
  assert.match(make({ x: 0.9, y: 0.5 }).html, /objectPosition:"100% 50%"/);
  assert.ok(!make(undefined, "landscape").html.includes("objectPosition"), "same shape: nothing to crop");
});

function readdirSafe(d: string) {
  return existsSync(d) ? readdirSync(d).map((f) => readFileSync(path.join(d, f), "utf8")).join("\n") : "";
}

test("framing: a bad value is an error that says what is allowed", { skip: hasFfmpeg ? false : "needs ffprobe" }, () => {
  const r = validateProduct(bottle({ clips: [{ src: path.join(root, "examples/tidewren-bottle-plus/assets/bottle-turn.mp4"), framing: "left" }] }), base);
  assert.ok(r.errors.some((e) => e.path === "clips[0].framing" && /"auto", "center"/.test(e.message)), JSON.stringify(r.errors));
});
