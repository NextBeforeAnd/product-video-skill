// Faces in a clip, for crops that follow whoever speaks (opm setup face). Optional: without the
// add-on, framing.ts follows the product or what moves, as before.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
export function trackFace(file: string, width: number, height: number, voices?: { who: number; start: number; end: number }[]): FramePoint[] | undefined {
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
    let points = pickFaces(faces);
    // Two or more people taking turns: follow the face whose mouth moves while each one talks.
    if (voices && new Set(voices.map((v) => v.who)).size > 1) {
      const raw = readFileSync(frames);
      const motion = mouthMotion(res.faces, raw, W, H);
      const active = activeFaces(faces, motion, voices, SAMPLE_FPS);
      if (active) points = points.map((p, i) => active[i] ?? p);
    }
    return smoothPath(points, SAMPLE_FPS, 1.5);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * How much the mouth of each face moves from the frame before: the mean change in brightness over
 * the lower part of its box (boxes as the model gave them, in the 320×240 frame). 0 for the first frame.
 */
export function mouthMotion(faces: Face[][], raw: Uint8Array, w: number, h: number): number[][] {
  const size = w * h * 3;
  const luma = (f: number, x: number, y: number) => {
    const i = f * size + (y * w + x) * 3;
    return raw[i]! * 0.3 + raw[i + 1]! * 0.59 + raw[i + 2]! * 0.11;
  };
  return faces.map((fs, f) =>
    fs.map((b) => {
      if (f === 0 || (f + 1) * size > raw.length) return 0;
      const x0 = Math.max(0, Math.floor(b[0] * w)), x1 = Math.min(w, Math.ceil(b[2] * w));
      const y0 = Math.max(0, Math.floor((b[1] + (b[3] - b[1]) * 0.55) * h)), y1 = Math.min(h, Math.ceil(b[3] * h));
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { sum += Math.abs(luma(f, x, y) - luma(f - 1, x, y)); n++; }
      return n ? sum / n : 0;
    }),
  );
}

/**
 * The face to follow in each frame while someone talks: faces are followed from frame to frame by
 * where they are, each voice is matched to the face whose mouth moves most while it talks, and that
 * face is the point. Undefined when fewer than two faces can be followed; a frame with no one talking,
 * or whose speaker's face is not in it, gives nothing (the biggest face is kept there).
 */
export function activeFaces(faces: Face[][], motion: number[][], voices: { who: number; start: number; end: number }[], fps: number): ({ x: number; y: number } | undefined)[] | undefined {
  // Tracks: a face joins the track whose last centre is nearest, within an eighth of the frame.
  const tracks: { x: number; y: number }[] = [];
  const trackOf: number[][] = faces.map((fs) =>
    fs.map((b) => {
      const c = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 };
      let best = -1, d = 0.125;
      tracks.forEach((t, k) => { const e = Math.hypot(t.x - c.x, t.y - c.y); if (e < d) { d = e; best = k; } });
      if (best < 0) { tracks.push(c); return tracks.length - 1; }
      tracks[best] = c;
      return best;
    }),
  );
  const seen = tracks.map((_, k) => trackOf.filter((ts) => ts.includes(k)).length);
  const steady = tracks.map((_, k) => k).filter((k) => seen[k]! >= faces.length * 0.3);
  if (steady.length < 2) return undefined;
  const whoAt = (i: number) => voices.find((v) => i / fps >= v.start && i / fps < v.end)?.who;
  // Each voice's face: the steady track whose mouth moved most, on average, while that voice talked.
  const faceOf = new Map<number, number>();
  for (const who of new Set(voices.map((v) => v.who))) {
    let best = -1, most = 0;
    for (const k of steady) {
      let sum = 0, n = 0;
      faces.forEach((_, i) => {
        if (whoAt(i) !== who) return;
        const j = trackOf[i]!.indexOf(k);
        if (j >= 0) { sum += motion[i]![j]!; n++; }
      });
      const avg = n ? sum / n : 0;
      if (avg > most) { most = avg; best = k; }
    }
    if (best >= 0) faceOf.set(who, best);
  }
  if (new Set(faceOf.values()).size < 2) return undefined;
  return faces.map((fs, i) => {
    const who = whoAt(i);
    const k = who !== undefined ? faceOf.get(who) : undefined;
    const j = k !== undefined ? trackOf[i]!.indexOf(k) : -1;
    if (j < 0) return undefined;
    const b = fs[j]!;
    return { x: (b[0] + b[2]) / 2, y: Math.min(1, (b[1] + b[3]) / 2 + (b[3] - b[1]) * 0.25) };
  });
}
