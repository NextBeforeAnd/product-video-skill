import { spawnSync } from "node:child_process";

/** Where the product sits in a clip, as a fraction of the frame (0 left/top, 1 right/bottom), over time. */
export interface FramePoint {
  t: number;
  x: number;
  y: number;
}

/** What `"framing"` on a clip asks for: follow the product, keep the middle, or a fixed point. */
export type Framing = "auto" | "center" | { x: number; y: number };

const SAMPLE_FPS = 4;
/** Fastest pan, in frame widths a second: slower than this reads as a camera move, not a jump. */
const MAX_SPEED = 0.18;

/**
 * Where the product is in one small RGB frame, found by how far each pixel is from the color around
 * the edge (product footage is mostly shot on a plain table or backdrop). Undefined when the edge
 * is too busy to be a background, or nothing (or nearly everything) stands out from it.
 */
export function subjectCenter(rgb: Uint8Array, w: number, h: number): { x: number; y: number } | undefined {
  const er: number[] = [], eg: number[] = [], eb: number[] = [];
  const push = (i: number) => { er.push(rgb[i * 3]!); eg.push(rgb[i * 3 + 1]!); eb.push(rgb[i * 3 + 2]!); };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { push(y * w); push(y * w + w - 1); }
  const mid = (v: number[]) => v.slice().sort((a, b) => a - b)[v.length >> 1]!;
  const med = [mid(er), mid(eg), mid(eb)] as const;
  // How much of the edge matches its own median: a busy scene has no single background.
  let plain = 0;
  const n = er.length;
  for (let i = 0; i < n; i++) if (Math.abs(er[i]! - med[0]) + Math.abs(eg[i]! - med[1]) + Math.abs(eb[i]! - med[2]) < 60) plain++;
  if (plain / n < 0.55) return undefined;
  let sw = 0, sx = 0, sy = 0, on = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const d = Math.abs(rgb[i]! - med[0]) + Math.abs(rgb[i + 1]! - med[1]) + Math.abs(rgb[i + 2]! - med[2]);
      if (d < 70) continue;
      on++;
      sw += d; sx += d * (x + 0.5); sy += d * (y + 0.5);
    }
  }
  const share = on / (w * h);
  if (share < 0.01 || share > 0.75) return undefined;
  return { x: sx / sw / w, y: sy / sw / h };
}

/**
 * Where things move between two small RGB frames (people walking, a robot arm working): the
 * centroid of the pixels that changed, once the frame's overall change (light, a slow pan) is
 * taken away. For busy scenes, such as a trade show floor, where no plain background tells the
 * subject apart. Undefined when almost nothing or almost everything moved (a still shot, a whip pan).
 */
export function motionCenter(prev: Uint8Array, cur: Uint8Array, w: number, h: number): { x: number; y: number } | undefined {
  const n = w * h;
  const diff = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = prev[i * 3]! * 0.3 + prev[i * 3 + 1]! * 0.59 + prev[i * 3 + 2]! * 0.11;
    const b = cur[i * 3]! * 0.3 + cur[i * 3 + 1]! * 0.59 + cur[i * 3 + 2]! * 0.11;
    diff[i] = Math.abs(a - b);
  }
  const sorted = Array.from(diff).sort((x, y) => x - y);
  const base = sorted[n >> 1]!;
  const cut = Math.max(18, base * 2.5);
  let sw = 0, sx = 0, sy = 0, on = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = diff[y * w + x]! - cut;
      if (d <= 0) continue;
      on++;
      sw += d; sx += d * (x + 0.5); sy += d * (y + 0.5);
    }
  }
  const share = on / n;
  if (share < 0.004 || share > 0.6) return undefined;
  return { x: sx / sw / w, y: sy / sw / h };
}

/**
 * A steady path from per-frame guesses: gaps are filled from neighbours, outliers are taken out with a
 * running median, the rest is averaged over about a second, and no pan goes faster than MAX_SPEED.
 * Undefined when fewer than half the frames gave a guess (the clip is then kept centered). `window` is how many seconds are averaged.
 */
export function smoothPath(raw: ({ x: number; y: number } | undefined)[], fps = SAMPLE_FPS, window = 1): FramePoint[] | undefined {
  const known = raw.filter((p) => p !== undefined).length;
  if (raw.length === 0 || known < raw.length / 2) return undefined;
  const filled = raw.slice();
  for (let i = 0; i < filled.length; i++) {
    if (filled[i]) continue;
    let a = i - 1, b = i + 1;
    while (a >= 0 && !raw[a]) a--;
    while (b < raw.length && !raw[b]) b++;
    const pa = a >= 0 ? raw[a] : undefined, pb = b < raw.length ? raw[b] : undefined;
    if (pa && pb) { const k = (i - a) / (b - a); filled[i] = { x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k }; }
    else filled[i] = pa ?? pb;
  }
  const pts = filled as { x: number; y: number }[];
  const median = (k: "x" | "y", i: number) => {
    const v = pts.slice(Math.max(0, i - 2), i + 3).map((p) => p[k]).sort((a, b) => a - b);
    return v[v.length >> 1]!;
  };
  const med = pts.map((_, i) => ({ x: median("x", i), y: median("y", i) }));
  const r = Math.max(1, Math.round((fps * window) / 2));
  const avg = med.map((_, i) => {
    const k = Math.min(r, i, med.length - 1 - i);
    const w = med.slice(i - k, i + k + 1);
    return { x: w.reduce((s, p) => s + p.x, 0) / w.length, y: w.reduce((s, p) => s + p.y, 0) / w.length };
  });
  const step = MAX_SPEED / fps;
  const out: FramePoint[] = [];
  for (const [i, a] of avg.entries()) {
    const prev = out[i - 1];
    const lim = (v: number, p?: number) => (p === undefined ? v : Math.max(p - step, Math.min(p + step, v)));
    out.push({ t: Math.round((i / fps) * 100) / 100, x: lim(a.x, prev?.x), y: lim(a.y, prev?.y) });
  }
  return out;
}

/**
 * Follow the product through a converted clip: sample it with ffmpeg at a few frames a second, in a
 * small image, and smooth the guesses. Undefined when ffmpeg fails or the product can't be told
 * from the background reliably.
 */
export function trackSubject(file: string, width: number, height: number): FramePoint[] | undefined {
  const long = 96;
  const w = width >= height ? long : Math.max(8, Math.round((long * width) / height / 2) * 2);
  const h = width >= height ? Math.max(8, Math.round((long * height) / width / 2) * 2) : long;
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=${SAMPLE_FPS},scale=${w}:${h}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout?.length) return undefined;
  const size = w * h * 3;
  const at = (o: number) => new Uint8Array(r.stdout.buffer, r.stdout.byteOffset + o, size);
  const frames: ({ x: number; y: number } | undefined)[] = [];
  for (let o = 0; o + size <= r.stdout.length; o += size) frames.push(subjectCenter(at(o), w, h));
  const plain = smoothPath(frames);
  if (plain) return plain;
  // A busy scene: follow what moves instead (people, machines at work).
  const moving: ({ x: number; y: number } | undefined)[] = [undefined];
  for (let o = size; o + size <= r.stdout.length; o += size) moving.push(motionCenter(at(o - size), at(o), w, h));
  // slower, steadier: what moves jumps around more than a product on a table
  return smoothPath(moving, SAMPLE_FPS, 2);
}

/**
 * CSS object-position (percent, x and y) that puts a point of a `srcW`×`srcH` video as near the
 * middle of a `frameW`×`frameH` box as object-fit: cover allows.
 */
export function objectPosition(px: number, py: number, srcW: number, srcH: number, frameW: number, frameH: number): [number, number] {
  const s = Math.max(frameW / srcW, frameH / srcH);
  const axis = (c: number, src: number, frame: number) => {
    const over = src * s - frame;
    if (over < 1) return 50;
    return Math.round(Math.max(0, Math.min(1, (c * src * s - frame / 2) / over)) * 1000) / 10;
  };
  return [axis(px, srcW, frameW), axis(py, srcH, frameH)];
}

/**
 * Object-position keyframes for one format: only the points where the crop moves by a visible
 * amount (about half a percent), so a still product gives a single setting.
 */
export function positionKeys(path: FramePoint[], srcW: number, srcH: number, frameW: number, frameH: number, duration: number): { t: number; pos: [number, number] }[] {
  const keys: { t: number; pos: [number, number] }[] = [];
  for (const p of path) {
    if (p.t > duration) break;
    const pos = objectPosition(p.x, p.y, srcW, srcH, frameW, frameH);
    const last = keys[keys.length - 1];
    if (last && Math.abs(last.pos[0] - pos[0]) < 0.6 && Math.abs(last.pos[1] - pos[1]) < 0.6) continue;
    keys.push({ t: p.t, pos });
  }
  return keys;
}
