// Subtitles of what people say in the user's own footage: the clip's sound is read on this machine
// (sherpa-onnx: Silero voice activity detection, then SenseVoice or Whisper), nothing is uploaded.
// Results are cached per file, range, model and language, so a second build reads nothing again.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cacheDir, runtimePath, speakerModels, speechModelDir, speechModelFor, SPEECH_MODELS, vadFile } from "./addons.ts";
import { splitWords } from "./captions.ts";
import type { Language } from "./schema.ts";

export class SpeechError extends Error {}

export interface Speech {
  /** Seconds from the start of the range that was read. */
  start: number;
  end: number;
  text: string;
  /** When each word of `text` (as captions split it) starts, on the same clock, when the recognizer timed its words. */
  at?: number[];
  /** Who says it (opm setup speakers): 1 for the first voice heard in the range, 2 for the next... */
  who?: number;
}

/**
 * Each line's speaker: the voice that covers most of it, numbered from 1 in the order the voices are
 * first heard. A line no turn covers by at least a third gets none.
 */
export function assignSpeakers(lines: Speech[], turns: { start: number; end: number; speaker: number }[]): Speech[] {
  const order = new Map<number, number>();
  for (const t of [...turns].sort((a, b) => a.start - b.start)) if (!order.has(t.speaker)) order.set(t.speaker, order.size + 1);
  return lines.map((l) => {
    const by = new Map<number, number>();
    for (const t of turns) {
      const o = Math.min(l.end, t.end) - Math.max(l.start, t.start);
      if (o > 0) by.set(t.speaker, (by.get(t.speaker) ?? 0) + o);
    }
    let best: number | undefined;
    let most = 0;
    for (const [s, o] of by) if (o > most) { most = o; best = s; }
    const { who: _old, ...rest } = l;
    return best !== undefined && most >= (l.end - l.start) / 3 ? { ...rest, who: order.get(best)! } : rest;
  });
}

const letters = (s: string) => [...s.normalize("NFKC").toLowerCase()].filter((ch) => /[\p{L}\p{N}]/u.test(ch));

/**
 * When each word of the line starts, from the recognizer's timed tokens: the words are matched to
 * the tokens letter by letter. Undefined when they do not line up (the recognizer wrote "twenty"
 * and the text says "20"): captions then spread the words over the line by their length.
 */
export function alignWords(text: string, tokens: string[], ts: number[], lang: Language): number[] | undefined {
  const stream: { ch: string; t: number }[] = [];
  tokens.forEach((tok, i) => { for (const ch of letters(tok)) stream.push({ ch, t: ts[i]! }); });
  if (!stream.length) return undefined;
  const at: number[] = [];
  let k = 0;
  for (const w of splitWords(text, lang)) {
    const ls = letters(w);
    if (!ls.length) { at.push(at.length ? at[at.length - 1]! : stream[0]!.t); continue; }
    if (ls.some((ch, j) => stream[k + j]?.ch !== ch)) return undefined;
    at.push(stream[k]!.t);
    k += ls.length;
  }
  return k === stream.length ? at : undefined;
}

export interface SpeechJob {
  file: string;
  /** Seconds into the file. */
  start: number;
  length: number;
}

/** The language code sherpa-onnx takes for each product language. */
const CODE: Record<Language, string> = { en: "en", "zh-CN": "zh", "zh-TW": "zh", ja: "ja", ko: "ko", es: "es", fr: "fr", de: "de", pt: "pt", ru: "ru", ar: "ar" };

// What recognizers print for crowd noise, music and silence rather than words.
const NOISE = [
  /^[\s\p{P}\p{S}]*$/u,
  /^[(\[（【].*[)\]）】]$/u,
  /^(thank you|thanks)( (so much|very much))?( for watching)?[.!]?$/i,
  /^(please )?(like and )?subscribe/i,
  /字幕|字幕組|订阅|訂閱|点赞|點贊|謝謝觀看|谢谢观看|ご視聴ありがとう/u,
  // only fillers ("um", "嗯，那个", "えーと"): a pause, not words; tightened clips cut it out
  /^(?:(?:um+|uh+|uhm|er+m?|ah+|oh+|eh+|hmm+|mm+|嗯+|啊+|哦+|呃+|额+|唔+|那个|就是|然后|えー+と?|あの+|음+|어+)[\s,，、.。!！?？…~-]*)+$/iu,
];



/**
 * Keep the parts that look like real speech: not bracketed sound tags ("(laughs)", "[Music]"), not the
 * sign-off lines recognizers make up over noise, and not blips too short to be a phrase.
 */
export function cleanSpeech(segs: Speech[], minSeconds = 0.6): Speech[] {
  return segs
    .map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ").trim() }))
    .filter((s) => s.end - s.start >= minSeconds && !NOISE.some((re) => re.test(s.text)));
}

/**
 * The parts heard in the first `length` seconds: a part cut by the end is kept (and cut) when most of
 * it is inside, so a sentence is not shown for words the video no longer plays.
 */
export function within(segs: Speech[], length: number): Speech[] {
  return segs.filter((s) => Math.min(s.end, length) - s.start >= Math.max(0.5, (s.end - s.start) * 0.6)).map((s) => ({ ...s, end: Math.min(s.end, length) }));
}

function workerPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const js = path.join(here, "speech-worker.js");
  return existsSync(js) ? js : path.join(here, "speech-worker.ts");
}

/** Which model would read this language, or why none can. */
export function speechReady(lang: Language, model?: string): { model: string } | { error: string } {
  if (model && !SPEECH_MODELS[model]) return { error: `unknown speech model "${model}". Available: ${Object.keys(SPEECH_MODELS).join(", ")}` };
  if (!runtimePath("voice")) return { error: `speech subtitles need the local speech add-on: run "opm setup speech" (${SPEECH_MODELS.sensevoice!.size}, Mandarin/English/Japanese/Korean) or "opm setup speech whisper-base" for other languages` };
  const id = speechModelFor(lang, model);
  if (!id || !vadFile()) {
    const sv = ["zh-CN", "zh-TW", "en", "ja", "ko"].includes(lang);
    return { error: model ? `speech model ${model} is not installed: run "opm setup speech ${model}"` : `no installed speech model reads ${lang}: run "opm setup speech${sv ? "" : " whisper-base"}"` };
  }
  return { model: id };
}

function key(job: SpeechJob, model: string, lang: Language): string {
  const st = statSync(job.file);
  return createHash("sha1").update(`${path.resolve(job.file)}\u0000${st.size}\u0000${st.mtimeMs}\u0000${job.start}\u0000${job.length}\u0000${model}\u0000${lang}\u0000v2${speakerModels() ? "-who" : ""}`).digest("hex").slice(0, 20);
}

/**
 * What is said in each range, cleaned, in seconds from the range's start. One recognizer run for all
 * ranges that are not cached yet. Read the whole footage and cut with within(): words cut in half
 * at the end of a range are misheard.
 */
export function transcribe(jobs: SpeechJob[], lang: Language, model?: string): { model: string; results: Speech[][] } {
  const ready = speechReady(lang, model);
  if ("error" in ready) throw new SpeechError(ready.error);
  const id = ready.model;
  const dir = cacheDir("speech");
  mkdirSync(dir, { recursive: true });
  const keys = jobs.map((j) => key(j, id, lang));
  const results: (Speech[] | undefined)[] = keys.map((k) => {
    try {
      return JSON.parse(readFileSync(path.join(dir, `${k}.json`), "utf8")) as Speech[];
    } catch {
      return undefined;
    }
  });
  const todo = jobs.map((j, i) => ({ j, i })).filter(({ i }) => !results[i]);
  if (todo.length) {
    const tmp = path.join(os.tmpdir(), `opm-speech-${process.pid}-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
    try {
      const wavs = todo.map(({ j, i }) => {
        const wav = path.join(tmp, `${i}.wav`);
        const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(j.start), "-t", String(j.length), "-i", j.file, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav], { encoding: "utf8" });
        if (r.status !== 0 || !existsSync(wav)) throw new SpeechError(`could not read the sound of ${j.file}: ${(r.stderr || r.error?.message || "no sound track?").trim().slice(-300)}`);
        return wav;
      });
      const m = SPEECH_MODELS[id]!;
      const job = {
        runtime: runtimePath("voice")!,
        vad: vadFile()!,
        model: { kind: m.kind, dir: speechModelDir(id)!, ...(m.kind === "whisper" ? { prefix: id.replace(/^whisper-/, "") } : {}) },
        language: m.kind === "sensevoice" && !["zh", "en", "ja", "ko"].includes(CODE[lang]) ? "" : CODE[lang],
        threads: Math.max(1, Math.min(4, os.availableParallelism())),
        wavs,
        ...(speakerModels() ? { speakers: speakerModels() } : {}),
      };
      const r = spawnSync(process.execPath, [workerPath()], { input: JSON.stringify(job), encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 30 * 60 * 1000 });
      let res: { ok?: boolean; results?: (Speech & { tokens?: string[]; ts?: number[] })[][]; turns?: { start: number; end: number; speaker: number }[][] } = {};
      try {
        res = JSON.parse((r.stdout ?? "").trim().split("\n").pop() ?? "");
      } catch {
        // reported below
      }
      if (r.status !== 0 || !res.ok || !res.results) throw new SpeechError(`speech recognition (${id}) failed: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
      todo.forEach(({ i }, n) => {
        const heard = cleanSpeech((res.results![n] ?? []).map(({ tokens, ts, ...s }) => {
          const at = tokens && ts ? alignWords(s.text.replace(/\s+/g, " ").trim(), tokens, ts, lang) : undefined;
          return at ? { ...s, at } : s;
        }));
        const segs = res.turns?.[n] ? assignSpeakers(heard, res.turns[n]!) : heard;
        results[i] = segs;
        writeFileSync(path.join(dir, `${keys[i]}.json`), JSON.stringify(segs));
      });
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  return { model: id, results: results as Speech[][] };
}

/**
 * Write down what is said in each clip of a product.json that has "speech" (or every clip with
 * `all`), as its "transcript": lines with seconds in the video file. A transcript is text like any
 * other, so `opm translate` translates it and each language's video shows its own subtitles.
 */
/**
 * Move a clip's start and end to the edges of what is said, so no sentence is cut in half: a line
 * that starts just before the clip pulls the start back to it (up to 3 s), or else is left out; a
 * line that runs past the end pushes the end out to it (up to 3 s, within the file and 15 s in
 * all), or else is left out. Lines are seconds in the file. Undefined when nothing changes.
 */
export function sentenceSpan(lines: { start: number; end: number }[], start: number, length: number, fileLength: number): { start: number; length: number } | undefined {
  const PAD = 0.2;
  const REACH = 3;
  const MAX = 15;
  const MIN = 1.5;
  const end0 = start + length;
  const inside = lines.filter((l) => l.end > start + 0.05 && l.start < end0 - 0.05).sort((a, b) => a.start - b.start);
  if (!inside.length) return undefined;
  let s = start;
  let e = end0;
  const first = inside[0]!;
  if (first.start < start) {
    if (start - first.start <= REACH) s = Math.max(0, first.start - PAD);
    else if (inside[1]) s = Math.max(first.end, inside[1].start - PAD);
    else s = Math.min(first.end, end0 - MIN);
  }
  const last = inside[inside.length - 1]!;
  if (last.end > end0) {
    if (last.end - end0 <= REACH && last.end <= fileLength + 1e-6 && last.end - s <= MAX) e = Math.min(fileLength, last.end + PAD);
    else if (inside.length > 1) e = Math.min(end0, inside[inside.length - 2]!.end + PAD);
    else e = Math.max(s + MIN, Math.min(end0, last.start));
  }
  if (e - s < MIN) return undefined;
  const r = (x: number) => Math.round(x * 100) / 100;
  const out = { start: r(s), length: r(e - s) };
  return Math.abs(out.start - start) < 0.05 && Math.abs(out.length - length) < 0.05 ? undefined : out;
}

export function writeTranscripts(file: string, o: { model?: string; all?: boolean; force?: boolean } = {}): { clips: number; lines: number; model?: string; skipped: string[]; moved: string[] } {
  const abs = path.resolve(file);
  const raw = JSON.parse(readFileSync(abs, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>;
  const clips = Array.isArray(raw.clips) ? (raw.clips as unknown[]) : [];
  const base = typeof raw.language === "string" ? (raw.language as Language) : "en";
  const skipped: string[] = [];
  const todo: { c: Record<string, unknown>; lang: Language; job: SpeechJob; i: number }[] = [];
  const moved: string[] = [];
  clips.forEach((x, i) => {
    const c = (typeof x === "string" ? { src: x } : x) as Record<string, unknown>;
    if (typeof x === "string") clips[i] = c;
    if (!c || typeof c.src !== "string") return;
    if (!c.speech && !o.all) return;
    if (c.transcript && !o.force) return void skipped.push(`clips[${i}]: has a transcript (--force to read it again)`);
    const lang = typeof c.speech === "string" ? (c.speech as Language) : base;
    const src = path.resolve(path.dirname(abs), c.src);
    if (!existsSync(src)) return void skipped.push(`clips[${i}]: ${c.src} not found`);
    const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src], { encoding: "utf8" });
    const len = Number(String(r.stdout ?? "").trim());
    if (!(len > 0)) return void skipped.push(`clips[${i}]: could not read ${c.src}`);
    todo.push({ c, lang, job: { file: src, start: 0, length: len }, i });
  });
  let lines = 0;
  let model: string | undefined;
  for (const lang of [...new Set(todo.map((t) => t.lang))]) {
    const group = todo.filter((t) => t.lang === lang);
    const res = transcribe(group.map((g) => g.job), lang, o.model);
    model = res.model;
    res.results.forEach((segs, n) => {
      const c = group[n]!.c;
      c.transcript = segs.map((s) => ({ start: +s.start.toFixed(2), end: +s.end.toFixed(2), text: s.text }));
      // the language it is written in, so translated versions know to use the translation
      if (!c.speech) c.speech = lang;
      lines += segs.length;
      // whole sentences: the clip starts and ends where someone starts and stops speaking
      const fileLen = group[n]!.job.length;
      const st = typeof c.start === "number" ? c.start : 0;
      const ln = typeof c.duration === "number" ? Math.min(c.duration, fileLen - st) : fileLen - st;
      const span = sentenceSpan(c.transcript as { start: number; end: number }[], st, ln, fileLen);
      if (span) {
        c.start = span.start;
        c.duration = span.length;
        moved.push(`clips[${group[n]!.i}]: ${st}s to ${+(st + ln).toFixed(2)}s became ${span.start}s to ${+(span.start + span.length).toFixed(2)}s`);
      }
    });
  }
  if (todo.length) writeFileSync(abs, JSON.stringify(raw, null, 2) + "\n");
  return { clips: todo.length, lines, ...(model ? { model } : {}), skipped, moved };
}
