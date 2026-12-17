// `opm footage`: look through a folder of video footage (for example clips made with an AI video
// generator), split it into shots, check each shot's picture (soft, dark, washed out, static,
// sudden jumps), optionally have a vision model look at a few frames of each shot (what it shows,
// which selling point it fits, visible flaws such as warped hands or garbled text, the best part
// to keep), and choose the shots for the video. Writes a report and a contact sheet, and with
// --write puts the chosen shots into product.json "clips" with their start and length.
// Only still frames are sent to the model, never the video files; --engine none sends nothing.
import Anthropic from "@anthropic-ai/sdk";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readJson } from "./json.ts";
import { LIMITS, probeMedia, VIDEO_EXTENSIONS } from "./schema.ts";
import { engineKey, httpError, PROVIDERS, resolveEngine, type Engine } from "./translate.ts";

export class FootageError extends Error {}

/** Shortest piece of footage worth a scene, and the longest a clip scene can be (plan.ts TIMING.clips.max). */
export const MIN_SHOT = 1.5;
export const MAX_SHOT = 8;
/** Frames trimmed off each end of a shot, so a cut or a generator's first frames are not used. */
const EDGE = 0.2;

export interface TechCheck {
  /** FFmpeg blurdetect average; higher is softer (a sharp test pattern measures about 5). */
  blur: number;
  /** Average brightness, 0-255. */
  brightness: number;
  /** Median change between samples a quarter second apart, 0-255; 0 is a still picture. */
  motion: number;
  /** Largest change between two samples, for sudden jumps and flashes. */
  jump: number;
  /**
   * Camera shake: median jitter of the picture against its own smoothed path, in pixels of a
   * 480 px wide frame per 1/30 s (a steady pan is about 0.5, a hand-held phone 1-2, a badly shaking
   * camera 8 or more). Absent when FFmpeg has no vidstabdetect.
   */
  shake?: number;
  /** The longest steady part of a shaky shot [start, end] in seconds of the file, when there is one. */
  steady?: [number, number];
  flags: string[];
  /** 0-1, 1 is clean. */
  score: number;
}

export interface AiReview {
  description: string;
  /** 0-1: how clearly the product is shown. */
  product: number;
  /** Index of the selling point (features) the shot shows best, or null. */
  feature: number | null;
  /** 1-10 overall usefulness for a product ad. */
  quality: number;
  /** Visible flaws: warped hands or objects, garbled text, the product changing shape, flicker... */
  defects: string[];
  /** The part worth keeping, as shares of the shot (0-1). */
  keepFrom: number;
  keepTo: number;
  /** With a theme: the model's draft caption for the shot. */
  caption?: string;
  /** How close the camera is: a wide view of the place, a medium shot, or a close-up of a detail. */
  scale?: "wide" | "medium" | "close";
  /** 0-1: how much the shot grabs attention in the first seconds of a feed. */
  hook?: number;
}

export interface Shot {
  id: string;
  /** Path of the source file, as given (relative to the footage folder). */
  source: string;
  absPath: string;
  start: number;
  end: number;
  width?: number;
  height?: number;
  tech: TechCheck;
  /** Still frames of the shot (JPEG), at about 20%, 50% and 80%. */
  frames: string[];
  ai?: AiReview;
  /** 0-1 ranking score. */
  score: number;
  /** Why it was not chosen, when it was not. */
  rejected?: string;
  /** The part to use: start in the source file and length. */
  keep: { start: number; length: number };
}

export interface FootageReport {
  folder: string;
  engine: string;
  files: { source: string; duration: number; shots: number; error?: string }[];
  shots: Shot[];
  chosen: string[];
  notes: string[];
}

// --- measuring ---------------------------------------------------------------------------------

function ff(args: string[]): string {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw new FootageError(`could not run ffmpeg: ${r.error.message}. Run "opm setup ffmpeg" or "opm doctor --fix"`);
  return r.stderr ?? "";
}

/** Times of the hard cuts in a file (FFmpeg scdet). */
export function parseCuts(stderr: string): number[] {
  const out: number[] = [];
  for (const m of stderr.matchAll(/lavfi\.scd\.time[:=]\s*([\d.]+)/g)) {
    const t = Number(m[1]);
    if (Number.isFinite(t) && !out.some((x) => Math.abs(x - t) < 0.05)) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

export function detectCuts(file: string, threshold = 10): number[] {
  return parseCuts(ff(["-i", file, "-map", "0:v:0", "-vf", `scale=320:-2,scdet=threshold=${threshold},metadata=print`, "-an", "-f", "null", "-"]));
}

/** Shots [start, end] from the cuts, without pieces shorter than MIN_SHOT. */
export function splitShots(duration: number, cuts: number[]): [number, number][] {
  const edges = [0, ...cuts.filter((c) => c > 0.05 && c < duration - 0.05), duration];
  const out: [number, number][] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const a = edges[i]!;
    const b = edges[i + 1]!;
    if (b - a >= MIN_SHOT) out.push([a, b]);
  }
  return out;
}

export interface Sample {
  t: number;
  blur: number;
  y: number;
  ydif: number;
}

/** Per-sample values from FFmpeg's metadata=print output. */
export function parseSamples(stderr: string): Sample[] {
  const out: Sample[] = [];
  let cur: Partial<Sample> | undefined;
  for (const line of stderr.split("\n")) {
    const f = /pts_time:([\d.]+)/.exec(line);
    if (f) {
      if (cur?.t !== undefined) out.push({ t: cur.t, blur: cur.blur ?? NaN, y: cur.y ?? NaN, ydif: cur.ydif ?? NaN });
      cur = { t: Number(f[1]) };
      continue;
    }
    if (!cur) continue;
    const b = /lavfi\.blur=([\d.]+)/.exec(line);
    if (b) cur.blur = Number(b[1]);
    const y = /lavfi\.signalstats\.YAVG=([\d.]+)/.exec(line);
    if (y) cur.y = Number(y[1]);
    const d = /lavfi\.signalstats\.YDIF=([\d.]+)/.exec(line);
    if (d) cur.ydif = Number(d[1]);
  }
  if (cur?.t !== undefined) out.push({ t: cur.t, blur: cur.blur ?? NaN, y: cur.y ?? NaN, ydif: cur.ydif ?? NaN });
  return out;
}

export function sampleFile(file: string): Sample[] {
  return parseSamples(ff(["-i", file, "-map", "0:v:0", "-vf", "fps=4,scale=480:-2,blurdetect=block_width=32:block_height=32,signalstats,metadata=print", "-an", "-f", "null", "-"]));
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The picture checks of one shot from the samples inside it. */
export function techCheck(samples: Sample[], start: number, end: number, sh?: { shake: number; steady?: [number, number] }): TechCheck {
  const inside = samples.filter((s) => s.t >= start + EDGE && s.t <= end - EDGE);
  const use = inside.length ? inside : samples.filter((s) => s.t >= start && s.t <= end);
  const blur = mean(use.map((s) => s.blur).filter(Number.isFinite));
  const brightness = mean(use.map((s) => s.y).filter(Number.isFinite));
  // the first sample of a shot compares with the shot before it
  const difs = use.slice(1).map((s) => s.ydif).filter(Number.isFinite);
  const motion = median(difs);
  const jump = difs.length ? Math.max(...difs) : 0;
  const flags: string[] = [];
  let score = 1;
  if (blur > 8) {
    flags.push("very soft");
    score -= 0.45;
  } else if (blur > 6.8) {
    flags.push("soft");
    score -= 0.2;
  }
  if (brightness < 55) {
    flags.push("dark");
    score -= 0.45;
  } else if (brightness > 225) {
    flags.push("washed out");
    score -= 0.45;
  }
  if (Number.isFinite(motion) && motion < 0.15) {
    flags.push("still picture");
    score -= 0.2;
  }
  if (difs.length >= 3 && jump > 18 && jump > 5 * Math.max(motion, 1)) {
    flags.push("sudden jump or flash");
    score -= 0.3;
  }
  let shake: number | undefined;
  let steady: [number, number] | undefined;
  if (sh) {
    shake = sh.shake;
    if (sh.shake > SHAKY) {
      if (sh.steady) {
        steady = sh.steady;
        flags.push(`shaky; steady ${sh.steady[0].toFixed(1)}-${sh.steady[1].toFixed(1)} s kept`);
        score -= 0.1;
      } else {
        flags.push("shaky camera");
        score -= 0.45;
      }
    } else if (sh.steady && sh.steady[1] - sh.steady[0] < end - start - 1) {
      // steady overall, but a shaky stretch: keep the steady part when it is long enough
      steady = sh.steady;
      flags.push(`shaky stretch; steady ${sh.steady[0].toFixed(1)}-${sh.steady[1].toFixed(1)} s kept`);
    }
  }
  const r = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
  return { blur: r(blur), brightness: r(brightness), motion: r(motion), jump: r(jump), ...(shake !== undefined ? { shake } : {}), ...(steady ? { steady } : {}), flags, score: r(Math.max(0, score)) };
}

// --- camera shake ----------------------------------------------------------------------------------

/** Jitter above this (see TechCheck.shake) is a shaky camera; below STEADY it is steady enough to use. */
export const SHAKY = 4;
export const STEADY = 2.5;

let vidstab: boolean | undefined;
/** Whether this FFmpeg has vidstabdetect (static builds and most packages do). */
export function hasVidstab(): boolean {
  if (vidstab === undefined) {
    const r = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
    vidstab = r.status === 0 && /\bvidstabdetect\b/.test(r.stdout ?? "");
  }
  return vidstab;
}

/** Per-frame global motion [dx, dy] from a vidstabdetect result file (median of its local motions). */
export function parseTransforms(text: string): [number, number][] {
  const med = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
  };
  const out: [number, number][] = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("Frame ")) continue;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const m of line.matchAll(/\(LM (-?\d+) (-?\d+) /g)) {
      xs.push(Number(m[1]));
      ys.push(Number(m[2]));
    }
    out.push(xs.length ? [med(xs), med(ys)] : [0, 0]);
  }
  return out;
}

/**
 * Jitter per frame: how far each frame's motion is from the average motion around it (a quarter
 * second each way at 30 fps), so steady pans and zooms count as steady and only shake remains.
 * Scaled to 30 fps.
 */
export function jitter(motion: [number, number][], fps: number): number[] {
  const w = Math.max(2, Math.round(fps / 8));
  const scale = fps / 30;
  return motion.map((d, i) => {
    const lo = Math.max(0, i - w);
    const hi = Math.min(motion.length, i + w + 1);
    let mx = 0;
    let my = 0;
    for (let k = lo; k < hi; k++) {
      mx += motion[k]![0];
      my += motion[k]![1];
    }
    mx /= hi - lo;
    my /= hi - lo;
    return Math.hypot(d[0] - mx, d[1] - my) * scale;
  });
}

/** Jitter per frame of a whole file (one pass at 480 px wide), or undefined without vidstabdetect. */
export function shakeTrace(file: string, tmpDir: string): { fps: number; jitter: number[] } | undefined {
  if (!hasVidstab()) return undefined;
  // a plain file name in the working folder: a drive letter's colon would break the filter options
  const name = `shake-${Math.random().toString(36).slice(2)}.trf`;
  const trf = path.join(tmpDir, name);
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-v", "error", "-y", "-i", path.resolve(file), "-map", "0:v:0", "-vf", `scale=480:-2,vidstabdetect=result=${name}:shakiness=5`, "-an", "-f", "null", "-"], { encoding: "utf8", cwd: tmpDir });
  if (r.status !== 0 || !existsSync(trf)) return undefined;
  const motion = parseTransforms(readFileSync(trf, "utf8"));
  rmSync(trf, { force: true });
  const p = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8" });
  const [n, d] = String(p.stdout ?? "30/1").trim().split("/").map(Number);
  const fps = d ? n! / d : n || 30;
  return { fps: Number.isFinite(fps) && fps > 0 ? fps : 30, jitter: jitter(motion, Number.isFinite(fps) && fps > 0 ? fps : 30) };
}

/** Median jitter of [start, end], and the longest part of at least MIN_SHOT whose half-second average stays under STEADY. */
export function shakeOf(trace: { fps: number; jitter: number[] }, start: number, end: number): { shake: number; steady?: [number, number] } {
  const i0 = Math.max(0, Math.floor(start * trace.fps));
  const i1 = Math.min(trace.jitter.length, Math.ceil(end * trace.fps));
  const js = trace.jitter.slice(i0, i1);
  if (!js.length) return { shake: 0 };
  const sorted = [...js].sort((a, b) => a - b);
  const shake = sorted[sorted.length >> 1]!;
  // half-second rolling average
  const w = Math.max(1, Math.round(trace.fps / 4));
  const roll = js.map((_, i) => {
    const lo = Math.max(0, i - w);
    const hi = Math.min(js.length, i + w + 1);
    let s = 0;
    for (let k = lo; k < hi; k++) s += js[k]!;
    return s / (hi - lo);
  });
  let best: [number, number] | undefined;
  let runStart = -1;
  for (let i = 0; i <= roll.length; i++) {
    const ok = i < roll.length && roll[i]! < STEADY;
    if (ok && runStart < 0) runStart = i;
    if (!ok && runStart >= 0) {
      const a = (i0 + runStart) / trace.fps;
      const b = (i0 + i) / trace.fps;
      if (b - a >= MIN_SHOT && (!best || b - a > best[1] - best[0])) best = [a, b];
      runStart = -1;
    }
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { shake: r2(shake), ...(best ? { steady: [r2(best[0]), r2(best[1])] as [number, number] } : {}) };
}

export function extractFrame(file: string, t: number, out: string, width = 640): boolean {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-vf", `scale='min(${width},iw)':-2`, "-q:v", width > 640 ? "2" : "4", out], { encoding: "utf8" });
  return r.status === 0 && existsSync(out);
}

// --- the model's look ----------------------------------------------------------------------------

export interface ProductContext {
  name?: string;
  tagline?: string;
  features: string[];
  /** One sentence on what the video is about (opm recap, --theme): the subject the model looks for. */
  theme?: string;
  /** With a theme: the language of the caption the model drafts for each shot. */
  language?: string;
  /** What the AI video generator was asked for, for the shot being reviewed (prompts.csv). */
  prompt?: string;
}

function reviewInstructions(p: ProductContext): string {
  const subject = p.theme && !p.name ? "subject" : "product";
  return [
    `You review one shot of video footage for a short ${p.theme ? "social media video" : "product ad"}. You see three frames from the start, middle and end of the shot, in order.`,
    "The footage was often made with an AI video generator, so look closely for generation flaws: warped or extra fingers and hands, objects that melt, bend or change shape between frames, the product changing color, shape or logo, garbled or fake text, faces that distort, flicker, and things popping in or out.",
    ...(p.name || !p.theme ? [`The product: ${p.name ?? "(no name given)"}${p.tagline ? ` — ${p.tagline}` : ""}.`] : []),
    ...(p.theme ? [`The video's theme: ${p.theme}. Its subject is what the theme is about (a product, machines at a show, a factory, a place); a shot of something else is off topic.`] : []),
    p.features.length ? `Its selling points, numbered from 0:\n${p.features.map((f, i) => `${i}. ${f}`).join("\n")}` : "No selling points were given.",
    "Answer with JSON only:",
    '- "description": one short sentence on what the shot shows.',
    `- "product": 0 to 1, how clearly the ${subject} itself is shown (0: not in the shot${p.theme ? ", or off topic" : ""}).`,
    '- "feature": the number of the selling point this shot shows best, or null when none fits. Only pick one the picture actually shows.',
    `- "quality": 1 to 10, how usable the shot is in a professional ${p.theme ? "B2B social media video" : "B2B product ad"} (sharpness, framing, lighting, no flaws).`,
    '- "defects": list of short phrases for every visible flaw; empty when there are none.',
    '- "keepFrom" and "keepTo": the part of the shot worth keeping, as shares of its length from 0 to 1 (for example 0 and 0.6 when the end goes wrong).',
    '- "scale": "wide" (the whole place or scene), "medium" (a person or a machine in full) or "close" (a detail, hands, a part).',
    '- "hook": 0 to 1, how strongly the shot would stop someone scrolling a social feed in its first second (motion, something surprising, a clear subject).',
    ...(p.theme
      ? [`- "caption": an on-screen caption for this shot in ${p.language ?? "English"}, at most 16 characters in Chinese or Japanese, 6 words otherwise: a plain label of what is seen (like "Robot arm demo"), no claims, numbers or brand names unless they are readable in the picture.`]
      : []),
    ...(p.prompt
      ? [`This clip was made by an AI video generator from this prompt: "${p.prompt}". If the picture does not show what the prompt asked for, add "does not match the prompt: <what differs>" to "defects".`]
      : []),
    "Describe only what you see. Do not invent product facts.",
  ].join("\n");
}

const REVIEW_PROPS = {
  description: { type: "string" },
  product: { type: "number" },
  feature: { anyOf: [{ type: "integer" }, { type: "null" }] },
  quality: { type: "number" },
  defects: { type: "array", items: { type: "string" } },
  keepFrom: { type: "number" },
  keepTo: { type: "number" },
  scale: { enum: ["wide", "medium", "close"] },
  hook: { type: "number" },
};

function reviewSchema(p: ProductContext) {
  const properties = p.theme ? { ...REVIEW_PROPS, caption: { type: "string" } } : REVIEW_PROPS;
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

/** Clean what the model said into an AiReview (numbers clamped, a wrong feature index dropped). */
export function cleanReview(v: unknown, featureCount: number): AiReview {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  const feature = typeof o.feature === "number" && Number.isInteger(o.feature) && o.feature >= 0 && o.feature < featureCount ? o.feature : null;
  let keepFrom = num(o.keepFrom, 0, 1, 0);
  let keepTo = num(o.keepTo, 0, 1, 1);
  if (keepTo - keepFrom < 0.05) {
    keepFrom = 0;
    keepTo = 1;
  }
  return {
    description: typeof o.description === "string" ? o.description.trim().slice(0, 200) : "",
    product: num(o.product, 0, 1, 0),
    feature,
    quality: num(o.quality, 1, 10, 1),
    defects: Array.isArray(o.defects) ? o.defects.filter((d): d is string => typeof d === "string" && d.trim() !== "").map((d) => d.trim().slice(0, 80)).slice(0, 8) : [],
    keepFrom,
    keepTo,
    ...(o.scale === "wide" || o.scale === "medium" || o.scale === "close" ? { scale: o.scale } : {}),
    ...(typeof o.hook === "number" && Number.isFinite(o.hook) ? { hook: num(o.hook, 0, 1, 0) } : {}),
    ...(typeof o.caption === "string" && o.caption.trim() ? { caption: o.caption.trim().replace(/\s+/g, " ").slice(0, LIMITS.clipCaption) } : {}),
  };
}

export type Reviewer = (frames: string[], p: ProductContext, e: Engine) => Promise<unknown>;

/** Ask a vision model about one shot's frames; returns its raw JSON answer. */
export const askReview: Reviewer = (frames, p, e) => askJson(reviewInstructions(p), "Review this shot.", frames, reviewSchema(p), e);

/** One request for a JSON answer (with JPEG frames, or text only), to Claude or an OpenAI-compatible server. */
export async function askJson(system: string, prompt: string, frames: string[], schema: Record<string, unknown>, e: Engine): Promise<unknown> {
  const images = frames.map((f) => readFileSync(f).toString("base64"));
  let out: string;
  if (e.engine === "anthropic") {
    const client = new Anthropic();
    let res;
    try {
      res = await client.beta.messages.create({
        model: e.model,
        max_tokens: 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        messages: [
          {
            role: "user",
            content: [
              ...images.map((data) => ({ type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data } })),
              { type: "text" as const, text: prompt },
            ],
          },
        ],
        output_config: { format: { type: "json_schema", schema } },
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new FootageError("Claude refused the credentials. Sign in with `ant auth login`, or set ANTHROPIC_API_KEY (or use --engine none for the picture checks only)");
      if (err instanceof Anthropic.RateLimitError) throw new FootageError("Claude is rate limiting this account; try again in a minute");
      if (err instanceof Anthropic.APIError) throw new FootageError(`Claude API error ${err.status ?? ""}: ${err.message}`);
      if (err instanceof Error && /credentials|api key|apiKey|authToken/i.test(err.message)) throw new FootageError("no Claude credentials found. Sign in with `ant auth login`, or set ANTHROPIC_API_KEY (or use --engine openai with --url, or --engine none)");
      throw err;
    }
    if (res.stop_reason === "refusal") throw new FootageError("the model declined to answer about this footage");
    out = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } else {
    const key = engineKey(e);
    if (!key && e.provider) throw new FootageError(`no key for ${PROVIDERS[e.provider]!.label}: set ${e.keyEnv} in the environment (or use --engine none)`);
    let r: Response;
    try {
      r = await fetch(e.url!, {
        method: "POST",
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model: e.model,
          ...(e.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: system },
            { role: "user", content: [...images.map((d) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${d}` } })), { type: "text", text: prompt }] },
          ],
        }),
      });
    } catch (err) {
      throw new FootageError(`could not reach ${e.url}: ${(err as Error).message}`);
    }
    if (!r.ok) throw new FootageError(httpError(e, r.status, await r.text()));
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    out = j.choices?.[0]?.message?.content ?? "";
  }
  try {
    return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  } catch {
    throw new FootageError(`the model did not answer with JSON: ${out.slice(0, 200)}`);
  }
}

// --- choosing ------------------------------------------------------------------------------------

/** Flaws that rule a shot out (generation errors on the product or on people). */
const SEVERE = /(does not match the prompt|hand|finger|fingers|face|warp|melt|morph|deform|distort|extra|garbl|fake text|gibberish|changes? (shape|color|colour)|logo)/i;

/** Score and the part to keep, from the picture checks and (when there is one) the model's look. */
export function rankShot(s: Pick<Shot, "start" | "end" | "tech" | "ai">): { score: number; keep: Shot["keep"]; rejected?: string } {
  const len = s.end - s.start;
  let a = s.start + Math.min(EDGE, len / 10);
  let b = s.end - Math.min(EDGE, len / 10);
  if (s.ai) {
    a = Math.max(a, s.start + s.ai.keepFrom * len);
    b = Math.min(b, s.start + s.ai.keepTo * len);
  }
  if (s.tech.steady) {
    const [sa, sb] = s.tech.steady;
    // the steady part, unless it leaves too little of what the model wants kept
    if (Math.min(b, sb) - Math.max(a, sa) >= MIN_SHOT) {
      a = Math.max(a, sa);
      b = Math.min(b, sb);
    }
  }
  if (b - a > MAX_SHOT) {
    // the middle of the good part
    const mid = (a + b) / 2;
    a = mid - MAX_SHOT / 2;
    b = mid + MAX_SHOT / 2;
  }
  const keep = { start: Math.round(a * 100) / 100, length: Math.floor((b - a) * 100) / 100 };
  let score: number;
  let rejected: string | undefined;
  if (s.ai) {
    score = 0.55 * (s.ai.quality / 10) + 0.25 * s.ai.product + 0.2 * s.tech.score;
    const severe = s.ai.defects.filter((d) => SEVERE.test(d));
    if (severe.length) rejected = `flaw: ${severe.join("; ")}`;
    else if (s.ai.quality < 5) rejected = `model rated it ${s.ai.quality}/10`;
    else if (s.ai.product < 0.2) rejected = "the product is hardly in the shot";
  } else score = s.tech.score;
  if (!rejected && s.tech.score < 0.6) rejected = `picture: ${s.tech.flags.join(", ")}`;
  if (!rejected && keep.length < MIN_SHOT) rejected = `only ${keep.length.toFixed(1)} s usable`;
  return { score: Math.round(score * 1000) / 1000, keep, ...(rejected ? { rejected } : {}) };
}

/**
 * Choose up to `max` shots: first the best shot for each selling point (in their order), then the
 * best of the rest, at most `perSource` from one file. The result is in the order the video
 * should show them: selling points in order, then the others by score.
 */
export function chooseShots(shots: Shot[], o: { max: number; perSource?: number }): Shot[] {
  const per = o.perSource ?? 2;
  const ok = shots.filter((s) => !s.rejected).sort((a, b) => b.score - a.score);
  const picked: Shot[] = [];
  const count = (src: string) => picked.filter((p) => p.source === src).length;
  const take = (s: Shot) => {
    if (picked.length < o.max && !picked.includes(s) && count(s.source) < per) picked.push(s);
  };
  const features = [...new Set(ok.map((s) => s.ai?.feature).filter((f): f is number => typeof f === "number"))].sort((a, b) => a - b);
  for (const f of features) {
    const best = ok.find((s) => s.ai?.feature === f && count(s.source) < per && !picked.includes(s));
    if (best) take(best);
  }
  for (const s of ok) take(s);
  const fi = (s: Shot) => (typeof s.ai?.feature === "number" ? s.ai.feature : Infinity);
  return picked.sort((a, b) => fi(a) - fi(b) || b.score - a.score);
}

/**
 * The order to show the chosen shots in a video carried by footage (no selling points to follow):
 * the shot that grabs attention most first, so the feed's first second counts, then from wide to
 * close (where we are, who is there, the details), each group in score order. Without the model's
 * look, the best-scored shot first and the rest in the order they were filmed.
 */
export function storyOrder(shots: Shot[]): Shot[] {
  if (shots.length < 3) return [...shots].sort((a, b) => b.score - a.score);
  const hook = (s: Shot) => (s.ai?.hook ?? 0) * 0.6 + s.score * 0.4;
  const first = [...shots].sort((a, b) => hook(b) - hook(a))[0]!;
  const rest = shots.filter((s) => s !== first);
  if (!shots.some((s) => s.ai?.scale)) {
    const filmed = (s: Shot) => `${s.source}\u0000${String(Math.round(s.start * 100)).padStart(8, "0")}`;
    return [first, ...rest.sort((a, b) => filmed(a).localeCompare(filmed(b)))];
  }
  const rank = { wide: 0, medium: 1, close: 2 } as const;
  const r = (s: Shot) => (s.ai?.scale ? rank[s.ai.scale] : 1);
  return [first, ...rest.sort((a, b) => r(a) - r(b) || b.score - a.score)];
}

// --- prompts of AI-generated footage ---

/** The file in a footage folder that says which prompt made which clip. */
export const PROMPTS_FILES = ["prompts.csv", "prompts.tsv", "prompts.txt"];

/**
 * Prompts per file name from a prompts file: one clip a line, its file name, then a comma or a tab,
 * then the prompt (a header line "file,prompt" and quotes as Excel saves them are fine). A name may
 * leave out the extension.
 */
export function parsePrompts(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^"((?:[^"]|"")*)"\s*[,\t]\s*(.*)$/) ?? line.match(/^([^,\t]+?)\s*[,\t]\s*(.*)$/);
    if (!m) continue;
    const name = m[1]!.replace(/""/g, '"').trim();
    let prompt = m[2]!.trim();
    if (/^".*"$/s.test(prompt)) prompt = prompt.slice(1, -1).replace(/""/g, '"');
    if (!prompt || /^(file|filename|name|文件|文件名)$/i.test(name)) continue;
    out.set(name, prompt.slice(0, 1000));
  }
  return out;
}

/** Prompts for the files of a footage folder (by full name), from its prompts file or `file`. */
export function footagePrompts(dir: string, files: string[], file?: string): Map<string, string> {
  const src = file ? path.resolve(file) : PROMPTS_FILES.map((n) => path.join(dir, n)).find((f) => existsSync(f));
  if (!src) return new Map();
  if (!existsSync(src)) throw new FootageError(`${file} not found`);
  const raw = parsePrompts(readFileSync(src, "utf8"));
  const out = new Map<string, string>();
  for (const f of files) {
    const p = raw.get(f) ?? raw.get(path.basename(f, path.extname(f)));
    if (p) out.set(f, p);
  }
  return out;
}

// --- the whole run -------------------------------------------------------------------------------

export function listFootage(folder: string): string[] {
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new FootageError(`${folder} is not a folder`);
  return readdirSync(folder)
    .filter((n) => !n.startsWith(".") && (VIDEO_EXTENSIONS as readonly string[]).includes(path.extname(n).toLowerCase()))
    .filter((n) => statSync(path.join(folder, n)).isFile())
    .sort((a, b) => a.localeCompare(b));
}

const LANGUAGE_NAMES: Record<string, string> = { en: "English", "zh-CN": "Simplified Chinese", "zh-TW": "Traditional Chinese", ja: "Japanese", ko: "Korean", es: "Spanish", fr: "French", de: "German", pt: "Portuguese", ru: "Russian", ar: "Arabic" };

export function productContext(raw: Record<string, unknown> | undefined): ProductContext {
  if (!raw) return { features: [] };
  const features = Array.isArray(raw.features) ? raw.features.filter((f): f is string => typeof f === "string") : [];
  return {
    ...(typeof raw.name === "string" ? { name: raw.name } : {}),
    ...(typeof raw.tagline === "string" ? { tagline: raw.tagline } : {}),
    features,
  };
}

export interface FootageOptions {
  /** product.json: its name and selling points guide the model; --write changes its "clips". */
  product?: string;
  /** "none" skips the model; otherwise as opm translate: anthropic (default) or openai. */
  engine?: string;
  model?: string;
  url?: string;
  /** Most shots to choose (default 6, at most LIMITS.clips). */
  max?: number;
  /** Where the report, frames and contact sheet go (default <folder>/opm-footage). */
  out?: string;
  /** Write the chosen shots into product.json "clips". */
  write?: boolean;
  /** With write: "mix" keeps the product's shots, "lead" makes the video opener, footage, closer. */
  layout?: "mix" | "lead";
  /** One sentence on what the video is about: the model checks each shot shows it, and drafts captions. */
  theme?: string;
  /** Language of the drafted captions (default: the product's, else English). */
  language?: string;
  /** Prompts file (default: prompts.csv, .tsv or .txt in the folder) for AI-generated footage. */
  prompts?: string;
  /** Shots reviewed by the model at the same time. */
  jobs?: number;
  log?: (s: string) => void;
  review?: Reviewer;
}

async function pool<T>(items: T[], n: number, f: (x: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
      while (next < items.length) {
        const i = next++;
        await f(items[i]!, i);
      }
    }),
  );
}

/** The model the footage is reviewed with (as opm translate picks it), or undefined for --engine none. */
export function footageEngine(o: { engine?: string; model?: string; url?: string }): Engine | undefined {
  const name = o.engine ?? process.env.OPM_LLM_ENGINE ?? (o.url || process.env.OPM_LLM_URL ? "openai" : "anthropic");
  return name === "none" ? undefined : resolveEngine({ ...o, engine: name });
}

export async function reviewFootage(folder: string, o: FootageOptions = {}): Promise<FootageReport> {
  const log = o.log ?? console.log;
  const dir = path.resolve(folder);
  const files = listFootage(dir);
  if (!files.length) throw new FootageError(`no video files in ${dir} (${VIDEO_EXTENSIONS.join(", ")})`);
  const max = Math.min(LIMITS.clips, Math.max(1, Math.floor(o.max ?? 6)));
  const productFile = o.product ? path.resolve(o.product) : undefined;
  if (productFile && !existsSync(productFile)) throw new FootageError(`${o.product} not found`);
  const raw = productFile ? (readJson(productFile) as Record<string, unknown>) : undefined;
  const ctx = productContext(raw);
  if (o.theme?.trim()) ctx.theme = o.theme.trim().slice(0, 300);
  const lang = o.language ?? (typeof raw?.language === "string" ? raw.language : undefined);
  if (ctx.theme) ctx.language = LANGUAGE_NAMES[lang ?? "en"] ?? lang ?? "English";
  const engine = footageEngine(o);
  const out = path.resolve(o.out ?? path.join(dir, "opm-footage"));
  const framesDir = path.join(out, "frames");
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });
  const notes: string[] = [];
  const prompts = footagePrompts(dir, files, o.prompts);
  if (prompts.size) notes.push(`prompts: ${prompts.size} of ${files.length} file(s) have their generator prompt; the model checks each shot shows what was asked`);
  const report: FootageReport = { folder: dir, engine: engine ? engine.model : "none", files: [], shots: [], chosen: [], notes };

  for (const name of files) {
    const abs = path.join(dir, name);
    const info = probeMedia(abs);
    if (!info) {
      report.files.push({ source: name, duration: 0, shots: 0, error: "could not read it as a video (ffprobe)" });
      continue;
    }
    const ranges = splitShots(info.duration, detectCuts(abs));
    const samples = sampleFile(abs);
    const trace = shakeTrace(abs, framesDir);
    if (!trace && !notes.some((n) => n.startsWith("shake"))) notes.push("shake check skipped: this FFmpeg has no vidstabdetect (opm setup ffmpeg installs one that has)");
    report.files.push({ source: name, duration: Math.round(info.duration * 100) / 100, shots: ranges.length });
    ranges.forEach(([a, b], k) => {
      const id = `${path.basename(name, path.extname(name))}#${k + 1}`;
      const frames: string[] = [];
      [0.2, 0.5, 0.8].forEach((share, j) => {
        const f = path.join(framesDir, `${report.shots.length + 1}-${j + 1}.jpg`);
        if (extractFrame(abs, a + (b - a) * share, f)) frames.push(f);
      });
      report.shots.push({
        id,
        source: name,
        absPath: abs,
        start: Math.round(a * 100) / 100,
        end: Math.round(b * 100) / 100,
        ...(info.width ? { width: info.width } : {}),
        ...(info.height ? { height: info.height } : {}),
        tech: techCheck(samples, a, b, trace ? shakeOf(trace, a, b) : undefined),
        frames,
        score: 0,
        keep: { start: a, length: b - a },
      });
    });
    log(`  ${name}: ${info.duration.toFixed(1)} s, ${ranges.length} shot(s)`);
  }
  if (!report.shots.length) throw new FootageError(`no shot of at least ${MIN_SHOT} s in ${dir}`);

  if (engine) {
    log(`looking at ${report.shots.length} shot(s) with ${engine.model} (3 still frames each) ...`);
    const ask = o.review ?? askReview;
    let failed = 0;
    await pool(report.shots, o.jobs ?? 3, async (s) => {
      if (!s.frames.length) return;
      try {
        const prompt = prompts.get(s.source);
        s.ai = cleanReview(await ask(s.frames, prompt ? { ...ctx, prompt } : ctx, engine), ctx.features.length);
      } catch (e) {
        if (e instanceof FootageError && /credentials|refused|rate limit|could not reach|HTTP 4|no key/.test(e.message)) throw e;
        failed++;
        notes.push(`${s.id}: the model's review failed (${(e as Error).message}); ranked on the picture checks only`);
      }
    });
    if (failed) log(`  ${failed} review(s) failed; see the notes`);
  } else notes.push("no model review (--engine none): shots are ranked on the picture checks only, which cannot see warped hands, garbled text or a changing product. Watch the chosen shots before posting");

  for (const s of report.shots) Object.assign(s, rankShot(s));
  let chosen = chooseShots(report.shots, { max });
  // Footage that carries the video, with no selling points to follow: hook first, then wide to close.
  if ((ctx.theme || o.layout === "lead") && !chosen.some((s) => typeof s.ai?.feature === "number")) chosen = storyOrder(chosen);
  report.chosen = chosen.map((s) => s.id);
  if (!chosen.length) notes.push("no shot passed the checks; nothing was chosen");

  if (o.write) {
    if (!productFile || !raw) throw new FootageError("--write needs --product product.json");
    if (!chosen.length) notes.push("--write: nothing chosen, product.json not changed");
    else writeClips(productFile, raw, chosen, ctx, o.layout ?? "mix", notes);
  }

  mkdirSync(out, { recursive: true });
  contactSheet(report.shots, path.join(out, "footage-sheet.jpg"));
  writeFileSync(path.join(out, "footage-report.json"), JSON.stringify(report, null, 2) + "\n");
  writeFileSync(path.join(out, "footage-report.md"), reportMarkdown(report, ctx));
  return report;
}

/** One frame (the middle) of every shot, four to a row, in report order. */
function contactSheet(shots: Shot[], file: string): void {
  const mids = shots.map((s) => s.frames[1] ?? s.frames[0]).filter((f): f is string => !!f);
  if (!mids.length) return;
  const cols = Math.min(4, mids.length);
  // cells as tall as the tallest footage needs (16:9 footage: 320x180; 9:16: 320x569)
  const tall = Math.max(...shots.map((s) => (s.width && s.height ? s.height / s.width : 1)));
  const h = Math.min(569, Math.max(180, Math.round((320 * tall) / 2) * 2));
  const rows = Math.ceil(mids.length / cols);
  const list = path.join(path.dirname(file), "frames", "sheet.txt");
  writeFileSync(list, mids.map((m) => `file '${m.replace(/'/g, "'\\''")}'\nduration 1`).join("\n") + "\n");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-vf", `scale=320:${h}:force_original_aspect_ratio=decrease,pad=320:${h}:(ow-iw)/2:(oh-ih)/2:white,setsar=1,tile=${cols}x${rows}:padding=8:margin=8:color=white`, "-frames:v", "1", "-q:v", "3", file], { encoding: "utf8" });
}

function reportMarkdown(r: FootageReport, ctx: ProductContext): string {
  const lines = [`# Footage review: ${path.basename(r.folder)}`, "", `${r.shots.length} shot(s) in ${r.files.length} file(s). Reviewed by: ${r.engine}. Chosen: ${r.chosen.length}.`, "", "The contact sheet `footage-sheet.jpg` shows the middle frame of each shot in the order of the table, four to a row.", ""];
  lines.push("| # | Shot | Time | Picture | Model | Score | Use |", "|---|---|---|---|---|---|---|");
  r.shots.forEach((s, i) => {
    const ai = s.ai ? `${s.ai.quality}/10, product ${s.ai.product.toFixed(1)}${s.ai.feature !== null ? `, point ${s.ai.feature + 1}` : ""}${s.ai.defects.length ? `; ${s.ai.defects.join("; ")}` : ""}<br>${s.ai.description}` : "-";
    const pick = r.chosen.indexOf(s.id);
    const use = pick >= 0 ? `**clip ${pick + 1}**: ${s.keep.start.toFixed(1)}-${(s.keep.start + s.keep.length).toFixed(1)} s` : s.rejected ?? "not needed";
    lines.push(`| ${i + 1} | ${s.id} | ${s.start.toFixed(1)}-${s.end.toFixed(1)} s | ${s.tech.flags.join(", ") || "ok"} (soft ${s.tech.blur}, light ${Math.round(s.tech.brightness)}, motion ${s.tech.motion}${s.tech.shake !== undefined ? `, shake ${s.tech.shake}` : ""}) | ${ai.replace(/\|/g, "/")} | ${s.score.toFixed(2)} | ${use} |`);
  });
  if (ctx.features.length) {
    lines.push("", "## Selling points", "");
    ctx.features.forEach((f, i) => {
      const s = r.shots.find((x) => r.chosen.includes(x.id) && x.ai?.feature === i);
      lines.push(`${i + 1}. ${f}: ${s ? s.id : "no chosen shot shows it"}`);
    });
  }
  if (r.notes.length) lines.push("", "## Notes", "", ...r.notes.map((n) => `- ${n}`));
  lines.push("", "Watch the chosen shots before posting: the checks find likely problems, not every one.", "");
  return lines.join("\n");
}

/** product.json "clips" entries for the chosen shots, with paths relative to `base` (the product's folder). */
export function clipEntries(base: string, chosen: Shot[], ctx: ProductContext): Record<string, unknown>[] {
  return chosen.map((s) => {
    const rel = path.relative(base, s.absPath).split(path.sep).join("/");
    const clip: Record<string, unknown> = { src: rel, start: s.keep.start, duration: s.keep.length };
    // A caption only from the product's own words: the selling point the shot was matched to.
    const f = s.ai?.feature;
    if (typeof f === "number" && ctx.features[f] && ctx.features[f]!.length <= LIMITS.clipCaption) clip.caption = ctx.features[f];
    // With a theme: the model's label of what the shot shows, a draft to check.
    else if (ctx.theme && s.ai?.caption) clip.caption = s.ai.caption;
    return clip;
  });
}

/** The shots, opener and closer of a video made of footage: "layout": "footage" (full-frame opener and closer). */
export function leadShots(raw: Record<string, unknown>): void {
  const b = (raw.bumpers && typeof raw.bumpers === "object" ? raw.bumpers : {}) as Record<string, unknown>;
  raw.shots = [...(b.open ? ["brand-in"] : []), "intro", "clips", "outro", ...(b.close ? ["brand-out"] : [])];
  raw.layout = "footage";
}

/** Put the chosen shots into product.json "clips" (the old file is kept as product.json.footage-backup). */
function writeClips(file: string, raw: Record<string, unknown>, chosen: Shot[], ctx: ProductContext, layout: "mix" | "lead", notes: string[]): void {
  raw.clips = clipEntries(path.dirname(file), chosen, ctx);
  if (layout === "lead") leadShots(raw);
  const backup = `${file}.footage-backup`;
  if (!existsSync(backup)) copyFileSync(file, backup);
  writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
  notes.push(`wrote ${chosen.length} clip(s) into ${path.basename(file)}${layout === "lead" ? ' and set "shots" to opener, footage, closer with "layout": "footage"' : ""} (the old file is ${path.basename(backup)})`);
}
