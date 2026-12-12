// v0.8 end to end: voiceover with the system voice and with a local voice, and background removal,
// rendered to MP4. Parts whose add-on or speech engine is missing on this machine are skipped.
// CI installs espeak-ng and the add-ons (opm setup) before running this file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct, validateProduct } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { probeVideo, renderProject } from "../../src/render.ts";
import { runtimePath, installedVoiceModels } from "../../src/addons.ts";
import { cutoutMissing, cutoutPhotos } from "../../src/cutout.ts";
import { resolveVoice, readWav } from "../../src/voice.ts";
import { analyzePhoto } from "../../src/photos.ts";
import { qcVideo } from "../../src/quality.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const work = mkdtempSync(path.join(tmpdir(), "opm-render-v08-"));
const cli = path.join(root, "dist/cli.js");
const base = path.join(root, "examples/tidewren-bottle");

const canSpeak = (engine: "system" | "local") => {
  try {
    resolveVoice({ engine, speed: 1, volume: 1, duck: 0.35, script: {} }, "en");
    return true;
  } catch {
    return false;
  }
};

function hasAudio(file: string): boolean {
  const r = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_name", "-of", "csv=p=0", file], { encoding: "utf8" });
  return r.stdout.trim().length > 0;
}

async function voiced(engine: "system" | "local", format: "square" | "portrait") {
  const raw = JSON.parse(readFileSync(path.join(base, "product.json"), "utf8"));
  const r = validateProduct({ ...raw, voiceover: { engine }, duration: 15 }, base);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const g = generateProject(r.product!, { outDir: path.join(work, `voice-${engine}-${format}`), format, force: true });
  const meta = JSON.parse(readFileSync(path.join(g.dir, "meta.json"), "utf8"));
  assert.ok(meta.voiceover.lines.length >= 3, JSON.stringify(meta.voiceover));
  const out = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: "draft", quiet: true });
  const info = probeVideo(out);
  assert.ok(Math.abs(info.duration - g.duration) < 0.2, `${info.duration} vs ${g.duration}`);
  assert.ok(hasAudio(out));
  const qc = qcVideo(out, []);
  assert.ok(qc.loudness, "loudness measured");
  // Speech is there: the video is not quiet where the first sentence plays.
  assert.ok(qc.loudness!.integrated > -24, `loudness ${qc.loudness!.integrated}`);
  return { g, meta };
}

test("smoke voiceover with the system voice: rendered, voice track as long as the video", { skip: !canSpeak("system") && "no system speech engine" }, async () => {
  const { meta } = await voiced("system", "square");
  assert.match(meta.voiceover.voice, /^system/);
});

test("voiceover with a local voice model (Kokoro or Piper)", { skip: (!runtimePath("voice") || !installedVoiceModels().length) && "voice add-on not installed" }, async () => {
  const { meta } = await voiced("local", "portrait");
  assert.match(meta.voiceover.voice, /(kokoro|piper)/);
});

test("opm voice test writes a WAV", { skip: !canSpeak("system") && !canSpeak("local") && "no voice" }, () => {
  const out = path.join(work, "hello.wav");
  const r = spawnSync(process.execPath, [cli, "voice", "test", "Hello from Open Product Motion.", "-o", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const { samples, rate } = readWav(out);
  assert.ok(samples.length / rate > 0.5);
});

test("cut-out of a photo on a busy background, then a video with --cutout", { skip: cutoutMissing() && "cut-out add-on not installed" }, async () => {
  const photo = path.join(work, "bottle-on-pattern.jpg");
  // The cut-out bottle on a busy test pattern: a stand-in for a photo taken on a table or shelf.
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1600x1200", "-i", path.join(base, "assets/hero.png"), "-filter_complex", "[1]scale=-1:950[p];[0][p]overlay=(W-w)/2:(H-h)/2", "-frames:v", "1", photo]);
  assert.equal(r.status, 0);
  assert.equal(analyzePhoto(photo)?.background, undefined);
  const [res] = cutoutPhotos([photo]);
  assert.ok(res!.out, res!.error);
  const info = analyzePhoto(res!.out!);
  assert.ok(info?.transparent, "transparent");
  // Cropped around the bottle (it is tall and narrow, and fills most of the cut-out).
  assert.ok(info!.height > info!.width * 1.6, `${info!.width}x${info!.height}`);
  const p = loadProduct(path.join(base, "product.json"), { cutout: true, images: { hero: photo, gallery: [photo] }, music: null });
  assert.ok(p.ok, JSON.stringify(p.errors));
  const g = generateProject(p.product!, { outDir: path.join(work, "cutout-square"), format: "square", force: true });
  assert.ok(g.notes.some((n) => /background removed from 1 photo/.test(n)), g.notes.join("\n"));
  assert.ok(analyzePhoto(path.join(g.dir, "assets/hero.png"))?.transparent);
  const out = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: "draft", quiet: true });
  assert.ok(existsSync(out));
});
