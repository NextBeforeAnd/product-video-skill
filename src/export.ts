import { spawnSync } from "node:child_process";
import { OpmError } from "./project.ts";

export const EXPORT_FORMATS = ["gif", "webm"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

function ffmpeg(args: string[], what: string) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new OpmError(`could not write ${what}: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
}

/**
 * Convert a rendered MP4. GIF: 12 fps, 540 px on the short side, one shared palette, no sound
 * (for previews and listings that take no video). WebM: VP9 video and Opus sound, same size.
 */
export function exportVideo(mp4: string, format: ExportFormat): string {
  const out = mp4.replace(/\.mp4$/i, "") + "." + format;
  if (format === "gif") {
    const scale = "scale='if(gt(iw,ih),-2,540)':'if(gt(iw,ih),540,-2)':flags=lanczos";
    ffmpeg(["-i", mp4, "-vf", `fps=12,${scale},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, "-loop", "0", out], out);
  } else {
    ffmpeg(["-i", mp4, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "32", "-row-mt", "1", "-deadline", "good", "-cpu-used", "4", "-c:a", "libopus", "-b:a", "128k", out], out);
  }
  return out;
}
