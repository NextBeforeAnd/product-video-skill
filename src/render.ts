import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { OpmError } from "./project.ts";
import { autoInstallAllowed, binDir, installFfmpeg, missingTools, useOpmBin } from "./ffmpeg.ts";

// FFmpeg installed by `opm setup ffmpeg` lives in <OPM_HOME>/bin: make it findable by every
// part of opm and by HyperFrames, after any FFmpeg the user installed.
useOpmBin();

const require = createRequire(import.meta.url);

export type Quality = "draft" | "standard" | "high";

export interface RenderOptions {
  output: string;
  quality?: Quality;
  fps?: number;
  workers?: number;
  quiet?: boolean;
  /**
   * HyperFrames resolution preset for output above 1080p (the layout is unchanged),
   * or feed-1440p / feed-4k for 4:5, which HyperFrames has no preset for.
   */
  resolution?: string;
}

/** Absolute path of the pinned HyperFrames CLI entry point in node_modules. */
export function hyperframesBin(): string {
  const pkgJson = require.resolve("hyperframes/package.json");
  return path.join(path.dirname(pkgJson), "bin", "hyperframes.mjs");
}

export function hfEnv(): NodeJS.ProcessEnv {
  // HyperFrames sends anonymous usage data by default; this tool opts out unless the user set the variable.
  return { HYPERFRAMES_NO_TELEMETRY: "1", ...process.env };
}

/** HyperFrames processes running now, stopped with opm on Ctrl+C. */
const children = new Set<ReturnType<typeof spawn>>();

export function runHyperframes(args: string[], opts: { cwd: string; quiet?: boolean }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [hyperframesBin(), ...args], {
      cwd: opts.cwd,
      env: hfEnv(),
      stdio: opts.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    children.add(child);
    let log = "";
    child.stdout?.on("data", (d) => (log += d));
    child.stderr?.on("data", (d) => (log += d));
    child.on("error", reject);
    child.on("close", (code) => {
      children.delete(child);
      if (code === 0) resolve();
      else reject(new OpmError(`hyperframes ${args[0]} exited with code ${code}${log ? "\n" + log.slice(-4000) : ""}`));
    });
  });
}

/** 4:5 sizes above 1080x1350: HyperFrames has no 4:5 preset, so the page itself is scaled. */
export const FEED_SCALE: Record<string, { width: number; height: number; scale: number }> = {
  "feed-1440p": { width: 1440, height: 1800, scale: 4 / 3 },
  "feed-4k": { width: 2160, height: 2700, scale: 2 },
};

/**
 * Copy a 4:5 project and make only its top composition larger, with the whole picture scaled
 * by a CSS transform. Scenes keep their 1080x1350 layout, so text and positions are unchanged,
 * and Chrome draws text and vector shapes sharply at the larger size. Photos and video clips
 * are drawn from their own pixels, so they are only as sharp as the files you gave.
 */
export function scaledFeedCopy(src: string, dest: string, size: { width: number; height: number; scale: number }): void {
  cpSync(src, dest, { recursive: true });
  const file = path.join(dest, "index.html");
  let html = readFileSync(file, "utf8");
  const root = /(<div id="root"[^>]*?)data-width="1080" data-height="1350"/;
  if (!root.test(html)) throw new OpmError(`${src} is not a 4:5 (1080x1350) project, so it cannot be rendered at 4:5 ${size.width}x${size.height}`);
  html = html.replace(root, `$1data-width="${size.width}" data-height="${size.height}"`);
  html = html.replace(/<meta name="viewport" content="width=1080, height=1350" \/>/, `<meta name="viewport" content="width=${size.width}, height=${size.height}" />`);
  const css = `      html, body { width: ${size.width}px !important; height: ${size.height}px !important; }\n      #root { transform: scale(${+size.scale.toFixed(6)}); transform-origin: 0 0; }\n    </style>`;
  const end = html.indexOf("</style>");
  if (end < 0) throw new OpmError(`${file} has no <style> block`);
  html = html.slice(0, end) + css.trimStart() + html.slice(end + "</style>".length);
  writeFileSync(file, html);
}

/** Before a render (and before the first render downloads Chrome): FFmpeg and FFprobe must run. */
export function requireFfmpeg(): void {
  const missing = missingTools();
  if (!missing.length) return;
  const how =
    process.platform === "win32"
      ? "Install it with: opm setup ffmpeg   (or: winget install --id Gyan.FFmpeg -e, then open a new terminal window and run the command again)."
      : process.platform === "darwin"
        ? "Install it with: opm setup ffmpeg   (or: brew install ffmpeg)"
        : "Install it with: opm setup ffmpeg   (or your package manager, for example: sudo apt install ffmpeg)";
  throw new OpmError(`${missing.join(" and ")} not found, and rendering needs FFmpeg (FFprobe comes with it). ${how} "opm doctor --fix" sets up everything rendering needs.`);
}

/**
 * Like requireFfmpeg, but when FFmpeg is missing it is downloaded into <OPM_HOME>/bin first
 * (once, about 50 MB), unless OPM_AUTO_INSTALL=0 or HYPERFRAMES_FFMPEG_PATH names your own.
 */
let installing: Promise<void> | undefined;

export async function ensureFfmpeg(log: (s: string) => void = (s) => console.error(s)): Promise<void> {
  if (installing) await installing;
  if (!missingTools().length) return;
  if (autoInstallAllowed()) {
    // batch --jobs renders several products at once: one download for all of them
    installing ??= (async () => {
      log(`FFmpeg is not installed; downloading it once into ${binDir()} (set OPM_AUTO_INSTALL=0 to stop this)`);
      try {
        await installFfmpeg(log);
      } catch (e) {
        log(`could not install FFmpeg: ${(e as Error).message}`);
      }
    })();
    await installing;
  }
  requireFfmpeg();
}

/** Videos being written now; Ctrl+C removes them before opm stops. */
const rendering = new Set<string>();
function onStop(): void {
  for (const c of children) c.kill();
  for (const f of rendering) removePart(f);
  process.exit(130);
}

/** Remove a temporary render output and the transaction folder HyperFrames writes it through. */
function removePart(f: string): void {
  rmSync(f, { force: true });
  const dir = path.dirname(f);
  const stem = `.${path.basename(f, ".mp4")}.hf-`;
  try {
    for (const n of readdirSync(dir)) if (n.startsWith(stem)) rmSync(path.join(dir, n), { recursive: true, force: true });
  } catch {
    // folder gone
  }
}

/** Render a generated project folder to an MP4 with the pinned HyperFrames CLI. */
export async function renderProject(projectDir: string, opts: RenderOptions): Promise<string> {
  const dir = path.resolve(projectDir);
  if (!existsSync(path.join(dir, "index.html"))) {
    throw new OpmError(`${dir} has no index.html. Run "opm generate" first.`);
  }
  await ensureFfmpeg();
  const out = path.resolve(opts.output);
  mkdirSync(path.dirname(out), { recursive: true });
  const quality = opts.quality ?? "standard";
  // Render to a temporary name next to the MP4 and rename it at the end, so a failed or stopped
  // render never leaves a half-written video (or an older one that looks new) behind.
  const part = path.join(path.dirname(out), `.${path.basename(out, ".mp4")}.rendering-${process.pid}.mp4`);
  rmSync(part, { force: true });
  rendering.add(part);
  if (rendering.size === 1) {
    process.on("SIGINT", onStop);
    process.on("SIGTERM", onStop);
  }
  const args = ["render", dir, "-o", part, "--quality", quality];
  if (opts.fps) args.push("--fps", String(opts.fps));
  if (opts.workers) args.push("--workers", String(opts.workers));
  let work = dir;
  let tmp: string | undefined;
  const feed = opts.resolution ? FEED_SCALE[opts.resolution] : undefined;
  if (feed) {
    tmp = mkdtempSync(path.join(os.tmpdir(), "opm-feed-"));
    work = path.join(tmp, "project");
    scaledFeedCopy(dir, work, feed);
    args[1] = work;
  } else if (opts.resolution) args.push("--resolution", opts.resolution);
  try {
    await runHyperframes(args, { cwd: work, quiet: opts.quiet });
    if (!existsSync(part)) throw new OpmError(`render finished but ${out} was not written`);
    rmSync(out, { force: true });
    renameSync(part, out);
  } finally {
    rendering.delete(part);
    if (rendering.size === 0) {
      process.off("SIGINT", onStop);
      process.off("SIGTERM", onStop);
    }
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    removePart(part);
  }
  return out;
}

export interface VideoInfo {
  width: number;
  height: number;
  duration: number;
  fps: number;
  codec: string;
}

/** Read resolution, duration and frame rate with ffprobe (installed alongside FFmpeg). */
export function probeVideo(file: string): VideoInfo {
  const r = spawnSync(
    "ffprobe",
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,codec_name,r_frame_rate:format=duration", "-of", "json", file],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new OpmError(`ffprobe failed on ${file}: ${r.stderr || r.error?.message}`);
  const j = JSON.parse(r.stdout);
  const s = j.streams[0];
  const [n, d] = String(s.r_frame_rate).split("/").map(Number);
  return {
    width: s.width,
    height: s.height,
    duration: Number(j.format.duration),
    fps: d ? n! / d : n!,
    codec: s.codec_name,
  };
}

export interface CheckFinding {
  severity?: string;
  code?: string;
  message?: string;
  [k: string]: unknown;
}

export interface CheckSection {
  ok: boolean;
  errorCount: number;
  warningCount: number;
  findings: CheckFinding[];
}

export interface CheckReport {
  ok: boolean;
  lint: CheckSection;
  runtime: CheckSection;
  layout: CheckSection;
  contrast: CheckSection;
  craft: CheckSection;
  [k: string]: unknown;
}

/** Run `hyperframes check --json` (lint, runtime, layout/overflow, contrast, craft) on a project folder. */
export function checkProject(projectDir: string): Promise<CheckReport> {
  const dir = path.resolve(projectDir);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [hyperframesBin(), "check", dir, "--json", "--no-cache"], {
      cwd: dir,
      env: hfEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", () => {
      const start = out.indexOf("{");
      try {
        resolve(JSON.parse(out.slice(start)) as CheckReport);
      } catch {
        reject(new OpmError(`hyperframes check did not return JSON:\n${(err || out).slice(-3000)}`));
      }
    });
  });
}
