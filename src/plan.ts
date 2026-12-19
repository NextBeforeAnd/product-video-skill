import type { ShotId } from "./shots.ts";

/** A scene in the final video: one shot, or one per-feature spotlight. */
export interface Scene {
  /** Unique id, used as the HyperFrames composition id. */
  id: string;
  shot: ShotId | "spotlight";
  duration: number;
  /** For spotlight scenes: which feature; for clips scenes: which clip (0-based). */
  index?: number;
  /** Limits for this scene when they differ from its shot's (footage is only so long). */
  timing?: Timing;
}

export interface Timing {
  min: number;
  base: number;
  max: number;
}

/** Shortest, default and longest length of each scene, in seconds. */
export const TIMING: Record<ShotId | "spotlight", Timing> = {
  intro: { min: 3, base: 3.5, max: 5.5 },
  clips: { min: 2.5, base: 4.5, max: 8 },
  gallery: { min: 3.5, base: 4.5, max: 8 },
  variants: { min: 3.5, base: 4.5, max: 7 },
  dimensions: { min: 3.5, base: 4.5, max: 6.5 },
  steps: { min: 4, base: 5, max: 8 },
  box: { min: 3, base: 4, max: 6 },
  detail: { min: 3, base: 4, max: 6.5 },
  specs: { min: 3.5, base: 4.5, max: 7.5 },
  features: { min: 3.5, base: 4.5, max: 7.5 },
  spotlight: { min: 3, base: 4, max: 6 },
  outro: { min: 3, base: 3.5, max: 6 },
  beforeafter: { min: 3.5, base: 4.5, max: 7 },
  compare: { min: 4, base: 5, max: 8 },
  reviews: { min: 4, base: 5.5, max: 9 },
  certs: { min: 3, base: 4, max: 6 },
  // Bumpers and custom scenes get their own fixed timing per scene (see build()).
  "brand-in": { min: 2, base: 2, max: 2 },
  "brand-out": { min: 2, base: 2, max: 2 },
  custom: { min: 4, base: 4, max: 4 },
};

/** Shots dropped first when a short target length cannot hold them all. */
const DROP_ORDER: ShotId[] = ["gallery", "box", "certs", "dimensions", "compare", "steps", "variants", "beforeafter", "reviews", "detail", "custom", "clips", "specs", "features"];

export const MIN_TARGET = 8;
export const MAX_TARGET = 120;

interface PlanInput {
  shots: ShotId[];
  featureCount: number;
  /** Target video length in seconds; undefined keeps the default length of each shot. */
  target?: number;
  /** The shot list was chosen by the user: never drop shots from it. */
  fixed?: boolean;
  /** Seconds of footage in each clip; one scene per clip. */
  clipLengths?: number[];
  /** Clip scenes run as long as their footage (up to 8 s) instead of 4.5 s. */
  clipsFull?: boolean;
  /** Clips whose sound is someone speaking (with a transcript): the scene plays all of it, so no sentence is cut. */
  clipsWhole?: boolean[];
  /** Index of the hook clip: played before the opener, not again with the others. */
  hook?: number;
  /** The user's own scenes, with fixed lengths; `after` places one right after that shot. */
  customScenes?: { id: string; duration: number; after?: ShotId }[];
  /** Lengths of the brand bumpers. */
  bumpers?: { open?: number; close?: number };
}

interface Extras {
  clips: number[];
  clipsFull?: boolean;
  clipsWhole?: boolean[];
  hook?: number;
  /** Clips left out to fit the target length. */
  skip?: Set<number>;
  custom: { id: string; duration: number; after?: ShotId }[];
  bumpers: { open?: number; close?: number };
}

/** The longest a clip of someone speaking plays in full. */
export const WHOLE_MAX = 15;

const fixed = (n: number): Timing => ({ min: n, base: n, max: n });

/** A clip scene can never run longer than its footage. */
export function clipTiming(length: number, full = false, whole = false): Timing {
  const cap = Math.floor(length * 10) / 10;
  if (whole) return fixed(Math.min(cap, WHOLE_MAX));
  return { min: Math.min(TIMING.clips.min, cap), base: Math.min(full ? TIMING.clips.max : TIMING.clips.base, cap), max: Math.min(TIMING.clips.max, cap) };
}

export const timingOf = (s: Scene): Timing => s.timing ?? TIMING[s.shot];

export interface Plan {
  scenes: Scene[];
  duration: number;
  notes: string[];
}

const round = (n: number) => Math.round(n * 10) / 10;

function build(shots: ShotId[], spotlights: number, x: Extras): Scene[] {
  const out: Scene[] = [];
  const clips = x.clips;
  const placed = x.custom.filter((c) => c.after && shots.includes(c.after) && shots.includes("custom"));
  const customAt = (c: Extras["custom"][number], i: number): Scene => ({ id: `custom-${c.id}`, shot: "custom", duration: c.duration, index: i, timing: fixed(c.duration) });
  for (const s of shots) {
    if (s === "custom") {
      x.custom.forEach((c, i) => {
        if (!placed.includes(c)) out.push(customAt(c, i));
      });
      continue;
    }
    // The hook: a few seconds of the strongest line, before the opener.
    if (s === "intro" && x.hook !== undefined && shots.includes("clips") && clips[x.hook] !== undefined) {
      const timing = clipTiming(clips[x.hook]!, true, x.clipsWhole?.[x.hook]);
      out.push({ id: `clip-${x.hook + 1}`, shot: "clips", duration: timing.base, index: x.hook, timing });
    }
    if (s === "brand-in" || s === "brand-out") {
      const n = s === "brand-in" ? x.bumpers.open : x.bumpers.close;
      if (n) out.push({ id: s, shot: s, duration: n, timing: fixed(n) });
      continue;
    }
    if (s === "clips") {
      clips.forEach((len, i) => {
        if (x.skip?.has(i) || (i === x.hook && shots.includes("intro"))) return;
        const timing = clipTiming(len, x.clipsFull, x.clipsWhole?.[i]);
        out.push({ id: `clip-${i + 1}`, shot: "clips", duration: timing.base, index: i, timing });
      });
      continue;
    }
    out.push({ id: s, shot: s, duration: TIMING[s].base });
    if (s === "features") {
      for (let i = 0; i < spotlights; i++) out.push({ id: `spotlight-${i + 1}`, shot: "spotlight", duration: TIMING.spotlight.base, index: i });
    }
    x.custom.forEach((c, i) => {
      if (placed.includes(c) && c.after === s) out.push(customAt(c, i));
    });
  }
  return out;
}

const sum = (xs: Scene[], k: "min" | "base" | "max") => xs.reduce((t, s) => t + timingOf(s)[k], 0);

/**
 * Choose scenes and their lengths. With a target length, shots are dropped (short videos) or
 * per-feature spotlight scenes are added (long videos), then every scene is stretched or
 * shortened within its limits so the total matches the target.
 */
export function planScenes(input: PlanInput): Plan {
  const notes: string[] = [];
  const x: Extras = { clips: input.clipLengths ?? [], clipsFull: input.clipsFull, clipsWhole: input.clipsWhole, ...(input.hook !== undefined ? { hook: input.hook } : {}), custom: input.customScenes ?? [], bumpers: input.bumpers ?? {} };
  if (input.target === undefined) {
    const scenes = build(input.shots, 0, x);
    return { scenes, duration: round(scenes.reduce((t, s) => t + s.duration, 0)), notes };
  }
  const target = input.target;
  let shots = [...input.shots];
  let scenes = build(shots, 0, x);
  // Fewer clips before no clips: the last ones go first (footage is ordered hook first, then the story).
  // This leaves no shot out, so it applies to a shot list the user chose too.
  const fewerClips = () => {
    if (!shots.includes("clips") || x.clips.length < 2 || x.skip) return;
    x.skip = new Set();
    for (let i = x.clips.length - 1; i > 0 && sum(scenes, "min") > target; i--) {
      if (i === x.hook) continue;
      x.skip.add(i);
      scenes = build(shots, 0, x);
    }
    if (x.skip.size) notes.push(`left out ${x.skip.size} of ${x.clips.length} clip(s) (${[...x.skip].sort((a, b) => a - b).map((i) => i + 1).join(", ")}) to fit ${target} s`);
  };
  if (input.fixed && sum(scenes, "min") > target) fewerClips();
  for (const drop of input.fixed ? [] : DROP_ORDER) {
    if (sum(scenes, "min") <= target) break;
    if (drop === "clips") {
      fewerClips();
      if (sum(scenes, "min") <= target) break;
    }
    // A video built on footage keeps at least one clip.
    if (drop === "clips" && x.clipsFull) continue;
    if (shots.includes(drop)) {
      shots = shots.filter((s) => s !== drop);
      scenes = build(shots, 0, x);
      notes.push(`left out the ${drop} shot to fit ${target} s`);
    }
  }
  if (sum(scenes, "max") < target && shots.includes("features") && input.featureCount > 0) {
    scenes = build(shots, input.featureCount, x);
    notes.push(`added ${input.featureCount} spotlight scene(s), one per selling point, to fill ${target} s`);
  }
  const lo = sum(scenes, "min");
  const hi = sum(scenes, "max");
  let goal = target;
  if (target < lo) {
    goal = lo;
    notes.push(`${target} s is too short for the remaining shots; the video is ${round(lo)} s`);
  } else if (target > hi) {
    goal = hi;
    notes.push(`not enough material for ${target} s; the video is ${round(hi)} s. Add selling points, close-ups or gallery photos for a longer video`);
  }
  // Move every scene the same fraction of the way from base toward its min or max.
  const base = sum(scenes, "base");
  const toward = goal >= base ? "max" : "min";
  const room = Math.abs(sum(scenes, toward) - base);
  const t = room === 0 ? 0 : Math.abs(goal - base) / room;
  for (const s of scenes) {
    const tm = timingOf(s);
    s.duration = round(tm.base + (tm[toward] - tm.base) * t);
  }
  // Fix rounding on the longest scene that has room, so the total is exact.
  const diff = round(goal - scenes.reduce((a, s) => a + s.duration, 0));
  if (diff !== 0) {
    const room = scenes.filter((s) => s.duration + diff <= timingOf(s).max + 1e-9 && s.duration + diff >= timingOf(s).min - 1e-9);
    const pool = room.length ? room : scenes;
    const longest = pool.reduce((a, b) => (b.duration > a.duration ? b : a));
    longest.duration = round(longest.duration + diff);
  }
  return { scenes, duration: round(scenes.reduce((a, s) => a + s.duration, 0)), notes };
}

/**
 * Move scene cuts onto beats of the music. Each cut goes to the nearest beat within `window`
 * seconds when both scenes around it stay within their limits; the total length never changes.
 * Times are rounded to whole frames. Returns how many cuts moved.
 */
export function snapToBeats(scenes: Scene[], beats: number[], opts: { fps: number; window?: number }): number {
  if (scenes.length < 2 || beats.length === 0) return 0;
  const win = opts.window ?? 0.45;
  const frame = (t: number) => Math.round(t * opts.fps) / opts.fps;
  const total = scenes.reduce((a, s) => a + s.duration, 0);
  let moved = 0;
  let start = 0;
  let cut = 0;
  for (let k = 0; k < scenes.length - 1; k++) {
    const s = scenes[k]!;
    cut += s.duration;
    const rest = scenes.slice(k + 1);
    const restMin = rest.reduce((a, x) => a + timingOf(x).min, 0);
    const restMax = rest.reduce((a, x) => a + timingOf(x).max, 0);
    const tm = timingOf(s);
    let best: number | undefined;
    for (const b0 of beats) {
      const b = frame(b0);
      if (Math.abs(b - cut) > win) continue;
      const d = b - start;
      if (d < tm.min - 1e-6 || d > tm.max + 1e-6) continue;
      const left = total - b;
      if (left < restMin - 1e-6 || left > restMax + 1e-6) continue;
      if (best === undefined || Math.abs(b - cut) < Math.abs(best - cut)) best = b;
    }
    const end = best ?? frame(cut);
    if (best !== undefined && Math.abs(best - cut) > 1e-6) moved++;
    s.duration = +(end - start).toFixed(4);
    start = end;
    cut = end;
  }
  const last = scenes[scenes.length - 1]!;
  last.duration = +(frame(total) - start).toFixed(4);
  return moved;
}

/** How many cuts fall within one frame of a beat. */
export function cutsOnBeat(scenes: Scene[], beats: number[], fps: number): number {
  let t = 0;
  let n = 0;
  for (const s of scenes.slice(0, -1)) {
    t += s.duration;
    if (beats.some((b) => Math.abs(b - t) <= 1 / fps + 1e-6)) n++;
  }
  return n;
}
