import { spawnSync } from "node:child_process";

export interface BeatGrid {
  /** Beats per minute. */
  bpm: number;
  /** Beat times in seconds from where the music starts in the video. */
  beats: number[];
  /** 0-1: how clearly the music has a steady pulse. Below about 0.3 the grid is a guess. */
  confidence: number;
}

const RATE = 11025;
const HOP = 128;

/** Decode mono samples with FFmpeg. Undefined when FFmpeg is missing or cannot read the file. */
function decode(file: string, start: number, seconds: number): Float32Array | undefined {
  const r = spawnSync(
    "ffmpeg",
    // Looped, like the music in the video when it is shorter than the video.
    ["-v", "error", "-stream_loop", "-1", "-ss", String(start), "-i", file, "-t", String(seconds), "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"],
    { maxBuffer: 256 * 1024 * 1024 },
  );
  if (r.status !== 0 || r.stdout.length < 4) return undefined;
  const b = r.stdout as Buffer;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length - (b.length % 4))));
}

/** Onset strength per hop: how much the loudness rises (half-wave rectified log-energy difference). */
function onsets(x: Float32Array): Float32Array {
  const n = Math.floor(x.length / HOP);
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    // High-passed energy (first difference) favours drum hits and note attacks over sustained bass.
    for (let j = i * HOP + 1; j < (i + 1) * HOP; j++) {
      const d = x[j]! - x[j - 1]!;
      s += d * d;
    }
    e[i] = Math.log(1e-9 + s);
  }
  const o = new Float32Array(n);
  for (let i = 1; i < n; i++) o[i] = Math.max(0, e[i]! - e[i - 1]!);
  // Remove the local mean so steady noise does not count.
  const w = 16;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    let c = 0;
    for (let j = Math.max(0, i - w); j < Math.min(n, i + w); j++) {
      m += o[j]!;
      c++;
    }
    out[i] = Math.max(0, o[i]! - m / c);
  }
  return out;
}

/** Find the tempo and beat times of a music file, from `start` seconds for `seconds` seconds. */
export function detectBeats(file: string, start: number, seconds: number): BeatGrid | undefined {
  const x = decode(file, start, seconds);
  if (!x || x.length < RATE * 4) return undefined;
  return beatsFromSamples(x, RATE);
}

/** Tempo and beats of mono samples (exported for tests). */
export function beatsFromSamples(x: Float32Array, rate: number): BeatGrid | undefined {
  if (rate !== RATE) throw new Error(`expected ${RATE} Hz samples`);
  const o = onsets(x);
  const fps = RATE / HOP;
  const n = o.length;
  if (n < fps * 4) return undefined;
  // Autocorrelation over 60-180 BPM, weighted toward 120 BPM so half/double tempo lose ties.
  const ac = (lag: number) => {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += o[i]! * o[i + lag]!;
    return s / (n - lag);
  };
  let energy = 0;
  for (let i = 0; i < n; i++) energy += o[i]! * o[i]!;
  energy /= n;
  if (energy <= 0) return undefined;
  let bestLag = 0;
  let bestScore = -1;
  let bestRaw = 0;
  const minLag = Math.floor((fps * 60) / 180);
  const maxLag = Math.ceil((fps * 60) / 60);
  for (let lag = minLag; lag <= maxLag; lag++) {
    const raw = ac(lag);
    const bpm = (60 * fps) / lag;
    const weight = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    const score = raw * weight;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
      bestRaw = raw;
    }
  }
  // Refine the period to a fraction of a hop with a parabola through the neighbours.
  const a = ac(bestLag - 1);
  const c = ac(bestLag + 1);
  const den = a - 2 * bestRaw + c;
  const period = den < 0 ? bestLag + (0.5 * (a - c)) / den : bestLag;
  // Phase: the offset whose comb of beats collects the most onset strength.
  let bestPhase = 0;
  let phaseScore = -1;
  for (let ph = 0; ph < period; ph += 0.25) {
    let s = 0;
    for (let t = ph; t < n; t += period) {
      const i = Math.round(t);
      s += Math.max(o[i] ?? 0, 0.5 * (o[i - 1] ?? 0), 0.5 * (o[i + 1] ?? 0));
    }
    if (s > phaseScore) {
      phaseScore = s;
      bestPhase = ph;
    }
  }
  const beats: number[] = [];
  for (let t = bestPhase; t < n; t += period) beats.push(Math.round((t / fps) * 1000) / 1000);
  const confidence = Math.max(0, Math.min(1, bestRaw / energy));
  return { bpm: Math.round(((60 * fps) / period) * 10) / 10, beats, confidence: Math.round(confidence * 100) / 100 };
}
