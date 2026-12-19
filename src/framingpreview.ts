// What the crop of a clip will follow, for the studio's preview: the face (opm setup face), the
// product or what moves, or the middle, and the parts tightening keeps. Worked out on a small copy
// of the clip's range, so it is quick.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { trackSubject, type FramePoint } from "./framing.ts";
import { faceReady, trackFace } from "./face.ts";
import { tightSpans } from "./tighten.ts";
import { PUNCH_IN } from "./clips.ts";

export interface FramingPreview {
  /** Pixel size of the source video. */
  width: number;
  height: number;
  /** What the crop follows. */
  method: "face" | "subject" | "point" | "center";
  /** Seconds from the clip's start; x and y as fractions of the frame. */
  path: FramePoint[];
  /** Tightened: the parts played, in seconds in the file. */
  spans?: { start: number; end: number }[];
  punchIn: number;
  punchAt: { x: number; y: number };
}

interface ClipLike {
  start?: number;
  duration?: number;
  sound?: boolean;
  framing?: unknown;
  tighten?: boolean;
  punchIn?: boolean;
  transcript?: { start: number; end: number; text: string }[];
}

export function framingPreview(file: string, c: ClipLike): FramingPreview | { error: string } {
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  let info: { streams?: { width?: number; height?: number }[]; format?: { duration?: string } } = {};
  try {
    info = JSON.parse(probe.stdout || "{}");
  } catch {
    // reported below
  }
  const width = info.streams?.[0]?.width;
  const height = info.streams?.[0]?.height;
  if (!width || !height) return { error: "could not read the video's size (ffprobe)" };
  const start = Math.max(0, Number(c.start) || 0);
  const total = Number(info.format?.duration) || start + 8;
  const length = Math.max(0.5, Math.min(total - start, Number(c.duration) || total - start, 60));
  const fixed = c.framing && typeof c.framing === "object" ? (c.framing as { x: number; y: number }) : undefined;
  const spans = c.sound && Array.isArray(c.transcript) && c.tighten !== false ? tightSpans(c.transcript, start, length) : undefined;
  const base = { width, height, punchIn: c.punchIn === false ? 1 : PUNCH_IN, punchAt: fixed ?? { x: 0.5, y: 0.4 }, ...(spans ? { spans } : {}) };
  if (c.framing === "center") return { ...base, method: "center", path: [{ t: 0, x: 0.5, y: 0.5 }] };
  if (fixed) return { ...base, method: "point", path: [{ t: 0, ...fixed }] };
  const tmp = mkdtempSync(path.join(os.tmpdir(), "opm-frame-"));
  try {
    const small = path.join(tmp, "range.mp4");
    const w = width >= height ? 640 : Math.round((640 * width) / height / 2) * 2;
    const h = width >= height ? Math.round((640 * height) / width / 2) * 2 : 640;
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(start), "-t", String(length), "-i", file, "-an", "-vf", `scale=${w}:${h},fps=8`, "-c:v", "libx264", "-preset", "ultrafast", small]);
    if (r.status !== 0) return { error: "could not read the clip with ffmpeg" };
    const face = c.sound && faceReady() ? trackFace(small, w, h) : undefined;
    if (face) return { ...base, method: "face", path: face };
    const subject = trackSubject(small, w, h);
    return subject ? { ...base, method: "subject", path: subject } : { ...base, method: "center", path: [{ t: 0, x: 0.5, y: 0.5 }] };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
