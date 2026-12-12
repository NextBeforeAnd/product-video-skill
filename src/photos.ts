import { spawnSync } from "node:child_process";
import { copyFileSync } from "node:fs";
import path from "node:path";

/** What a photo looks like at its edges, from a small decoded copy. */
export interface PhotoInfo {
  width: number;
  height: number;
  /** Has see-through pixels (a cut-out product). */
  transparent: boolean;
  /** Uniform border color of an opaque photo (a product shot on a plain background), as #RRGGBB. */
  background?: string;
  /** Box around everything that differs from the background, as fractions of width and height. */
  content?: { x: number; y: number; w: number; h: number };
}

const SAMPLE = 256;

function decode(file: string): { w: number; h: number; px: Buffer } | undefined {
  const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
  if (probe.status !== 0) return undefined;
  const [W, H] = probe.stdout.trim().split(",").map(Number);
  if (!W || !H) return undefined;
  const scale = Math.min(1, SAMPLE / Math.max(W, H));
  const w = Math.max(1, Math.round(W * scale));
  const h = Math.max(1, Math.round(H * scale));
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-frames:v", "1", "-vf", `scale=${w}:${h}`, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0 || r.stdout.length < w * h * 4) return undefined;
  return { w, h, px: r.stdout };
}

const hex = (c: number[]) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
const dist = (a: number[], b: number[]) => Math.max(Math.abs(a[0]! - b[0]!), Math.abs(a[1]! - b[1]!), Math.abs(a[2]! - b[2]!));

/** Look at a PNG, JPEG or WebP with FFmpeg. Undefined when FFmpeg is missing or cannot read it. */
export function analyzePhoto(file: string): PhotoInfo | undefined {
  if (path.extname(file).toLowerCase() === ".svg") return undefined;
  const d = decode(file);
  if (!d) return undefined;
  const { w, h, px } = d;
  const at = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return [px[i]!, px[i + 1]!, px[i + 2]!, px[i + 3]!];
  };
  let clear = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i]! < 250) clear++;
  const info: PhotoInfo = { width: w, height: h, transparent: clear > w * h * 0.005 };
  if (info.transparent) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (px[(y * w + x) * 4 + 3]! > 24) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 >= x0 && y1 >= y0) info.content = { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h };
    return info;
  }
  // Border ring, two pixels deep.
  const ring: number[][] = [];
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) if (y >= 0 && y < h) ring.push(at(x, y));
  for (let y = 2; y < h - 2; y++) for (const x of [0, 1, w - 2, w - 1]) if (x >= 0 && x < w) ring.push(at(x, y));
  const median = [0, 1, 2].map((k) => ring.map((p) => p[k]!).sort((a, b) => a - b)[ring.length >> 1]!);
  const close = ring.filter((p) => dist(p, median) <= 18).length;
  if (close < ring.length * 0.92) return info;
  info.background = hex(median);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (dist(at(x, y), median) > 28) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 >= x0 && y1 >= y0) info.content = { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h };
  return info;
}

export interface PreparedPhoto {
  /** Project-relative path. */
  src: string;
  /** Background color for opaque photos, so the layout can frame them on a matching card. */
  background?: string;
  trimmed: boolean;
}

/**
 * Copy a photo into the project. A photo on a plain background is cropped to its subject plus a
 * margin (so a small product in a big white frame fills its space) and reports its background color.
 */
export function preparePhoto(abs: string, destDir: string, base: string, trim = true): PreparedPhoto {
  const ext = path.extname(abs).toLowerCase();
  const name = base + ext;
  const out = { src: `assets/${name}`, trimmed: false };
  const info = analyzePhoto(abs);
  if (!info || info.transparent || !info.background) {
    copyFileSync(abs, path.join(destDir, name));
    return out;
  }
  const c = info.content;
  const margin = 0.06;
  if (trim && c && (c.w < 0.86 || c.h < 0.86)) {
    const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", abs], { encoding: "utf8" });
    const [W, H] = probe.stdout.trim().split(",").map(Number) as [number, number];
    const pad = margin * Math.max(c.w * W, c.h * H);
    const x = Math.max(0, Math.floor(c.x * W - pad));
    const y = Math.max(0, Math.floor(c.y * H - pad));
    const cw = Math.min(W - x, Math.ceil(c.w * W + 2 * pad));
    const ch = Math.min(H - y, Math.ceil(c.h * H + 2 * pad));
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", abs, "-frames:v", "1", "-vf", `crop=${cw}:${ch}:${x}:${y}`, ...(ext === ".png" ? [] : ["-q:v", "2"]), path.join(destDir, name)]);
    if (r.status === 0) return { ...out, background: info.background, trimmed: true };
  }
  copyFileSync(abs, path.join(destDir, name));
  return { ...out, background: info.background };
}
