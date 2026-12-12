import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { OpmError } from "./project.ts";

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

function hfEnv(): NodeJS.ProcessEnv {
  // HyperFrames sends anonymous usage data by default; this tool opts out unless the user set the variable.
  return { HYPERFRAMES_NO_TELEMETRY: "1", ...process.env };
}

export function runHyperframes(args: string[], opts: { cwd: string; quiet?: boolean }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [hyperframesBin(), ...args], {
      cwd: opts.cwd,
      env: hfEnv(),
      stdio: opts.quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let log = "";
    child.stdout?.on("data", (d) => (log += d));
    child.stderr?.on("data", (d) => (log += d));
    child.on("error", reject);
    child.on("close", (code) => {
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
  const missing = (["ffmpeg", "ffprobe"] as const).filter((tool) => {
    const custom = process.env[`HYPERFRAMES_${tool.toUpperCase()}_PATH`];
    return spawnSync(custom || tool, ["-version"], { stdio: "ignore" }).status !== 0;
  });
  if (!missing.length) return;
  const how =
    process.platform === "win32"
      ? "Install it with: winget install --id Gyan.FFmpeg -e   then open a new terminal window and run the command again."
      : process.platform === "darwin"
        ? "Install it with: brew install ffmpeg"
        : "Install it with your package manager, for example: sudo apt install ffmpeg";
  throw new OpmError(`${missing.join(" and ")} not found, and rendering needs FFmpeg (FFprobe comes with it). ${how} "opm doctor" checks everything rendering needs.`);
}

/** Render a generated project folder to an MP4 with the pinned HyperFrames CLI. */
export async function renderProject(projectDir: string, opts: RenderOptions): Promise<string> {
  const dir = path.resolve(projectDir);
  if (!existsSync(path.join(dir, "index.html"))) {
    throw new OpmError(`${dir} has no index.html. Run "opm generate" first.`);
  }
  requireFfmpeg();
  const out = path.resolve(opts.output);
  mkdirSync(path.dirname(out), { recursive: true });
  const quality = opts.quality ?? "standard";
  const args = ["render", dir, "-o", out, "--quality", quality];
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
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
  if (!existsSync(out)) throw new OpmError(`render finished but ${out} was not written`);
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
