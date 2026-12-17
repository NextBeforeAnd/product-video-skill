import { spawnSync } from "node:child_process";
import path from "node:path";
import type { Clip } from "./schema.ts";

export class ClipError extends Error {}

/**
 * Copy the part of a clip the video can use into the project as H.264 MP4, so every browser and
 * the renderer can decode it (MOV, HEVC and WebM sources included). The long side is capped at
 * 1920 px; sound is kept only when the clip asks for it.
 */
export function prepareClip(c: Clip, destDir: string, base: string, fix?: { vf: string[]; af: string[] }): string {
  const name = `${base}.mp4`;
  const out = path.join(destDir, name);
  const vf = [...(fix?.vf ?? []), "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))',fps=30,format=yuv420p"].join(",");
  const enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart"];
  if (c.spans?.length && c.sound) {
    // Tightened: the spoken parts one after another, each with a 20 ms fade so the cuts do not click.
    const t0 = c.spans[0]!.start;
    const t1 = c.spans[c.spans.length - 1]!.end;
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    const parts = c.spans.map((x, k) => {
      const a = r3(x.start - t0);
      const b = r3(x.end - t0);
      return `[0:v]trim=start=${a}:end=${b},setpts=PTS-STARTPTS[v${k}];[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${r3(Math.max(0, b - a - 0.02))}:d=0.02[a${k}]`;
    });
    const join = `${c.spans.map((_, k) => `[v${k}][a${k}]`).join("")}concat=n=${c.spans.length}:v=1:a=1[vc][ac]`;
    const graph = [...parts, join, `[vc]${vf}[vo]`, `[ac]${fix?.af.length ? fix.af.join(",") : "anull"}[ao]`].join(";");
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t0), "-t", String(r3(t1 - t0 + 0.05)), "-i", c.absPath, "-filter_complex", graph, "-map", "[vo]", "-map", "[ao]", ...enc, "-c:a", "aac", "-b:a", "160k", out], { encoding: "utf8" });
    if (r.status !== 0) throw new ClipError(`could not cut the pauses out of "${c.input}" with ffmpeg: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
    return `assets/${name}`;
  }
  const args = [
    "-v", "error", "-y",
    "-ss", String(c.start), "-t", String(c.length), "-i", c.absPath,
    "-vf", vf,
    ...enc,
    ...(c.sound ? [...(fix?.af.length ? ["-af", fix.af.join(",")] : []), "-c:a", "aac", "-b:a", "160k"] : ["-an"]),
    out,
  ];
  const r = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (r.status !== 0) throw new ClipError(`could not convert "${c.input}" with ffmpeg: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
  return `assets/${name}`;
}
