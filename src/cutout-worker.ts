// Child process for background removal: reads one job as JSON on stdin, runs the ONNX model on each
// photo (already decoded to raw RGB at the model's size by cutout.ts) and writes the mask as raw
// 8-bit gray, with the box around the product. Run by cutout.ts, so ONNX Runtime loads only when a
// product asks for cut-outs. FFmpeg runs in the parent: a process holding a large model may not be
// able to start another one.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

interface Job {
  runtime: string;
  model: { file: string; size: number; mean: [number, number, number]; std: [number, number, number]; output: "minmax" | "sigmoid" };
  threads: number;
  items: { rgb: string; mask: string }[];
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let s = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => (s += d));
    process.stdin.on("end", () => resolve(s));
  });
}

const job = JSON.parse(await readStdin()) as Job;
const ort = createRequire(path.join(job.runtime, "package.json"))(job.runtime);
const session = await ort.InferenceSession.create(job.model.file, { intraOpNumThreads: job.threads, graphOptimizationLevel: "all" });
const S = job.model.size;
const results: unknown[] = [];

for (const it of job.items) {
  const px = readFileSync(it.rgb);
  let max = 1;
  for (let i = 0; i < S * S * 3; i++) if (px[i]! > max) max = px[i]!;
  const input = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) {
    for (let c = 0; c < 3; c++) input[c * S * S + i] = (px[i * 3 + c]! / max - job.model.mean[c]!) / job.model.std[c]!;
  }
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, S, S]) });
  const data = out[session.outputNames[0]].data as Float32Array;
  const m = new Float32Array(S * S);
  if (job.model.output === "sigmoid") for (let i = 0; i < m.length; i++) m[i] = 1 / (1 + Math.exp(-data[i]!));
  else {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < m.length; i++) {
      lo = Math.min(lo, data[i]!);
      hi = Math.max(hi, data[i]!);
    }
    for (let i = 0; i < m.length; i++) m[i] = hi > lo ? (data[i]! - lo) / (hi - lo) : 0;
  }
  // A little contrast on the mask: faint haze around the product goes, soft edges stay.
  const alpha = new Float32Array(S * S);
  for (let i = 0; i < alpha.length; i++) alpha[i] = Math.min(1, Math.max(0, (m[i]! - 0.06) / 0.88));
  // Keep the product: the solid region with the most weight, counting pixels near the middle of the
  // photo more (products are photographed in the middle). Other things the model also picked out (a
  // cup, a window across the room) go, with a 4-pixel margin so the product's soft edge stays.
  const label = new Int32Array(S * S).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i]! <= 0.5 || label[i] !== -1) continue;
    const id = sizes.length;
    let n = 0;
    const c = (S - 1) / 2;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % S;
      const y = (k - x) / S;
      const d2 = ((x - c) / S) ** 2 + ((y - c) / S) ** 2;
      n += Math.exp(-d2 / (2 * 0.25 * 0.25));
      for (const j of [x > 0 ? k - 1 : -1, x < S - 1 ? k + 1 : -1, y > 0 ? k - S : -1, y < S - 1 ? k + S : -1]) {
        if (j >= 0 && label[j] === -1 && alpha[j]! > 0.5) {
          label[j] = id;
          stack.push(j);
        }
      }
    }
    sizes.push(n);
  }
  const main = sizes.indexOf(Math.max(...sizes, 0));
  const near = new Uint8Array(S * S);
  const R = 4;
  for (let i = 0; i < alpha.length; i++) {
    if (label[i] !== main) continue;
    const x = i % S;
    const y = (i - x) / S;
    // Only edge pixels need to spread.
    if (x > 0 && x < S - 1 && y > 0 && y < S - 1 && label[i - 1] === main && label[i + 1] === main && label[i - S] === main && label[i + S] === main) {
      near[i] = 1;
      continue;
    }
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx >= 0 && xx < S && yy >= 0 && yy < S) near[yy * S + xx] = 1;
    }
  }
  const gray = Buffer.alloc(S * S);
  let x0 = S, y0 = S, x1 = -1, y1 = -1, on = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const v = main >= 0 && near[i] && (label[i] === main || label[i] === -1) ? alpha[i]! : 0;
      gray[i] = Math.round(v * 255);
      if (v > 0.5) {
        on++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  writeFileSync(it.mask, gray);
  results.push({ coverage: on / (S * S), box: on ? [x0 / S, y0 / S, (x1 + 1) / S, (y1 + 1) / S] : undefined });
}
process.stdout.write(JSON.stringify({ ok: true, results }) + "\n");
