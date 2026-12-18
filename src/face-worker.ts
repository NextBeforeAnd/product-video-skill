// Child process for face finding: reads one job as JSON on stdin, runs the UltraFace model on each
// frame (already decoded by face.ts to raw RGB at the model's 320×240) and prints the faces it is
// sure of, as JSON on the last line. Run by face.ts, so ONNX Runtime loads only when a clip needs it.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

interface Job {
  runtime: string;
  model: string;
  threads: number;
  /** Raw RGB frames, one after another, each W×H. */
  frames: string;
}

const W = 320;
const H = 240;
/** How sure the model must be, and how much two boxes may overlap before the weaker one goes. */
const MIN_SCORE = 0.7;
const NMS_IOU = 0.3;

type Box = [number, number, number, number, number];

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let s = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => (s += d));
    process.stdin.on("end", () => resolve(s));
  });
}

function iou(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const i = w * h;
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i || 1);
}

const job = JSON.parse(await readStdin()) as Job;
const ort = createRequire(path.join(job.runtime, "package.json"))(job.runtime);
const session = await ort.InferenceSession.create(job.model, { intraOpNumThreads: job.threads, logSeverityLevel: 3 });
const raw = readFileSync(job.frames);
const size = W * H * 3;
const out: number[][][] = [];
const input = new Float32Array(3 * W * H);
for (let o = 0; o + size <= raw.length; o += size) {
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) input[c * W * H + i] = (raw[o + i * 3 + c]! - 127) / 128;
  const r = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
  const scores = r.scores.data as Float32Array;
  const boxes = r.boxes.data as Float32Array;
  const cand: Box[] = [];
  for (let k = 0; k < scores.length / 2; k++) {
    const s = scores[k * 2 + 1]!;
    if (s >= MIN_SCORE) cand.push([boxes[k * 4]!, boxes[k * 4 + 1]!, boxes[k * 4 + 2]!, boxes[k * 4 + 3]!, s]);
  }
  cand.sort((a, b) => b[4] - a[4]);
  const keep: Box[] = [];
  for (const b of cand) if (keep.length < 8 && keep.every((k) => iou(k, b) < NMS_IOU)) keep.push(b);
  out.push(keep.map((b) => b.map((v) => Math.round(v * 1000) / 1000)));
}
console.log(JSON.stringify({ ok: true, faces: out }));
