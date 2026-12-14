import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
  assert.match(bad.stderr, /list\|ffmpeg\|chrome\|voice\|cutout/);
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
