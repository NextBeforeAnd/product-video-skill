import { spawnSync } from "node:child_process";

/**
 * Footage from different phones, cameras and AI video tools rarely looks or sounds alike: one clip
 * is warmer, one darker, one much louder. Each clip is measured (FFmpeg signalstats and ebur128) and
 * nudged toward the middle of the set: brightness, saturation and color cast for the picture, a
 * fixed gain for the sound. The changes are small and capped, so a clip keeps its own character.
 */

export interface ClipLook {
  /** Mean luma, 0-255 (8-bit). */
  y: number;
  /** Mean chroma, 128 is neutral. */
  u: number;
  v: number;
  /** Mean saturation, 0-~180. */
  sat: number;
}

export interface ClipMeasure {
  look?: ClipLook;
  /** Integrated loudness, LUFS; undefined without sound (or silence). */
  lufs?: number;
}

export interface ClipFix {
  /** FFmpeg video filters to put before the scale (empty when the clip is left as it is). */
  vf: string[];
  /** FFmpeg audio filters. */
  af: string[];
  /** What changed, for the notes. */
  said: string[];
}

/** Loudness speech and clip sound are brought to (the voiceover's level). */
export const TARGET_LUFS = -16;

const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const r2 = (x: number) => Math.round(x * 100) / 100;

/** The picture of a clip, two frames a second at 320 px: mean luma, chroma and saturation. */
export function measureLook(file: string, start: number, length: number): ClipLook | undefined {
  const r = spawnSync("ffmpeg", [
    "-v", "error", "-ss", String(start), "-t", String(length), "-i", file,
    "-vf", "fps=2,scale=320:-2,signalstats,metadata=print:file=-", "-an", "-f", "null", "-",
  ], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) return undefined;
  const pick = (key: string) => [...String(r.stdout).matchAll(new RegExp(`lavfi\\.signalstats\\.${key}=([\\d.]+)`, "g"))].map((m) => Number(m[1]));
  const y = pick("YAVG");
  const u = pick("UAVG");
  const v = pick("VAVG");
  const sat = pick("SATAVG");
  if (!y.length || y.length !== u.length || u.length !== v.length) return undefined;
  return { y: avg(y), u: avg(u), v: avg(v), sat: sat.length ? avg(sat) : 0 };
}

/** Integrated loudness of the part of the clip that is used, or undefined (no sound, silence, no FFmpeg). */
export function measureLoudness(file: string, start: number, length: number): number | undefined {
  const r = spawnSync("ffmpeg", [
    "-v", "info", "-nostats", "-ss", String(start), "-t", String(length), "-i", file,
    "-vn", "-af", "ebur128=framelog=quiet", "-f", "null", "-",
  ], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) return undefined;
  const all = [...String(r.stderr).matchAll(/I:\s+(-?[\d.]+|-inf)\s+LUFS/g)];
  const last = all.at(-1)?.[1];
  const n = Number(last);
  return Number.isFinite(n) && n > -60 ? n : undefined;
}

/**
 * The fix for each clip, toward the middle of the set. The picture is matched only when there are
 * two or more clips (one clip has nothing to match); sound is brought to TARGET_LUFS on its own.
 */
export function matchFixes(m: ClipMeasure[]): ClipFix[] {
  const looks = m.map((x) => x.look).filter((x): x is ClipLook => !!x);
  const target = looks.length >= 2 ? { y: median(looks.map((l) => l.y)), u: median(looks.map((l) => l.u)), v: median(looks.map((l) => l.v)), sat: median(looks.map((l) => l.sat)) } : undefined;
  return m.map((x) => {
    const fix: ClipFix = { vf: [], af: [], said: [] };
    const l = x.look;
    if (target && l) {
      // Brightness: eq's brightness is a shift of luma as a share of full range. Capped at ±10%.
      const dy = target.y - l.y;
      const eq: string[] = [];
      if (Math.abs(dy) >= 8) {
        const b = r2(clamp(dy / 255, -0.1, 0.1));
        eq.push(`brightness=${b}`);
        fix.said.push(b > 0 ? "brighter" : "darker");
      }
      if (l.sat > 4 && target.sat > 4) {
        const s = target.sat / l.sat;
        if (Math.abs(s - 1) >= 0.12) {
          const k = r2(clamp(s, 0.75, 1.3));
          eq.push(`saturation=${k}`);
          fix.said.push(k > 1 ? "more color" : "less color");
        }
      }
      if (eq.length) fix.vf.push(`eq=${eq.join(":")}`);
      // Color cast: shift the chroma planes toward the set's, capped at ±10 (of 255).
      const du = Math.round(clamp(target.u - l.u, -10, 10));
      const dv = Math.round(clamp(target.v - l.v, -10, 10));
      if (Math.abs(du) >= 3 || Math.abs(dv) >= 3) {
        const sh = (d: number) => (Math.abs(d) >= 3 ? `clip(val${d >= 0 ? "+" : ""}${d},16,240)` : "val");
        fix.vf.push(`format=yuv420p,lutyuv=u='${sh(du)}':v='${sh(dv)}'`);
        // V up is redder, down is greener-blue; U up is bluer, down is yellower.
        fix.said.push(dv - du > 0 ? "warmer" : "cooler");
      }
    }
    if (x.lufs !== undefined) {
      const g = r2(clamp(TARGET_LUFS - x.lufs, -12, 12));
      if (Math.abs(g) >= 2) {
        fix.af.push(`volume=${g}dB`, "alimiter=limit=0.95");
        fix.said.push(`sound ${g > 0 ? "+" : ""}${g} dB`);
      }
    }
    return fix;
  });
}

/**
 * Cleaner speech for a clip of someone talking on a noisy floor: rumble below 80 Hz goes, steady
 * noise (fans, crowd hum, air conditioning) is taken down by the FFT denoiser that learns it as it
 * goes, and the voice gets a little presence around 3 kHz. Runs before the loudness match.
 */
export const DENOISE = ["highpass=f=80", "afftdn=nr=12:nf=-30:tn=1", "equalizer=f=3000:t=q:w=1:g=2"];
