import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import path from "node:path";
import type { Music } from "./schema.ts";

export class MusicError extends Error {}

/** Length of an audio file in seconds, or undefined when ffprobe is missing or cannot read it. */
export function audioDuration(file: string): number | undefined {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], {
    encoding: "utf8",
  });
  if (r.status !== 0) return undefined;
  const n = Number(r.stdout.trim());
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface PreparedMusic {
  /** Project-relative path. */
  src: string;
  start: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  notes: string[];
}

/**
 * Put the music into `<projectDir>/assets/`. When the track (from `start`) is shorter than the
 * video it is looped with ffmpeg so it lasts the whole video; fades are applied at render time.
 */
export function prepareMusic(m: Music, videoDuration: number, projectDir: string): PreparedMusic {
  const notes: string[] = [];
  const ext = path.extname(m.absPath).toLowerCase();
  const base = { volume: m.volume, fadeIn: m.fadeIn, fadeOut: m.fadeOut, notes };
  const len = audioDuration(m.absPath);
  if (len !== undefined && m.start >= len) {
    throw new MusicError(`music.start is ${m.start}s but "${m.input}" is only ${len.toFixed(1)}s long`);
  }
  if (len === undefined) notes.push(`could not read the length of "${m.input}" (is ffprobe installed?); if it is shorter than the video it will stop early`);
  if (len === undefined || len - m.start >= videoDuration) {
    copyFileSync(m.absPath, path.join(projectDir, "assets", `music${ext}`));
    return { src: `assets/music${ext}`, start: m.start, ...base };
  }
  const out = path.join(projectDir, "assets", "music.m4a");
  const r = spawnSync(
    "ffmpeg",
    ["-v", "error", "-y", "-stream_loop", "-1", "-ss", String(m.start), "-i", m.absPath, "-t", String(videoDuration), "-vn", "-c:a", "aac", "-b:a", "192k", out],
    { encoding: "utf8" },
  );
  if (r.status !== 0) {
    copyFileSync(m.absPath, path.join(projectDir, "assets", `music${ext}`));
    notes.push(`"${m.input}" is ${(len - m.start).toFixed(1)}s, shorter than the ${videoDuration}s video, and ffmpeg could not loop it; the music will stop early`);
    return { src: `assets/music${ext}`, start: m.start, ...base };
  }
  notes.push(`music is ${(len - m.start).toFixed(1)}s, looped to fill ${videoDuration}s`);
  return { src: "assets/music.m4a", start: 0, ...base };
}
