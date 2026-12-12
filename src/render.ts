import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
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
  /** HyperFrames resolution preset or WIDTHxHEIGHT, for output above 1080p (the layout is unchanged). */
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

/** Render a generated project folder to an MP4 with the pinned HyperFrames CLI. */
export async function renderProject(projectDir: string, opts: RenderOptions): Promise<string> {
  const dir = path.resolve(projectDir);
  if (!existsSync(path.join(dir, "index.html"))) {
    throw new OpmError(`${dir} has no index.html. Run "opm generate" first.`);
  }
  const out = path.resolve(opts.output);
  mkdirSync(path.dirname(out), { recursive: true });
  const quality = opts.quality ?? "standard";
  const args = ["render", dir, "-o", out, "--quality", quality];
  if (opts.fps) args.push("--fps", String(opts.fps));
  if (opts.workers) args.push("--workers", String(opts.workers));
  if (opts.resolution) args.push("--resolution", opts.resolution);
  await runHyperframes(args, { cwd: dir, quiet: opts.quiet });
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
