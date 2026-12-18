// Faces in a clip, for crops that follow whoever speaks (opm setup face). Optional: without the
// add-on, framing.ts follows the product or what moves, as before.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { faceModelFile, runtimePath } from "./addons.ts";
import { smoothPath, type FramePoint } from "./framing.ts";

/** A face found in one frame: its box as fractions of the frame (left, top, right, bottom) and how sure the model is. */
export type Face = [number, number, number, number, number];

const SAMPLE_FPS = 4;
const W = 320;
const H = 240;
/** Faces smaller than this share of the frame height are the crowd, not the speaker. */
const MIN_HEIGHT = 0.06;

export function faceReady(): boolean {
  return Boolean(runtimePath("cutout") && faceModelFile());
}

function workerPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const js = path.join(here, "face-worker.js");
  return existsSync(js) ? js : path.join(here, "face-worker.ts");
}

/**
 * The face to follow in each frame: the biggest one, but the one followed in the frame before keeps
 * its place while it is at least half as big (two people talking do not make the crop jump about).
 * Five or more faces is a crowd, and the frame gives no face. The point is a little below the middle of the face, so the head sits high in a tall crop.
 */
export function pickFaces(frames: Face[][]): ({ x: number; y: number } | undefined)[] {
  let prev: { x: number; y: number } | undefined;
  return frames.map((faces) => {
    const ok = faces.filter((f) => f[3] - f[1] >= MIN_HEIGHT);
    // Five or more faces is a crowd or a group photo: nobody in it is the one speaking.
    if (!ok.length || ok.length >= 5) return (prev = undefined);
    const area = (f: Face) => (f[2] - f[0]) * (f[3] - f[1]);
    const big = ok.reduce((a, b) => (area(b) > area(a) ? b : a));
    let pick = big;
    if (prev) {
      const p = prev;
      const near = ok.reduce((a, b) => (Math.hypot((b[0] + b[2]) / 2 - p.x, (b[1] + b[3]) / 2 - p.y) < Math.hypot((a[0] + a[2]) / 2 - p.x, (a[1] + a[3]) / 2 - p.y) ? b : a));
      if (area(near) >= area(big) / 2 && Math.hypot((near[0] + near[2]) / 2 - p.x, (near[1] + near[3]) / 2 - p.y) < 0.15) pick = near;
    }
    prev = { x: (pick[0] + pick[2]) / 2, y: (pick[1] + pick[3]) / 2 };
    return { x: prev.x, y: Math.min(1, prev.y + (pick[3] - pick[1]) * 0.25) };
  });
}

/**
 * Follow the face of whoever is on screen through a converted clip. Undefined when the add-on is
 * not installed, the model fails, or there is a face in fewer than half the frames (the caller then
 * follows the product as before).
 */
export function trackFace(file: string, width: number, height: number): FramePoint[] | undefined {
  if (!faceReady()) return undefined;
  // Fit the frame in 320×240 without stretching it; the bars are taken off the boxes afterwards.
  const s = Math.min(W / width, H / height);
  const cw = Math.min(W, Math.round(width * s / 2) * 2);
  const ch = Math.min(H, Math.round(height * s / 2) * 2);
  const ox = Math.floor((W - cw) / 2);
  const oy = Math.floor((H - ch) / 2);
  const tmp = mkdtempSync(path.join(os.tmpdir(), "opm-face-"));
  try {
    const frames = path.join(tmp, "frames.rgb");
    const dec = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `fps=${SAMPLE_FPS},scale=${cw}:${ch}:flags=area,pad=${W}:${H}:${ox}:${oy}`, "-f", "rawvideo", "-pix_fmt", "rgb24", frames]);
    if (dec.status !== 0) return undefined;
    const job = { runtime: runtimePath("cutout")!, model: faceModelFile()!, threads: Math.max(1, Math.min(4, os.availableParallelism())), frames };
    const r = spawnSync(process.execPath, [workerPath()], { input: JSON.stringify(job), encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60 * 1000 });
    const last = (r.stdout ?? "").trim().split("\n").pop() ?? "";
    let res: { ok?: boolean; faces?: Face[][] } = {};
    try {
      res = JSON.parse(last);
    } catch {
      return undefined;
    }
    if (r.status !== 0 || !res.ok || !res.faces) return undefined;
    const fx = (v: number) => Math.max(0, Math.min(1, (v * W - ox) / cw));
    const fy = (v: number) => Math.max(0, Math.min(1, (v * H - oy) / ch));
    const faces = res.faces.map((fs) => fs.map((f): Face => [fx(f[0]), fy(f[1]), fx(f[2]), fy(f[3]), f[4]]));
    return smoothPath(pickFaces(faces), SAMPLE_FPS, 1.5);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
