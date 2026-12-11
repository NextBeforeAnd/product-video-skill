// Synthesizes the demo music bed used by the examples (no samples, no third-party audio).
// Output: a 16-second loop as WAV, converted to AAC (.m4a) with ffmpeg.
// Usage: node scripts/make-demo-music.mjs <out.m4a>
import { writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";

const out = process.argv[2] ?? "music.m4a";
const RATE = 44100;
const BPM = 120;
const BEAT = 60 / BPM;
const BARS = 8;
const LEN = BARS * 4 * BEAT; // 16 s
const N = Math.round(LEN * RATE);
const L = new Float32Array(N);
const R = new Float32Array(N);

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// C - Am - F - G, two bars each
const CHORDS = [
  [48, 55, 60, 64],
  [45, 52, 57, 60],
  [41, 48, 53, 57],
  [43, 50, 55, 59],
];

function add(buf, start, samples, fn) {
  const s0 = Math.round(start * RATE);
  for (let i = 0; i < samples; i++) {
    const j = (s0 + i) % N; // wrap so the loop point is seamless
    buf[j] += fn(i / RATE);
  }
}

// Pad: detuned sines with slow attack and release, one chord per two bars.
CHORDS.forEach((chord, c) => {
  const start = c * 8 * BEAT;
  const dur = 8 * BEAT + 1.5;
  for (const [k, note] of chord.entries()) {
    const f = hz(note);
    const pan = 0.35 + 0.1 * k;
    const env = (t) => Math.min(1, t / 1.2) * Math.min(1, Math.max(0, (dur - t) / 1.5));
    const voice = (t) => 0.045 * env(t) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.003 * t + 1) + 0.18 * Math.sin(4 * Math.PI * f * t));
    add(L, start, Math.round(dur * RATE), (t) => voice(t) * (1 - pan));
    add(R, start, Math.round(dur * RATE), (t) => voice(t) * pan);
  }
});

// Pluck arpeggio in eighth notes, one octave up.
for (let step = 0; step < BARS * 8; step++) {
  const chord = CHORDS[Math.floor(step / 16)];
  const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
  const note = chord[pattern[step % 8]] + 12;
  const f = hz(note);
  const start = step * (BEAT / 2);
  const accent = step % 4 === 0 ? 1 : 0.7;
  const pan = step % 2 ? 0.65 : 0.35;
  const voice = (t) => 0.07 * accent * Math.exp(-t * 6) * Math.min(1, t * 400) * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(6 * Math.PI * f * t) * Math.exp(-t * 10));
  add(L, start, Math.round(0.8 * RATE), (t) => voice(t) * (1 - pan));
  add(R, start, Math.round(0.8 * RATE), (t) => voice(t) * pan);
}

// Soft kick on beats 1 and 3, light shaker on the off-beats.
let seed = 7;
const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
for (let beat = 0; beat < BARS * 4; beat++) {
  if (beat % 2 === 0) {
    const kick = (t) => 0.22 * Math.exp(-t * 9) * Math.sin(2 * Math.PI * (50 + 70 * Math.exp(-t * 30)) * t);
    add(L, beat * BEAT, Math.round(0.4 * RATE), kick);
    add(R, beat * BEAT, Math.round(0.4 * RATE), kick);
  }
  const s0 = beat * BEAT + BEAT / 2;
  add(L, s0, Math.round(0.08 * RATE), (t) => 0.025 * Math.exp(-t * 60) * noise());
  add(R, s0, Math.round(0.08 * RATE), (t) => 0.025 * Math.exp(-t * 60) * noise());
}

// Normalize to -3 dBFS peak and write 16-bit PCM WAV.
let peak = 0;
for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const gain = 0.707 / peak;
const data = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * gain)) * 32767), i * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * gain)) * 32767), i * 4 + 2);
}
const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + data.length, 4);
header.write("WAVE", 8);
header.write("fmt ", 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(2, 22);
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 4, 28);
header.writeUInt16LE(4, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(data.length, 40);
const wav = path.join(tmpdir(), `opm-music-${process.pid}.wav`);
writeFileSync(wav, Buffer.concat([header, data]));
if (out.endsWith(".wav")) {
  writeFileSync(out, Buffer.concat([header, data]));
} else {
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-c:a", "aac", "-b:a", "128k", out], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
rmSync(wav, { force: true });
console.log(`wrote ${out} (${LEN}s)`);
