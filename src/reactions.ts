// Applause, cheering and laughter in long footage (a keynote, a launch, a booth demo): found by
// sound alone on this machine, no model and no key. They mark the moments the room liked, for
// `opm reactions` and to favour quotes the audience answered (opm quotes).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FootageError } from "./footage.ts";
import { LIMITS } from "./schema.ts";
import { addShortVersions, SHORTS_NOTE, type ShortPlan } from "./shorts.ts";

/** A stretch of crowd noise: seconds in the file, and how much louder than the file's usual level it is (dB). */
export interface Reaction {
  start: number;
  end: number;
  lift: number;
}

export const RATE = 16000;
const HOP = 0.1;
/**
 * Noisy (many zero crossings), steady (speech rises and falls with each syllable, applause holds its
 * level) and not much quieter than the file's usual level (quiet room tone is steady and noisy too).
 * Applause need not be louder than the talk: a broadcast or a phone recording evens levels out, so
 * steadiness and noise tell it apart, not loudness. Tuned on a recorded stage show with applause.
 */
const MIN_LIFT = -3;
const MIN_ZCR = 0.13;
const MAX_WOBBLE = 2.5;
const MIN_SECONDS = 1.5;

/**
 * Crowd reactions in mono samples at `rate`: runs of at least 1.5 s at about the usual level or
 * louder, noise-like (applause and cheering have energy across the whole spectrum, so the wave
 * crosses zero often) and steady from one tenth of a second to the next. Gaps under 0.4 s join two
 * runs. Loudest and longest first.
 */
export function findReactions(samples: Float32Array, rate = RATE): Reaction[] {
  const hop = Math.round(rate * HOP);
  const n = Math.floor(samples.length / hop);
  if (n < 10) return [];
  const db = new Float32Array(n);
  const zcr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let e = 0, z = 0;
    for (let k = i * hop; k < (i + 1) * hop; k++) {
      const v = samples[k]!;
      e += v * v;
      if (k > i * hop && (v >= 0) !== (samples[k - 1]! >= 0)) z++;
    }
    db[i] = 10 * Math.log10(e / hop + 1e-10);
    zcr[i] = z / hop;
  }
  const heard = Array.from(db).filter((d) => d > -60).sort((a, b) => a - b);
  if (!heard.length) return [];
  const base = heard[heard.length >> 1]!;
  const win = (a: Float32Array, i: number, r: number) => Array.from(a.subarray(Math.max(0, i - r), Math.min(n, i + r + 1)));
  const flag = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const w = win(db, i, 5);
    const mean = w.reduce((s, x) => s + x, 0) / w.length;
    const wobble = Math.sqrt(w.reduce((s, x) => s + (x - mean) ** 2, 0) / w.length);
    const z = win(zcr, i, 5).sort((a, b) => a - b)[5] ?? zcr[i]!;
    if (mean - base >= MIN_LIFT && z >= MIN_ZCR && wobble <= MAX_WOBBLE) flag[i] = 1;
  }
  const out: Reaction[] = [];
  for (let i = 0; i < n; ) {
    if (!flag[i]) { i++; continue; }
    let j = i;
    for (;;) {
      while (j < n && flag[j]) j++;
      let g = j;
      while (g < n && !flag[g] && g - j < 4) g++;
      if (g < n && flag[g] && g - j < 4) j = g;
      else break;
    }
    // The averaging blurs the edges: widen to where the sound is still noisy and not quiet (up to half a second each way).
    let a = i, b = j;
    const crowd = (k: number) => zcr[k]! >= MIN_ZCR && db[k]! - base >= MIN_LIFT;
    while (a > 0 && i - a < 5 && crowd(a - 1)) a--;
    while (b < n && b - j < 5 && crowd(b)) b++;
    if ((b - a) * HOP >= MIN_SECONDS) {
      const lift = Array.from(db.subarray(a, b)).reduce((s, x) => s + x, 0) / (b - a) - base;
      out.push({ start: Math.round(a * HOP * 10) / 10, end: Math.round(b * HOP * 10) / 10, lift: Math.round(lift * 10) / 10 });
    }
    i = j;
  }
  return out.sort((a, b) => reactionScore(b) - reactionScore(a));
}

/** Longer and louder reactions first: seconds (up to 8), counting a little more for each dB above the usual level. */
export function reactionScore(r: Reaction): number {
  return Math.min(8, r.end - r.start) * (1 + Math.max(0, r.lift) / 6);
}

/** The sound of a file, mono at 16 kHz; undefined when ffmpeg can't read it or it has none. */
export function readMono(file: string): Float32Array | undefined {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 2 * 1024 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout?.length) return undefined;
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length - (b.length % 4))));
}

export function reactionsIn(file: string): Reaction[] {
  const s = readMono(file);
  return s ? findReactions(s) : [];
}

/**
 * The clip for a reaction: what led up to it (`lead` seconds, the line that got the applause) and
 * the first seconds of the reaction itself, with its sound.
 */
export function reactionClip(r: Reaction, length: number, lead = 6): { start: number; end: number } {
  const r1 = (x: number) => Math.round(x * 10) / 10;
  return { start: r1(Math.max(0, r.start - lead)), end: r1(Math.min(length, r.start + Math.min(3, r.end - r.start))) };
}

export interface ReactionsResult {
  moments: { src: string; file: number; reaction: Reaction; start: number; end: number }[];
  notes: string[];
}

function duration(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(String(r.stdout ?? "").trim());
}

/** The `count` strongest reactions across the files; with `write`, added to that product.json as clips with sound. */
export function pickReactions(files: string[], o: { count?: number; lead?: number; write?: string; shorts?: boolean; log?: (s: string) => void } = {}): ReactionsResult {
  const log = o.log ?? console.log;
  const count = Math.max(1, Math.min(LIMITS.clips, Math.floor(o.count ?? 3)));
  const abs = files.map((f) => path.resolve(f));
  for (const f of abs) if (!existsSync(f)) throw new FootageError(`${f} not found`);
  const notes: string[] = [];
  const found: { file: number; reaction: Reaction; length: number }[] = [];
  abs.forEach((file, i) => {
    const length = duration(file);
    if (!(length > 0)) throw new FootageError(`could not read ${file} as a video (ffprobe)`);
    log(`listening for applause, cheering and laughter in ${path.basename(file)} (${Math.round(length / 60)} min)...`);
    const rs = reactionsIn(file);
    if (!rs.length) notes.push(`${files[i]}: no crowd reaction heard`);
    for (const reaction of rs) found.push({ file: i, reaction, length });
  });
  found.sort((a, b) => reactionScore(b.reaction) - reactionScore(a.reaction));
  const base = o.write ? path.dirname(path.resolve(o.write)) : undefined;
  const moments: ReactionsResult["moments"] = [];
  for (const f of found) {
    if (moments.length >= count) break;
    const c = reactionClip(f.reaction, f.length, o.lead);
    if (moments.some((m) => m.file === f.file && c.start < m.end && c.end > m.start)) continue;
    moments.push({ src: base ? path.relative(base, abs[f.file]!).split(path.sep).join("/") : files[f.file]!, file: f.file, reaction: f.reaction, ...c });
  }
  moments.sort((a, b) => a.file - b.file || a.start - b.start);
  if (o.write && moments.length) {
    const file = path.resolve(o.write);
    if (!existsSync(file)) throw new FootageError(`${o.write} not found: make one first (opm recap, opm init), then add the moments to it`);
    const raw = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>;
    const clips = Array.isArray(raw.clips) ? [...raw.clips] : [];
    // Running it again does not add the same passage twice: a moment already there keeps its clip.
    const at = (src: string, start: number) => clips.findIndex((c) => c && typeof c === "object" && (c as { src?: unknown }).src === src && Math.abs(Number((c as { start?: unknown }).start) - start) < 0.5);
    const numbers: ShortPlan[] = [];
    // The hook of a reaction's short: the first seconds of the applause itself, before the opener.
    const hookOf = (m: (typeof moments)[number]) => ({ src: m.src, start: m.reaction.start, duration: Math.round(Math.min(3, m.reaction.end - m.reaction.start) * 10) / 10, sound: true, cutaways: false });
    let added = 0, full = 0;
    for (const m of moments) {
      const had = at(m.src, m.start);
      if (had >= 0) { numbers.push({ clip: had + 1, hook: hookOf(m) }); continue; }
      if (clips.length >= LIMITS.clips) { full++; continue; }
      clips.push({ src: m.src, start: m.start, duration: Math.round((m.end - m.start) * 10) / 10, sound: true });
      numbers.push({ clip: clips.length, hook: hookOf(m) });
      added++;
    }
    if (full) notes.push(`${full} moment(s) not added: a video takes ${LIMITS.clips} clips; remove some first`);
    raw.clips = clips;
    if (o.shorts && numbers.length) notes.push(SHORTS_NOTE(addShortVersions(raw, numbers)));
    writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
    notes.push(`added ${added} moment(s) as clips with their sound to ${path.basename(file)}; add "speech": true to a clip for subtitles of what is said`);
  }
  return { moments, notes };
}
