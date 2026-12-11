import type { ShotId } from "./shots.ts";

/** A scene in the final video: one shot, or one per-feature spotlight. */
export interface Scene {
  /** Unique id, used as the HyperFrames composition id. */
  id: string;
  shot: ShotId | "spotlight";
  duration: number;
  /** For spotlight scenes: which feature (0-based). */
  index?: number;
}

/** Shortest, default and longest length of each scene, in seconds. */
export const TIMING: Record<ShotId | "spotlight", { min: number; base: number; max: number }> = {
  intro: { min: 3, base: 3.5, max: 5.5 },
  gallery: { min: 3.5, base: 4.5, max: 8 },
  detail: { min: 3, base: 4, max: 6.5 },
  specs: { min: 3.5, base: 4.5, max: 7.5 },
  features: { min: 3.5, base: 4.5, max: 7.5 },
  spotlight: { min: 3, base: 4, max: 6 },
  outro: { min: 3, base: 3.5, max: 6 },
};

/** Shots dropped first when a short target length cannot hold them all. */
const DROP_ORDER: ShotId[] = ["gallery", "detail", "specs", "features"];

export const MIN_TARGET = 8;
export const MAX_TARGET = 120;

interface PlanInput {
  shots: ShotId[];
  featureCount: number;
  /** Target video length in seconds; undefined keeps the default length of each shot. */
  target?: number;
  /** The shot list was chosen by the user: never drop shots from it. */
  fixed?: boolean;
}

export interface Plan {
  scenes: Scene[];
  duration: number;
  notes: string[];
}

const round = (n: number) => Math.round(n * 10) / 10;

function build(shots: ShotId[], spotlights: number): Scene[] {
  const out: Scene[] = [];
  for (const s of shots) {
    out.push({ id: s, shot: s, duration: TIMING[s].base });
    if (s === "features") {
      for (let i = 0; i < spotlights; i++) out.push({ id: `spotlight-${i + 1}`, shot: "spotlight", duration: TIMING.spotlight.base, index: i });
    }
  }
  return out;
}

const sum = (xs: Scene[], k: "min" | "base" | "max") => xs.reduce((t, s) => t + TIMING[s.shot][k], 0);

/**
 * Choose scenes and their lengths. With a target length, shots are dropped (short videos) or
 * per-feature spotlight scenes are added (long videos), then every scene is stretched or
 * shortened within its limits so the total matches the target.
 */
export function planScenes(input: PlanInput): Plan {
  const notes: string[] = [];
  if (input.target === undefined) {
    const scenes = build(input.shots, 0);
    return { scenes, duration: round(scenes.reduce((t, s) => t + s.duration, 0)), notes };
  }
  const target = input.target;
  let shots = [...input.shots];
  let scenes = build(shots, 0);
  for (const drop of input.fixed ? [] : DROP_ORDER) {
    if (sum(scenes, "min") <= target) break;
    if (shots.includes(drop)) {
      shots = shots.filter((s) => s !== drop);
      scenes = build(shots, 0);
      notes.push(`left out the ${drop} shot to fit ${target} s`);
    }
  }
  if (sum(scenes, "max") < target && shots.includes("features") && input.featureCount > 0) {
    scenes = build(shots, input.featureCount);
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
    const tm = TIMING[s.shot];
    s.duration = round(tm.base + (tm[toward] - tm.base) * t);
  }
  // Fix rounding on the longest scene so the total is exact.
  const diff = round(goal - scenes.reduce((a, s) => a + s.duration, 0));
  if (diff !== 0) {
    const longest = scenes.reduce((a, b) => (b.duration > a.duration ? b : a));
    longest.duration = round(longest.duration + diff);
  }
  return { scenes, duration: round(scenes.reduce((a, s) => a + s.duration, 0)), notes };
}
