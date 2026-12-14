// Music and sound effects made on the spot: a short instrumental in the mood of the video's style,
// as long as the video, with its bars laid out so the last chord lands at the end; and soft whooshes
// at the scene changes. Everything is synthesized here from oscillators and noise, so there is no
// music library to download and no license to check: the result belongs to whoever makes the video.
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const MOODS = ["upbeat", "calm", "bold", "elegant"] as const;
export type Mood = (typeof MOODS)[number];

/** Mood for each built-in style when the product does not name one. */
export const STYLE_MOOD: Record<string, Mood> = { classic: "upbeat", minimal: "calm", industrial: "bold", premium: "elegant" };

const RATE = 44100;

interface MoodDef {
  bpm: number;
  /** Chords as semitones above the key's root, one per bar. */
  chords: number[][];
  /** Root note of the key (MIDI), before the per-product shift. */
  root: number;
  drums: "pop" | "soft" | "drive" | "slow";
  lead: "pluck" | "bell" | "stab" | "glass";
  bass: "round" | "saw" | "sub";
  padLevel: number;
  space: number;
}

const DEFS: Record<Mood, MoodDef> = {
  // I - V - vi - IV, light pop groove
  upbeat: { bpm: 104, chords: [[0, 4, 7, 12], [-5, -1, 2, 7], [-3, 0, 4, 9], [-7, -3, 0, 5]], root: 60, drums: "pop", lead: "pluck", bass: "round", padLevel: 0.5, space: 0.25 },
  // Imaj7 - IVmaj7, sparse bells
  calm: { bpm: 90, chords: [[0, 4, 7, 11], [-7, -3, 0, 4], [0, 4, 7, 11], [-3, 0, 4, 7]], root: 62, drums: "soft", lead: "bell", bass: "sub", padLevel: 0.7, space: 0.4 },
  // i - VI - III - VII, four on the floor
  bold: { bpm: 120, chords: [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]], root: 57, drums: "drive", lead: "stab", bass: "saw", padLevel: 0.35, space: 0.2 },
  // i9 - VImaj7 - iv9 - v7, slow and wide
  elegant: { bpm: 78, chords: [[0, 3, 7, 10, 14], [-4, 0, 3, 7], [-7, -4, 0, 3, 7], [-5, -2, 2, 5]], root: 57, drums: "slow", lead: "glass", bass: "sub", padLevel: 0.8, space: 0.5 },
};

/** Small deterministic random numbers, so the same product always gets the same music. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedOf(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return h >>> 0;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

class Mix {
  readonly l: Float32Array;
  readonly r: Float32Array;
  /** Reverb send. */
  readonly sl: Float32Array;
  readonly sr: Float32Array;
  readonly n: number;
  constructor(n: number) {
    this.n = n;
    this.l = new Float32Array(n);
    this.r = new Float32Array(n);
    this.sl = new Float32Array(n);
    this.sr = new Float32Array(n);
  }
  add(i: number, v: number, pan: number, send: number): void {
    if (i < 0 || i >= this.n) return;
    const gl = Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((pan + 1) * Math.PI) / 4);
    this.l[i]! += v * gl;
    this.r[i]! += v * gr;
    if (send) {
      this.sl[i]! += v * gl * send;
      this.sr[i]! += v * gr * send;
    }
  }
}

type Wave = "sine" | "tri" | "saw" | "square";

function osc(w: Wave, ph: number, harmonics: number): number {
  if (w === "sine") return Math.sin(ph);
  if (w === "tri") {
    const x = (ph / (2 * Math.PI)) % 1;
    return 4 * Math.abs(x - 0.5) - 1;
  }
  // band-limited saw and square by adding harmonics
  let s = 0;
  for (let k = 1; k <= harmonics; k++) {
    if (w === "square" && k % 2 === 0) continue;
    s += Math.sin(k * ph) / k;
  }
  return s * (w === "saw" ? 0.6 : 0.8);
}

const TABLE = 4096;
const tables = new Map<string, Float32Array>();
/** One cycle of a wave, cached by shape and number of harmonics. */
function waveTable(w: Wave, harmonics: number): Float32Array {
  const key = `${w}:${harmonics}`;
  let t = tables.get(key);
  if (!t) {
    t = new Float32Array(TABLE);
    for (let i = 0; i < TABLE; i++) t[i] = osc(w, (2 * Math.PI * i) / TABLE, harmonics);
    tables.set(key, t);
  }
  return t;
}

interface NoteOpts {
  wave: Wave;
  amp: number;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  pan?: number;
  send?: number;
  /** One-pole low-pass cutoff in Hz, and how far it opens at the attack (Hz). */
  cutoff?: number;
  sweep?: number;
  detune?: number;
}

function note(m: Mix, t: number, dur: number, f: number, o: NoteOpts): void {
  const start = Math.round(t * RATE);
  const len = Math.round((dur + o.release) * RATE);
  const harmonics = Math.max(1, Math.min(14, Math.floor(16000 / f)));
  const table = waveTable(o.wave, harmonics);
  const voices = o.detune ? [-o.detune, o.detune] : [0];
  let lp = 0;
  const phases = voices.map((_, j) => j * 0.37);
  const incs = voices.map((d) => (f * 2 ** (d / 1200)) / RATE);
  for (let k = 0; k < len; k++) {
    const tt = k / RATE;
    let env: number;
    if (tt < o.attack) env = tt / o.attack;
    else if (tt < o.attack + o.decay) env = 1 - (1 - o.sustain) * ((tt - o.attack) / o.decay);
    else if (tt < dur) env = o.sustain;
    else env = o.sustain * Math.max(0, 1 - (tt - dur) / o.release);
    if (env <= 0 && tt > dur) break;
    let v = 0;
    for (let j = 0; j < voices.length; j++) {
      phases[j] = (phases[j]! + incs[j]!) % 1;
      v += table[Math.floor(phases[j]! * TABLE)]!;
    }
    v /= voices.length;
    if (o.cutoff) {
      const fc = o.cutoff + (o.sweep ?? 0) * Math.exp(-tt * 8);
      const a = 1 - Math.exp((-2 * Math.PI * fc) / RATE);
      lp += a * (v - lp);
      v = lp;
    }
    m.add(start + k, v * env * o.amp, o.pan ?? 0, o.send ?? 0);
  }
}

function kick(m: Mix, t: number, amp: number): void {
  const start = Math.round(t * RATE);
  let ph = 0;
  for (let k = 0; k < RATE * 0.45; k++) {
    const tt = k / RATE;
    const f = 45 + 85 * Math.exp(-tt * 28);
    ph += (2 * Math.PI * f) / RATE;
    m.add(start + k, Math.sin(ph) * Math.exp(-tt * 7) * amp, 0, 0);
  }
}

function noiseHit(m: Mix, t: number, amp: number, decay: number, bright: number, pan: number, send: number, rand: () => number): void {
  const start = Math.round(t * RATE);
  let prev = 0;
  let lp = 0;
  const a = 1 - Math.exp((-2 * Math.PI * bright) / RATE);
  for (let k = 0; k < RATE * decay * 6; k++) {
    const tt = k / RATE;
    const n = rand() * 2 - 1;
    // high-pass (difference), then a gentle low-pass to take the edge off
    const hp = n - prev;
    prev = n;
    lp += a * (hp - lp);
    m.add(start + k, lp * Math.exp(-tt / decay) * amp, pan, send);
  }
}

/** Schroeder reverb on the send bus, mixed back in. */
function reverb(m: Mix, amount: number): void {
  if (amount <= 0) return;
  const combs = [1557, 1617, 1491, 1422];
  const aps = [225, 556];
  for (const [src, dst, off] of [[m.sl, m.l, 0], [m.sr, m.r, 23]] as const) {
    const out = new Float32Array(m.n);
    for (const c0 of combs) {
      const c = c0 + off;
      const buf = new Float32Array(c);
      let idx = 0;
      let lp = 0;
      for (let i = 0; i < m.n; i++) {
        const y = buf[idx]!;
        lp = y * 0.6 + lp * 0.4;
        buf[idx] = src[i]! + lp * 0.8;
        idx = (idx + 1) % c;
        out[i]! += y / combs.length;
      }
    }
    for (const a0 of aps) {
      const a = a0 + off;
      const buf = new Float32Array(a);
      let idx = 0;
      for (let i = 0; i < m.n; i++) {
        const b = buf[idx]!;
        const x = out[i]!;
        buf[idx] = x + b * 0.5;
        out[i] = b - x * 0.5;
        idx = (idx + 1) % a;
      }
    }
    for (let i = 0; i < m.n; i++) dst[i]! += out[i]! * amount;
  }
}

export interface MusicPlan {
  mood: Mood;
  bpm: number;
  /** Times of the beats, from 0, for moving scene cuts onto them. */
  beats: number[];
  /** Key root (MIDI). */
  root: number;
}

/** Tempo and key for a product: the mood's tempo, the key shifted a little per product. */
export function planMusic(mood: Mood, seed: number, duration: number): MusicPlan {
  const d = DEFS[mood];
  const rand = rng(seed);
  const shift = [0, 2, -3, 5, -2][Math.floor(rand() * 5)]!;
  const beat = 60 / d.bpm;
  const beats: number[] = [];
  for (let t = 0; t <= duration + 1e-6; t += beat) beats.push(+t.toFixed(4));
  return { mood, bpm: d.bpm, beats, root: d.root + shift };
}

/** Render the music as stereo samples (-1..1), `duration` seconds long. */
export function synthMusic(plan: MusicPlan, duration: number, seed: number): { l: Float32Array; r: Float32Array } {
  const d = DEFS[plan.mood];
  const rand = rng(seed ^ 0x9e3779b9);
  const m = new Mix(Math.ceil(duration * RATE));
  const beat = 60 / d.bpm;
  const bar = beat * 4;
  // The last chord starts on the last bar line at least 1.6 s before the end, and rings out.
  const lastBar = Math.max(0, Math.floor((duration - 1.6) / bar));
  const arpOrder = [[0, 1, 2, 3, 2, 1, 0, 2], [0, 2, 1, 3, 0, 2, 3, 1], [0, 1, 2, 1, 3, 2, 1, 0]][Math.floor(rand() * 3)]!;

  for (let b = 0; b <= lastBar; b++) {
    const t0 = b * bar;
    const final = b === lastBar;
    const chord = final ? d.chords[0]! : d.chords[b % d.chords.length]!;
    const len = final ? Math.max(1.2, duration - t0) : bar;
    // pad
    chord.forEach((s, i) => {
      note(m, t0, len - 0.05, hz(plan.root + s), {
        wave: plan.mood === "calm" ? "tri" : "saw",
        amp: (0.05 * d.padLevel) / Math.sqrt(chord.length) * 2,
        attack: plan.mood === "bold" ? 0.05 : 0.35,
        decay: 0.4,
        sustain: 0.8,
        release: final ? 1.2 : 0.5,
        pan: (i / (chord.length - 1 || 1)) * 0.8 - 0.4,
        send: 0.6,
        cutoff: plan.mood === "bold" ? 1400 : 1100,
        detune: 7,
      });
    });
    // bass
    const bassNote = plan.root - 24 + chord[0]! + (chord[0]! > 5 ? -12 : 0);
    const bassHits = final ? [0] : d.bass === "saw" ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] : d.bass === "round" ? [0, 1.5, 2, 3] : [0, 2];
    for (const h of bassHits) {
      const hd = final ? len : d.bass === "saw" ? beat * 0.45 : d.bass === "sub" ? beat * 1.9 : beat * 0.9;
      note(m, t0 + h * beat, hd, hz(bassNote), {
        wave: d.bass === "saw" ? "saw" : "sine",
        amp: d.bass === "saw" ? 0.14 : 0.2,
        attack: 0.01,
        decay: 0.2,
        sustain: 0.7,
        release: final ? 1 : 0.08,
        cutoff: d.bass === "saw" ? 300 : undefined,
        sweep: d.bass === "saw" ? 900 : undefined,
      });
    }
    if (final) {
      kick(m, t0, 0.45);
      noiseHit(m, t0, 0.03, 0.3, 6000, 0, 0.6, rand);
      continue;
    }
    // lead
    const lead = (step: number, k: number, dur: number, amp: number) => {
      const s = chord[arpOrder[k % arpOrder.length]! % chord.length]!;
      const opts: Record<MoodDef["lead"], NoteOpts> = {
        pluck: { wave: "square", amp, attack: 0.003, decay: 0.18, sustain: 0.05, release: 0.12, cutoff: 1800, sweep: 3000, send: 0.3 },
        bell: { wave: "sine", amp: amp * 1.3, attack: 0.002, decay: 0.9, sustain: 0.0, release: 0.6, send: 0.7 },
        stab: { wave: "saw", amp: amp * 0.9, attack: 0.004, decay: 0.12, sustain: 0.0, release: 0.08, cutoff: 1200, sweep: 2500, send: 0.25, detune: 10 },
        glass: { wave: "tri", amp, attack: 0.01, decay: 0.7, sustain: 0.1, release: 0.8, send: 0.8 },
      };
      note(m, t0 + step * beat, dur, hz(plan.root + 12 + s), { ...opts[d.lead], pan: (k % 2 ? 0.35 : -0.35) * (d.lead === "stab" ? 0 : 1) });
    };
    if (b > 0 || plan.mood !== "bold") {
      if (d.lead === "pluck") for (let k = 0; k < 8; k++) lead(k * 0.5, k, beat * 0.4, 0.05);
      else if (d.lead === "bell") {
        for (let k = 0; k < 4; k++) if (k !== 3 || b % 2 === 0) lead(k, k, beat * 0.5, 0.05);
      } else if (d.lead === "stab") for (const k of [0.5, 1.5, 2.75, 3.5]) lead(k, 0, beat * 0.25, 0.06);
      else for (let k = 0; k < 4; k++) lead(k, k * 2, beat * 0.8, 0.04);
    }
    // drums (the first bar is an intro without them, except the bold mood)
    if (b === 0 && plan.mood !== "bold") continue;
    if (d.drums === "pop") {
      kick(m, t0, 0.5);
      kick(m, t0 + 2 * beat, 0.5);
      kick(m, t0 + 2.5 * beat, 0.3);
      for (const s of [1, 3]) noiseHit(m, t0 + s * beat, 0.16, 0.07, 4000, 0, 0.3, rand);
      for (let k = 0; k < 8; k++) noiseHit(m, t0 + k * 0.5 * beat, k % 2 ? 0.05 : 0.03, 0.02, 12000, 0.3, 0, rand);
    } else if (d.drums === "soft") {
      for (const s of [1, 3]) noiseHit(m, t0 + s * beat, 0.035, 0.03, 9000, -0.2, 0.4, rand);
    } else if (d.drums === "drive") {
      for (let k = 0; k < 4; k++) kick(m, t0 + k * beat, 0.55);
      for (const s of [1, 3]) noiseHit(m, t0 + s * beat, 0.18, 0.09, 3500, 0, 0.25, rand);
      for (let k = 0; k < 16; k++) noiseHit(m, t0 + k * 0.25 * beat, k % 4 === 2 ? 0.06 : 0.025, 0.015, 13000, 0.25, 0, rand);
    } else {
      kick(m, t0, 0.35);
      noiseHit(m, t0 + 2 * beat, 0.06, 0.05, 5000, 0.1, 0.5, rand);
    }
  }
  reverb(m, d.space);
  return master(m);
}

const made = new Map<string, { l: Float32Array; r: Float32Array }>();
/** synthMusic, kept for the other formats and languages of the same product in this run. */
export function cachedMusic(plan: MusicPlan, duration: number, seed: number): { l: Float32Array; r: Float32Array } {
  const key = `${plan.mood}|${plan.root}|${seed}|${duration}`;
  let s = made.get(key);
  if (!s) {
    s = synthMusic(plan, duration, seed);
    if (made.size > 8) made.clear();
    made.set(key, s);
  }
  return s;
}

/** Soft clip, then bring the peak to -1 dBFS. */
function master(m: Mix): { l: Float32Array; r: Float32Array } {
  let peak = 1e-9;
  for (let i = 0; i < m.n; i++) {
    m.l[i] = Math.tanh(m.l[i]! * 1.2);
    m.r[i] = Math.tanh(m.r[i]! * 1.2);
    peak = Math.max(peak, Math.abs(m.l[i]!), Math.abs(m.r[i]!));
  }
  const g = 0.891 / peak;
  for (let i = 0; i < m.n; i++) {
    m.l[i]! *= g;
    m.r[i]! *= g;
  }
  return { l: m.l, r: m.r };
}

/** Whooshes at the scene changes (`cuts`, in seconds), as stereo samples. */
export function synthSfx(cuts: number[], duration: number, seed: number): { l: Float32Array; r: Float32Array } {
  const m = new Mix(Math.ceil(duration * RATE));
  const rand = rng(seed ^ 0x5bd1e995);
  cuts.forEach((cut, n) => {
    const len = 0.55;
    const start = Math.round((cut - 0.38) * RATE);
    // state-variable band-pass whose center sweeps up to the cut and back down
    let low = 0;
    let band = 0;
    const dir = n % 2 ? 1 : -1;
    for (let k = 0; k < len * RATE; k++) {
      const x = k / (len * RATE);
      const peakAt = 0.7;
      const env = x < peakAt ? (x / peakAt) ** 2 : Math.exp(-(x - peakAt) * 14);
      const fc = 400 + 3200 * (x < peakAt ? x / peakAt : 1 - (x - peakAt) / (1 - peakAt) * 0.7);
      const f = 2 * Math.sin((Math.PI * fc) / RATE);
      const input = rand() * 2 - 1;
      low += f * band;
      const high = input - low - 0.7 * band;
      band += f * high;
      m.add(start + k, band * env * 0.5, dir * (x * 1.2 - 0.6), 0.2);
    }
  });
  reverb(m, 0.15);
  let peak = 1e-9;
  for (let i = 0; i < m.n; i++) peak = Math.max(peak, Math.abs(m.l[i]!), Math.abs(m.r[i]!));
  const g = peak > 0.5 ? 0.5 / peak : 1;
  for (let i = 0; i < m.n; i++) {
    m.l[i]! *= g;
    m.r[i]! *= g;
  }
  return { l: m.l, r: m.r };
}

/** 16-bit stereo WAV. */
export function wavBytes(s: { l: Float32Array; r: Float32Array }): Buffer {
  const n = s.l.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s.l[i]!)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s.r[i]!)) * 32767), 46 + i * 4);
  }
  return buf;
}

/**
 * Write samples into the project as `<name>.m4a` (AAC, with FFmpeg) or, without FFmpeg, as
 * `<name>.wav`. Returns the project-relative path.
 */
export function writeAudio(projectDir: string, name: string, s: { l: Float32Array; r: Float32Array }): string {
  const wav = path.join(projectDir, "assets", `${name}.wav`);
  writeFileSync(wav, wavBytes(s));
  const m4a = path.join(projectDir, "assets", `${name}.m4a`);
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-c:a", "aac", "-b:a", "192k", m4a], { encoding: "utf8" });
  if (r.status !== 0) return `assets/${name}.wav`;
  rmSync(wav, { force: true });
  return `assets/${name}.m4a`;
}
