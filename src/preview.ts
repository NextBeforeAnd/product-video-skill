import { spawnSync } from "node:child_process";
import { readJson } from "./json.ts";
import { existsSync, readFileSync, renameSync, rmSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { OpmError } from "./project.ts";
import { runHyperframes } from "./render.ts";

export interface ProjectMeta {
  name: string;
  format: string;
  duration: number;
  coverAt: number;
  scenes: { id: string; shot: string; start: number; duration: number }[];
}

export function readMeta(projectDir: string): ProjectMeta {
  const file = path.join(path.resolve(projectDir), "meta.json");
  if (!existsSync(file)) throw new OpmError(`${projectDir} has no meta.json. Run "opm generate" first.`);
  const m = readJson(file) as Partial<ProjectMeta>;
  if (!m.scenes || m.coverAt === undefined) throw new OpmError(`${file} was written by an older version. Run "opm generate --force" again.`);
  return m as ProjectMeta;
}

/** One moment per scene when everything has come in and the scene has not started to leave. */
export function previewTimes(meta: ProjectMeta): number[] {
  return meta.scenes.map((s) => +(s.start + Math.max(s.duration * 0.5, s.duration - 0.6)).toFixed(2));
}

/**
 * Still frames of a generated project without rendering the video: one per scene plus a
 * contact sheet. Returns the folder; the sheet is contact-sheet.jpg inside it.
 */
export async function previewProject(projectDir: string, outDir?: string, quiet = true): Promise<{ dir: string; sheet: string; sheets: string[]; frames: string[] }> {
  const dir = path.resolve(projectDir);
  const meta = readMeta(dir);
  const out = path.resolve(outDir ?? `${dir.replace(/[\\/]+$/, "")}-preview`);
  rmSync(out, { recursive: true, force: true });
  await runHyperframes(["snapshot", dir, "--at", previewTimes(meta).join(","), "--no-end", "-o", out], { cwd: dir, quiet });
  const files = readdirSync(out).sort();
  const frames = files.filter((f) => f.endsWith(".png")).map((f) => path.join(out, f));
  // More than nine frames are spread over contact-sheet-1.jpg, contact-sheet-2.jpg and so on.
  const sheets = files.filter((f) => /^contact-sheet.*\.jpg$/.test(f)).map((f) => path.join(out, f));
  return { dir: out, sheet: sheets[0] ?? path.join(out, "contact-sheet.jpg"), sheets, frames };
}

/** Cover image (PNG, full resolution) from a rendered MP4, at the project's cover moment. */
export function coverFromVideo(video: string, at: number, out: string): string {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", video, "-frames:v", "1", out], { encoding: "utf8" });
  if (r.status !== 0) throw new OpmError(`could not write the cover image ${out}: ${r.stderr.trim()}`);
  return out;
}

/** Cover image from a generated project, without rendering the video. */
export async function coverFromProject(projectDir: string, out: string, at?: number): Promise<string> {
  const dir = path.resolve(projectDir);
  const meta = readMeta(dir);
  const tmp = path.join(path.dirname(path.resolve(out)), `.opm-cover-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  try {
    await runHyperframes(["snapshot", dir, "--at", String(at ?? meta.coverAt), "--no-end", "-o", tmp], { cwd: dir, quiet: true });
    const png = readdirSync(tmp).find((f) => f.endsWith(".png"));
    if (!png) throw new OpmError("snapshot wrote no frame");
    renameSync(path.join(tmp, png), path.resolve(out));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return path.resolve(out);
}
