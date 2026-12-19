// Child process for local speech recognition (sherpa-onnx): reads one job as JSON on stdin, loads the
// voice activity model and the recognizer once, and prints the spoken parts of each WAV file (16 kHz
// mono) with their times as one JSON line. Run by speech.ts, so the native add-on loads only when a
// clip asks for subtitles of its speech, and a crash there cannot take the CLI down.
import { createRequire } from "node:module";
import path from "node:path";

interface Job {
  runtime: string;
  vad: string;
  model: { kind: "sensevoice" | "whisper"; dir: string; prefix?: string };
  /** sherpa-onnx language code ("zh", "en"), or "" to detect. */
  language: string;
  threads: number;
  wavs: string[];
  /** Who speaks when (opm setup speakers): the two models' files. */
  speakers?: { segmentation: string; embedding: string };
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let s = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (d) => (s += d));
    process.stdin.on("end", () => resolve(s));
  });
}

const RATE = 16000;
const job = JSON.parse(await readStdin()) as Job;
const require = createRequire(path.join(job.runtime, "package.json"));
const sherpa = require(job.runtime);
const d = (f: string) => path.join(job.model.dir, f);
const p = job.model.prefix ?? "";
const model =
  job.model.kind === "sensevoice"
    ? { senseVoice: { model: d("model.int8.onnx"), language: job.language, useInverseTextNormalization: 1 }, tokens: d("tokens.txt") }
    : { whisper: { encoder: d(`${p}-encoder.int8.onnx`), decoder: d(`${p}-decoder.int8.onnx`), language: job.language, task: "transcribe" }, tokens: d(`${p}-tokens.txt`) };
const rec = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { ...model, numThreads: job.threads, provider: "cpu", debug: 0 } });

const out: { start: number; end: number; text: string; tokens?: string[]; ts?: number[] }[][] = [];
const turns: { start: number; end: number; speaker: number }[][] = [];
const diarizer = job.speakers
  ? new sherpa.OfflineSpeakerDiarization({
      segmentation: { pyannote: { model: job.speakers.segmentation }, numThreads: job.threads },
      embedding: { model: job.speakers.embedding, numThreads: job.threads },
      clustering: { numClusters: -1, threshold: 0.6 },
      minDurationOn: 0.3,
      minDurationOff: 0.5,
    })
  : undefined;
for (const file of job.wavs) {
  const vad = new sherpa.Vad(
    { sileroVad: { model: job.vad, threshold: 0.5, minSpeechDuration: 0.25, minSilenceDuration: 0.4, maxSpeechDuration: 12, windowSize: 512 }, sampleRate: RATE, numThreads: 1, debug: false },
    120,
  );
  const wave = sherpa.readWave(file);
  const segs: { start: number; end: number; text: string; tokens?: string[]; ts?: number[] }[] = [];
  const drain = () => {
    while (!vad.isEmpty()) {
      const seg = vad.front();
      vad.pop();
      const s = rec.createStream();
      s.acceptWaveform({ sampleRate: RATE, samples: seg.samples });
      rec.decode(s);
      const res = rec.getResult(s);
      const text = String(res.text ?? "").trim();
      const start = +(seg.start / RATE).toFixed(3);
      // When the model times its tokens (SenseVoice does), keep them: captions light up each word as it is said.
      const timed = Array.isArray(res.tokens) && Array.isArray(res.timestamps) && res.tokens.length === res.timestamps.length && res.tokens.length > 0;
      if (text) segs.push({ start, end: +((seg.start + seg.samples.length) / RATE).toFixed(3), text, ...(timed ? { tokens: res.tokens.map(String), ts: res.timestamps.map((t: number) => +(start + t).toFixed(3)) } : {}) });
    }
  };
  for (let i = 0; i + 512 <= wave.samples.length; i += 512) {
    vad.acceptWaveform(wave.samples.subarray(i, i + 512));
    drain();
  }
  vad.flush();
  drain();
  out.push(segs);
  if (diarizer) turns.push((diarizer.process(wave.samples) as { start: number; end: number; speaker: number }[]).map((t) => ({ start: +t.start.toFixed(3), end: +t.end.toFixed(3), speaker: t.speaker })));
}
process.stdout.write(JSON.stringify({ ok: true, results: out, ...(diarizer ? { turns } : {}) }) + "\n");
