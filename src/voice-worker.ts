// Child process for the local neural voices (sherpa-onnx): reads one job as JSON on stdin, loads the
// model once, writes one WAV file per line and prints a JSON result. Run by voice.ts, so the native
// add-on loads only when a product asks for it, and a crash there cannot take the CLI down.
import { createRequire } from "node:module";
import path from "node:path";

interface Job {
  runtime: string;
  model: { kind: "kokoro" | "vits"; dir: string; onnx?: string };
  threads: number;
  items: { text: string; sid: number; speed: number; out: string }[];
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
const require = createRequire(path.join(job.runtime, "package.json"));
const sherpa = require(job.runtime);
const d = (f: string) => path.join(job.model.dir, f);
const model =
  job.model.kind === "kokoro"
    ? {
        kokoro: {
          model: d("model.int8.onnx"),
          voices: d("voices.bin"),
          tokens: d("tokens.txt"),
          lexicon: `${d("lexicon-us-en.txt")},${d("lexicon-zh.txt")}`,
          dataDir: d("espeak-ng-data"),
          dictDir: d("dict"),
        },
      }
    : { vits: { model: d(job.model.onnx!), tokens: d("tokens.txt"), dataDir: d("espeak-ng-data") } };
const ruleFsts = job.model.kind === "kokoro" ? ["date-zh.fst", "phone-zh.fst", "number-zh.fst"].map(d).join(",") : "";
const tts = new sherpa.OfflineTts({ model: { ...model, numThreads: job.threads, provider: "cpu", debug: false }, maxNumSentences: 1, ...(ruleFsts ? { ruleFsts } : {}) });
const done: string[] = [];
for (const it of job.items) {
  const a = tts.generate({ text: it.text, sid: it.sid, speed: it.speed });
  if (!a || !a.samples || a.samples.length === 0) {
    process.stdout.write(JSON.stringify({ ok: false, error: `no audio for "${it.text}"` }) + "\n");
    process.exit(1);
  }
  sherpa.writeWave(it.out, { samples: a.samples, sampleRate: a.sampleRate });
  done.push(it.out);
}
process.stdout.write(JSON.stringify({ ok: true, files: done }) + "\n");
