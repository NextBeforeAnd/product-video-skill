// Voiceover: a narration read from the product's own copy (or your script), spoken by a voice on this
// computer, placed in the scenes it describes. Each sentence is synthesized on its own, so its exact
// length is known: scenes are lengthened where the voice needs more time, the subtitles are the spoken
// sentences at the moment they are spoken, and the music is turned down under the voice.
//
// Engines: "system" (macOS `say`, Windows speech, espeak-ng on Linux), "local" (Kokoro and Piper voices
// through sherpa-onnx, installed with `opm setup voice`), "command" (any program that writes a WAV)
// and "http" (an OpenAI-compatible speech endpoint: a local server, or a hosted one with your key).
// "auto" picks a local voice model when one speaks the language, otherwise the system voice.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cacheDir, runtimePath, VOICE_MODELS, voiceModelDir } from "./addons.ts";
import { textWidth, type Language, type Product, type Voiceover } from "./schema.ts";
import { timingOf, type Scene } from "./plan.ts";
import type { Cue } from "./publish.ts";

export class VoiceError extends Error {}

export const VOICE_ENGINES = ["auto", "system", "local", "command", "http"] as const;
export type VoiceEngine = (typeof VOICE_ENGINES)[number];

/** Seconds of quiet before the first sentence of a scene, between sentences, and after the last. */
export const LEAD = 0.35;
export const GAP = 0.22;
export const TAIL = 0.35;
/** A scene that cannot get longer (video clips) may speak this much faster before sentences are left out. */
const MAX_TEMPO = 1.25;
/** Seconds a scene may run past its longest length for its narration. */
const GROW = 4;
const RATE = 48000;

// ---------------------------------------------------------------------------------------------
// What is said

const URLISH = /(https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+)/gi;

const TIMES: Partial<Record<Language, string>> = { en: " by ", "zh-CN": "乘", "zh-TW": "乘", ja: "×", ko: " 곱하기 ", de: " mal ", fr: " sur ", es: " por ", pt: " por ", ru: " на " };

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** An English number in words (whole numbers up to 999,999,999). */
export function englishNumber(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? "-" + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + englishNumber(n % 100) : "");
  for (const [size, word] of [[1e6, "million"], [1e3, "thousand"]] as const) {
    if (n >= size) return englishNumber(Math.floor(n / size)) + " " + word + (n % size ? " " + englishNumber(n % size) : "");
  }
  return String(n);
}

/** Units as words, for voices that would spell them out letter by letter. */
const UNITS: Partial<Record<Language, Record<string, string>>> = {
  en: { mm: "millimeters", cm: "centimeters", m: "meters", ml: "milliliters", mL: "milliliters", l: "liters", L: "liters", g: "grams", kg: "kilograms", lb: "pounds", lbs: "pounds", oz: "ounces", W: "watts", V: "volts", A: "amps", mAh: "milliamp hours", h: "hours", min: "minutes", pcs: "pieces", "°C": "degrees Celsius", "°F": "degrees Fahrenheit", "%": "percent" },
  "zh-CN": { mm: "毫米", cm: "厘米", m: "米", ml: "毫升", mL: "毫升", l: "升", L: "升", g: "克", kg: "千克", W: "瓦", V: "伏", A: "安", mAh: "毫安时", h: "小时", min: "分钟", pcs: "件", "°C": "摄氏度", "%": "%" },
};

const RANGE: Partial<Record<Language, string>> = { en: " to ", "zh-CN": "至", "zh-TW": "至", ja: "から", ko: "에서 ", es: " a ", fr: " à ", de: " bis ", pt: " a ", ru: " до ", ar: " إلى " };

/** Numbers and units as a voice should say them: "750 ml" is "seven hundred fifty milliliters". */
export function sayNumbers(text: string, lang: Language): string {
  const units = UNITS[lang] ?? UNITS[lang === "zh-TW" ? "zh-CN" : "en"]!;
  let t = text
    .replace(/(\d)\s*[–—-]\s*(\d)/g, `$1${RANGE[lang] ?? " "}$2`)
    .replace(/\s+\/\s+/g, ", ")
    .replace(/(\d+)\/(\d+)/g, "$1 $2").replace(/(\d)\s*(mAh|mm|cm|ml|mL|kg|lbs|lb|oz|pcs|min|°C|°F|%|m|l|L|g|W|V|A|h)(?![A-Za-z])/g, (_, d: string, u: string) => `${d} ${units[u] ?? u}`);
  if (lang === "zh-CN" || lang === "zh-TW") t = t.replace(/(\d) (毫米|厘米|米|毫升|升|克|千克|瓦|伏|安|毫安时|小时|分钟|件|摄氏度|%)/g, "$1$2");
  if (lang !== "en") return t;
  const whole = (m: string) => {
    const n = Number(m.replace(/,/g, ""));
    return n < 1e9 ? englishNumber(n) : m;
  };
  return t
    .replace(/(\d+)\.(\d+)/g, (_, a: string, b: string) => `${whole(a)} point ${[...b].map((d) => ONES[Number(d)]).join(" ")}`)
    .replace(/\d{1,3}(,\d{3})+|\d+/g, whole);
}

/** Text as it should be read aloud: no web or mail addresses, no symbols a voice reads badly. */
export function spoken(text: string, lang: Language): string {
  return sayNumbers(text.replace(URLISH, " "), lang)
    .replace(/[Øø⌀]\s*/g, "")
    .replace(/\s*[×]\s*/g, TIMES[lang] ?? " x ")
    .replace(/[“”"«»「」『』]/g, "")
    .replace(/[•·|]/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?，。；：！？])/g, "$1")
    .replace(/^[\s,，;:：]+|[\s,，;:：]+$/g, "")
    .trim();
}

const CJK_END = /[。！？]/;

/** Split a passage into sentences; each is synthesized and subtitled on its own. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let cur = "";
    const chars = [...para];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i]!;
      cur += ch;
      const next = chars[i + 1];
      if (CJK_END.test(ch) || (/[.!?؟…]/.test(ch) && (next === undefined || /\s/.test(next)))) {
        while (chars[i + 1] && /["'’”)\]]/.test(chars[i + 1]!)) cur += chars[++i];
        if (cur.trim()) out.push(cur.trim());
        cur = "";
      }
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

/** End a line with a full stop in the language's own style, so a voice drops its pitch at the end. */
function stop(s: string, lang: Language): string {
  if (/[.!?。！？؟…]$/.test(s)) return s;
  if (lang === "zh-CN" || lang === "zh-TW" || lang === "ja") return s + "。";
  if (lang === "ar") return s + ".";
  return s + ".";
}

const join = (lang: Language, xs: string[]) => xs.join(lang === "zh-CN" || lang === "zh-TW" || lang === "ja" ? "、" : lang === "ar" ? "، " : ", ");

/**
 * The narration of one scene, from the product's copy (nothing added): the name and tagline, the
 * selling points, a few specs, the call to action. Your `voiceover.script` wins: by scene id
 * ("spotlight-2") or shot ("specs"), with "" or false for silence.
 */
export interface Line {
  /** As written (for the subtitles). */
  show: string;
  /** As spoken (numbers and units in words, symbols removed). */
  say: string;
}

/** Sentences of a passage, each as written and as spoken. */
export function lines(text: string, lang: Language): Line[] {
  const written = text.replace(URLISH, " ").replace(/\s+/g, " ").replace(/\s+([,.;:!?，。；：！？])/g, "$1").trim();
  return sentences(written)
    .map((x) => x.replace(/^[\s,，;:：]+|[\s,，;:：]+$/g, ""))
    .map((x) => ({ show: stop(x, lang), say: stop(spoken(x, lang), lang) }))
    .filter((l) => /[\p{L}\p{N}]/u.test(l.say));
}

export function sceneNarration(p: Product, sc: Scene, all: Scene[]): Line[] {
  const v = p.voiceover;
  const lang = p.language;
  const own = v?.script[sc.id] ?? v?.script[sc.shot];
  if (own !== undefined) return own === false ? [] : lines(own, lang);
  const i = sc.index ?? 0;
  const out: Line[] = [];
  const say = (s: string | undefined) => {
    if (s) out.push(...lines(s, lang));
  };
  switch (sc.shot) {
    case "intro":
      say(p.name);
      say(p.tagline);
      break;
    case "clips":
      // a clip that plays its own sound (someone speaking) is heard, not talked over
      if (!p.clips[i]?.sound) say(p.clips[i]?.caption);
      break;
    case "detail":
      for (const d of p.details) say(d.caption);
      break;
    case "features":
      // With one scene per selling point, each is said there instead.
      if (!all.some((s) => s.shot === "spotlight")) for (const f of p.features) say(f);
      break;
    case "spotlight":
      say(p.features[i]);
      break;
    case "specs":
      // One sentence per spec, so a short scene can drop the last ones.
      for (const x of p.specs.slice(0, 3)) say(`${x.label} ${x.value}`);
      break;
    case "variants":
      if (p.variants.length) say(`${p.labels.variants}: ${join(lang, p.variants.map((x) => x.name))}`);
      break;
    case "steps":
      for (const s of p.steps) say(s.text);
      break;
    case "box":
      if (p.box) say(`${p.labels.box}: ${join(lang, p.box.items)}`);
      break;
    case "certs":
      if (p.certs.length) say(join(lang, p.certs.map((c) => c.name)));
      break;
    case "beforeafter":
      say(p.beforeAfter?.caption);
      break;
    case "outro":
      say(p.promo ? [p.promo.text, p.promo.detail].filter(Boolean).join(" ") : undefined);
      say(p.cta?.headline ?? p.brand.name);
      say(p.cta?.detail);
      break;
    default:
      // gallery, dimensions, compare, reviews, custom scenes and bumpers are left to the picture
      // (or to your script).
      break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Voices

export interface ResolvedVoice {
  engine: Exclude<VoiceEngine, "auto">;
  /** Engine-specific voice: a system voice name, "model:speaker" for local voices, an API voice. */
  voice?: string;
  /** For the cache key and messages. */
  label: string;
}

const ESPEAK: Record<Language, string> = { en: "en-us", "zh-CN": "cmn", "zh-TW": "cmn", ja: "ja", ko: "ko", es: "es", fr: "fr-fr", de: "de", pt: "pt-br", ru: "ru", ar: "ar" };
const CULTURE: Record<Language, string[]> = {
  en: ["en_US", "en-US", "en_GB", "en-GB", "en"],
  "zh-CN": ["zh_CN", "zh-CN"],
  "zh-TW": ["zh_TW", "zh-TW", "zh_HK", "zh-HK"],
  ja: ["ja_JP", "ja-JP"],
  ko: ["ko_KR", "ko-KR"],
  es: ["es_ES", "es-ES", "es_MX", "es-MX", "es"],
  fr: ["fr_FR", "fr-FR", "fr_CA", "fr-CA"],
  de: ["de_DE", "de-DE"],
  pt: ["pt_BR", "pt-BR", "pt_PT", "pt-PT"],
  ru: ["ru_RU", "ru-RU"],
  ar: ["ar_001", "ar_SA", "ar-SA", "ar-EG", "ar"],
};

function which(cmd: string): boolean {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" });
  return r.status === 0;
}

let espeakCmd: string | null | undefined;
function espeak(): string | undefined {
  if (espeakCmd === undefined) espeakCmd = which("espeak-ng") ? "espeak-ng" : which("espeak") ? "espeak" : null;
  return espeakCmd ?? undefined;
}

export interface SystemVoice {
  name: string;
  locale: string;
}

let macVoices: SystemVoice[] | undefined;
/** Voices macOS `say` has, from `say -v '?'`. */
function sayVoices(): SystemVoice[] {
  if (macVoices) return macVoices;
  const r = spawnSync("say", ["-v", "?"], { encoding: "utf8" });
  macVoices = [];
  for (const line of (r.stdout ?? "").split("\n")) {
    const m = /^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,3})\s+#/.exec(line);
    if (m) macVoices.push({ name: m[1]!.trim(), locale: m[2]! });
  }
  return macVoices;
}

/** Voices this computer's own speech engine has. */
export function systemVoices(): SystemVoice[] {
  if (process.platform === "darwin") return sayVoices();
  if (process.platform === "win32") {
    const r = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name }"],
      { encoding: "utf8" },
    );
    return (r.stdout ?? "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.includes("|"))
      .map((l) => {
        const [name, locale] = l.split("|");
        return { name: name!, locale: locale! };
      });
  }
  const e = espeak();
  if (!e) return [];
  return Object.entries(ESPEAK).map(([lang, v]) => ({ name: v, locale: lang }));
}

/** Preferred macOS voices per language, when installed (better than the first one listed). */
const MAC_PREFERRED: Partial<Record<Language, string[]>> = {
  en: ["Samantha", "Alex", "Daniel"],
  "zh-CN": ["Tingting", "Ting-Ting"],
  "zh-TW": ["Meijia", "Mei-Jia"],
  ja: ["Kyoko", "Otoya"],
  ko: ["Yuna"],
  ar: ["Majed", "Maged"],
};

function systemVoiceFor(lang: Language): string | undefined {
  if (process.platform === "darwin") {
    const vs = sayVoices();
    for (const name of MAC_PREFERRED[lang] ?? []) if (vs.some((v) => v.name === name)) return name;
    for (const loc of CULTURE[lang]) {
      const v = vs.find((x) => x.locale === loc && !/\(/.test(x.name));
      if (v) return v.name;
    }
    for (const loc of CULTURE[lang]) {
      const v = vs.find((x) => x.locale === loc);
      if (v) return v.name;
    }
    return undefined;
  }
  if (process.platform === "win32") return undefined; // chosen by culture in the PowerShell script
  return ESPEAK[lang];
}

function systemAvailable(): boolean {
  if (process.platform === "darwin") return which("say");
  if (process.platform === "win32") return true;
  return Boolean(espeak());
}

/** The local voice model and speaker for a language: the one named in `voice`, or the first installed that speaks it. */
function localVoiceFor(lang: Language, voice?: string): { model: string; speaker: number } | undefined {
  if (voice) {
    const [id, spk] = voice.split(":");
    const m = VOICE_MODELS[id!];
    if (!m) return undefined;
    const speaker = spk !== undefined && spk !== "" ? Number(spk) : (m.speakers[lang] ?? Object.values(m.speakers)[0] ?? 0);
    return { model: id!, speaker };
  }
  const order = ["kokoro", ...Object.keys(VOICE_MODELS).filter((k) => k !== "kokoro")];
  for (const id of order) {
    const m = VOICE_MODELS[id]!;
    if (m.speakers[lang] !== undefined && voiceModelDir(id)) return { model: id, speaker: m.speakers[lang]! };
  }
  return undefined;
}

const isLocalVoice = (v?: string) => Boolean(v && VOICE_MODELS[v.split(":")[0]!]);

/** Which engine and voice will speak `lang`, or an error saying how to get one. */
export function resolveVoice(v: Voiceover, lang: Language): ResolvedVoice {
  let engine = v.engine;
  if (engine === "auto") {
    if (isLocalVoice(v.voice)) engine = "local";
    else if (v.voice) engine = "system";
    else if (runtimePath("voice") && localVoiceFor(lang)) engine = "local";
    else if (systemAvailable()) engine = "system";
    else
      throw new VoiceError(
        `voiceover: no voice for ${lang} on this computer. Install a local voice with "opm setup voice ${Object.entries(VOICE_MODELS).find(([, m]) => m.speakers[lang] !== undefined)?.[0] ?? "kokoro"}"${process.platform === "linux" ? ", or espeak-ng (apt install espeak-ng)" : ""}, or set voiceover.engine to "command" or "http"`,
      );
  }
  switch (engine) {
    case "local": {
      if (!runtimePath("voice")) throw new VoiceError(`voiceover: local voices need the voice add-on. Run "opm setup voice${v.voice ? " " + v.voice.split(":")[0] : ""}"`);
      const lv = localVoiceFor(lang, v.voice);
      if (!lv) {
        const fit = Object.entries(VOICE_MODELS).filter(([, m]) => m.speakers[lang] !== undefined).map(([k]) => k);
        throw new VoiceError(`voiceover: no installed local voice speaks ${lang}${fit.length ? `. Run "opm setup voice ${fit[0]}"` : `; local voices cover ${[...new Set(Object.values(VOICE_MODELS).flatMap((m) => Object.keys(m.speakers)))].join(", ")}. Use the system voice (engine "system") for ${lang}`}`);
      }
      if (!voiceModelDir(lv.model)) throw new VoiceError(`voiceover: voice model "${lv.model}" is not installed. Run "opm setup voice ${lv.model}"`);
      return { engine, voice: `${lv.model}:${lv.speaker}`, label: `${lv.model} speaker ${lv.speaker}` };
    }
    case "system": {
      if (!systemAvailable()) throw new VoiceError(`voiceover: this computer has no speech engine${process.platform === "linux" ? ' (install espeak-ng, or a local voice with "opm setup voice")' : ""}`);
      const name = v.voice ?? systemVoiceFor(lang);
      if (process.platform === "darwin" && !name) throw new VoiceError(`voiceover: macOS has no ${lang} voice installed. Add one in System Settings > Accessibility > Spoken Content > System Voice > Manage Voices, or set voiceover.voice`);
      return { engine, ...(name ? { voice: name } : {}), label: `system${name ? ` ${name}` : ""}` };
    }
    case "command":
      if (!v.command) throw new VoiceError('voiceover: engine "command" needs voiceover.command, e.g. "piper --model voice.onnx --output_file {out}"');
      return { engine, ...(v.voice ? { voice: v.voice } : {}), label: `command ${v.command.split(/\s+/)[0]}` };
    case "http":
      return { engine, voice: v.voice ?? "alloy", label: `${v.url ?? DEFAULT_URL} ${v.voice ?? "alloy"}` };
  }
}

const DEFAULT_URL = "https://api.openai.com/v1/audio/speech";
const DEFAULT_HTTP_MODEL = "gpt-4o-mini-tts";

// ---------------------------------------------------------------------------------------------
// Synthesis (cached)

export interface VoiceClip {
  text: string;
  /** Cached WAV: 48 kHz mono 16-bit, silence trimmed. */
  file: string;
  duration: number;
}

function key(rv: ResolvedVoice, v: Voiceover, lang: Language, text: string): string {
  const extra = rv.engine === "command" ? v.command : rv.engine === "http" ? `${v.url ?? DEFAULT_URL}|${v.model ?? DEFAULT_HTTP_MODEL}|${v.instructions ?? ""}` : "";
  return createHash("sha1").update(["v1", rv.engine, rv.voice ?? "", lang, v.speed, extra, text].join("\u0000")).digest("hex").slice(0, 20);
}

/** Samples of a 16-bit PCM WAV file (the "data" chunk). */
export function readWav(file: string): { rate: number; channels: number; samples: Int16Array } {
  const b = readFileSync(file);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") throw new VoiceError(`${file} is not a WAV file`);
  let off = 12;
  let rate = RATE;
  let channels = 1;
  while (off + 8 <= b.length) {
    const id = b.toString("ascii", off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === "fmt ") {
      channels = b.readUInt16LE(off + 10);
      rate = b.readUInt32LE(off + 12);
    } else if (id === "data") {
      const end = Math.min(b.length, off + 8 + size);
      const data = b.subarray(off + 8, end);
      const copy = new Int16Array(Math.floor(data.length / 2));
      for (let i = 0; i < copy.length; i++) copy[i] = data.readInt16LE(i * 2);
      return { rate, channels, samples: copy };
    }
    off += 8 + size + (size % 2);
  }
  throw new VoiceError(`${file} has no audio data`);
}

export function writeWav(file: string, samples: Int16Array, rate = RATE): void {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0, "ascii");
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8, "ascii");
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36, "ascii");
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(samples[i]!, 44 + i * 2);
  writeFileSync(file, b);
}

/** Convert whatever the engine wrote to 48 kHz mono 16-bit WAV with the silence at both ends cut off. */
function normalize(raw: string, out: string, tempo = 1): void {
  const trim = "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.02";
  const af = [trim, "areverse", trim, "areverse", ...(tempo !== 1 ? [`atempo=${tempo.toFixed(4)}`] : [])].join(",");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-af", af, "-ar", String(RATE), "-ac", "1", "-c:a", "pcm_s16le", out], { encoding: "utf8" });
  if (r.status !== 0) throw new VoiceError(`voiceover: ffmpeg could not read the voice audio (${raw}): ${(r.stderr || r.error?.message || "").slice(-400)}`);
}

/** Split a command line into words, keeping quoted parts together. */
export function splitCommand(cmd: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q: string | undefined;
  let has = false;
  for (const ch of cmd) {
    if (q) {
      if (ch === q) q = undefined;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (cur || has) out.push(cur);
      cur = "";
      has = false;
    } else cur += ch;
  }
  if (cur || has) out.push(cur);
  return out;
}

interface Job {
  text: string;
  raw: string;
  textFile: string;
}

const WIN_SCRIPT = `param([string]$Job)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$j = Get-Content -Raw -Encoding UTF8 $Job | ConvertFrom-Json
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voices = @($s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo })
if ($j.voice) { $s.SelectVoice($j.voice) } else {
  $v = $null
  foreach ($c in $j.cultures) { if (-not $v) { $v = $voices | Where-Object { $_.Culture.Name -eq $c } | Select-Object -First 1 } }
  if (-not $v) { foreach ($c in $j.cultures) { if (-not $v) { $v = $voices | Where-Object { $_.Culture.Name -like ($c.Substring(0,2) + '*') } | Select-Object -First 1 } } }
  if (-not $v) { [Console]::Error.WriteLine('NOVOICE ' + (($voices | ForEach-Object { $_.Name + ' (' + $_.Culture.Name + ')' }) -join ', ')); exit 3 }
  $s.SelectVoice($v.Name)
}
$s.Rate = [int]$j.rate
foreach ($it in $j.items) {
  $s.SetOutputToWaveFile($it.raw)
  $s.Speak([IO.File]::ReadAllText($it.textFile, [Text.Encoding]::UTF8))
}
$s.SetOutputToNull()
`;

const HTTP_SCRIPT = `
let s = ""; for await (const c of process.stdin) s += c;
const job = JSON.parse(s);
const fs = await import("node:fs");
for (const it of job.items) {
  const res = await fetch(job.url, { method: "POST", headers: { "content-type": "application/json", ...(job.key ? { authorization: "Bearer " + job.key } : {}) }, body: JSON.stringify({ model: job.model, voice: job.voice, input: it.text, response_format: "wav", speed: job.speed, ...(job.instructions ? { instructions: job.instructions } : {}) }) });
  if (!res.ok) { console.error("HTTP " + res.status + " " + (await res.text()).slice(0, 300)); process.exit(2); }
  fs.writeFileSync(it.raw, Buffer.from(await res.arrayBuffer()));
}
`;

function workerPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const js = path.join(here, "voice-worker.js");
  return existsSync(js) ? js : path.join(here, "voice-worker.ts");
}

function run(cmd: string, args: string[], opts: { input?: string; env?: NodeJS.ProcessEnv } = {}) {
  return spawnSync(cmd, args, { encoding: "utf8", input: opts.input, env: opts.env ?? process.env, maxBuffer: 32 * 1024 * 1024, timeout: 30 * 60 * 1000 });
}

function synthRaw(rv: ResolvedVoice, v: Voiceover, lang: Language, jobs: Job[], tmp: string): void {
  if (!jobs.length) return;
  for (const j of jobs) writeFileSync(j.textFile, j.text);
  switch (rv.engine) {
    case "system": {
      if (process.platform === "darwin") {
        const rate = String(Math.round(185 * v.speed));
        for (const j of jobs) {
          const r = run("say", [...(rv.voice ? ["-v", rv.voice] : []), "-r", rate, "-o", j.raw, "-f", j.textFile]);
          if (r.status !== 0) throw new VoiceError(`voiceover: say failed${rv.voice ? ` with voice "${rv.voice}"` : ""}: ${(r.stderr || r.error?.message || "").trim()}`);
        }
      } else if (process.platform === "win32") {
        const script = path.join(tmp, "speak.ps1");
        writeFileSync(script, "﻿" + WIN_SCRIPT);
        const jobFile = path.join(tmp, "job.json");
        const rate = Math.max(-10, Math.min(10, Math.round((v.speed - 1) * 10)));
        writeFileSync(jobFile, JSON.stringify({ voice: rv.voice ?? "", cultures: CULTURE[lang].map((c) => c.replace("_", "-")), rate, items: jobs.map((j) => ({ raw: j.raw, textFile: j.textFile })) }));
        const r = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Job", jobFile]);
        if (r.status === 3) throw new VoiceError(`voiceover: Windows has no ${lang} voice (installed: ${(r.stderr ?? "").replace(/^NOVOICE\s*/, "").trim() || "none"}). Add the language's speech pack in Settings > Time & language > Language & region, or use a local voice ("opm setup voice")`);
        if (r.status !== 0) throw new VoiceError(`voiceover: Windows speech failed: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
      } else {
        const e = espeak()!;
        const wpm = String(Math.round(165 * v.speed));
        for (const j of jobs) {
          const r = run(e, ["-v", rv.voice ?? ESPEAK[lang], "-s", wpm, "-w", j.raw, "-f", j.textFile]);
          if (r.status !== 0) throw new VoiceError(`voiceover: ${e} failed: ${(r.stderr || r.error?.message || "").trim()}`);
        }
      }
      return;
    }
    case "local": {
      const [model, spk] = rv.voice!.split(":");
      const m = VOICE_MODELS[model!]!;
      const job = {
        runtime: runtimePath("voice")!,
        model: { kind: m.kind, dir: voiceModelDir(model!)!, ...(m.onnx ? { onnx: m.onnx } : {}) },
        threads: Math.max(1, Math.min(4, os.availableParallelism())),
        items: jobs.map((j) => ({ text: j.text, sid: Number(spk ?? 0), speed: v.speed, out: j.raw })),
      };
      const r = run(process.execPath, [workerPath()], { input: JSON.stringify(job) });
      const last = (r.stdout ?? "").trim().split("\n").pop() ?? "";
      let res: { ok?: boolean; error?: string } = {};
      try {
        res = JSON.parse(last);
      } catch {
        // reported below
      }
      if (r.status !== 0 || !res.ok) throw new VoiceError(`voiceover: the local voice ${model} failed: ${res.error ?? (r.stderr || r.error?.message || "").trim().slice(-600)}`);
      return;
    }
    case "command": {
      const words = splitCommand(v.command!);
      if (!words.some((w) => w.includes("{out}"))) throw new VoiceError("voiceover.command must contain {out}: where the program writes its WAV file");
      for (const j of jobs) {
        const fill = (w: string) => w.replaceAll("{out}", j.raw).replaceAll("{textFile}", j.textFile).replaceAll("{text}", j.text).replaceAll("{lang}", lang).replaceAll("{voice}", rv.voice ?? "").replaceAll("{speed}", String(v.speed));
        const [cmd, ...args] = words.map(fill);
        const r = spawnSync(cmd!, args, { input: j.text, encoding: "utf8", shell: process.platform === "win32" && !/\.(exe|com)$/i.test(cmd!), timeout: 10 * 60 * 1000 });
        if (r.status !== 0 || !existsSync(j.raw)) throw new VoiceError(`voiceover.command failed${r.status !== null ? ` (exit ${r.status})` : ""}: ${(r.stderr || r.error?.message || `no file at {out}`).trim().slice(-600)}`);
      }
      return;
    }
    case "http": {
      const url = v.url ?? DEFAULT_URL;
      const apiKey = process.env.OPM_TTS_API_KEY ?? (url.startsWith("https://api.openai.com/") ? process.env.OPENAI_API_KEY : undefined);
      if (url === DEFAULT_URL && !apiKey) throw new VoiceError("voiceover: the OpenAI speech API needs a key in OPENAI_API_KEY (or OPM_TTS_API_KEY). Or point voiceover.url at a local OpenAI-compatible speech server");
      const job = { url, key: apiKey, model: v.model ?? DEFAULT_HTTP_MODEL, voice: rv.voice, speed: v.speed, instructions: v.instructions, items: jobs.map((j) => ({ text: j.text, raw: j.raw })) };
      const r = run(process.execPath, ["--input-type=module", "-e", HTTP_SCRIPT], { input: JSON.stringify(job) });
      if (r.status !== 0) throw new VoiceError(`voiceover: ${url} failed: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
      return;
    }
  }
}

/** Speak every line (from the cache when it was spoken before with the same voice and settings). */
export function synthesize(texts: string[], v: Voiceover, lang: Language, rv = resolveVoice(v, lang)): VoiceClip[] {
  const dir = cacheDir("voice");
  mkdirSync(dir, { recursive: true });
  const unique = [...new Set(texts)];
  const files = new Map(unique.map((t) => [t, path.join(dir, `${key(rv, v, lang, t)}.wav`)]));
  const missing = unique.filter((t) => !existsSync(files.get(t)!));
  if (missing.length) {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "opm-voice-"));
    try {
      const ext = rv.engine === "system" && process.platform === "darwin" ? ".aiff" : ".wav";
      const jobs = missing.map((text, i) => ({ text, raw: path.join(tmp, `raw-${i}${ext}`), textFile: path.join(tmp, `line-${i}.txt`) }));
      synthRaw(rv, v, lang, jobs, tmp);
      for (const j of jobs) {
        const out = files.get(j.text)!;
        normalize(j.raw, `${out}.tmp.wav`);
        renameSync(`${out}.tmp.wav`, out);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  return texts.map((text) => {
    const file = files.get(text)!;
    const { samples, rate } = readWav(file);
    return { text, file, duration: samples.length / rate };
  });
}

/** A faster copy of a cached clip, for a scene that cannot get longer. */
function faster(c: VoiceClip, tempo: number): VoiceClip {
  const out = c.file.replace(/\.wav$/, `-x${tempo.toFixed(3)}.wav`);
  if (!existsSync(out)) normalize(c.file, out, tempo);
  const { samples, rate } = readWav(out);
  return { text: c.text, file: out, duration: samples.length / rate };
}

// ---------------------------------------------------------------------------------------------
// Timing

export interface Placed {
  start: number;
  end: number;
  text: string;
  file: string;
  scene: string;
}

export interface VoicePlan {
  placed: Placed[];
  notes: string[];
  voice: ResolvedVoice;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1up = (n: number) => Math.ceil(n * 10 - 1e-6) / 10;

/**
 * Narrate the planned scenes: synthesize, then lengthen scenes that need more time for their
 * narration (and shorten others within their limits to stay near `target`). Scene lengths and
 * limits are changed in place, so a later beat sync keeps the narration inside its scene.
 */
export function narrate(p: Product, scenes: Scene[], target: number | undefined): { clipsByScene: VoiceClip[][]; notes: string[]; voice: ResolvedVoice } {
  const v = p.voiceover!;
  const rv = resolveVoice(v, p.language);
  const narration = scenes.map((sc) => sceneNarration(p, sc, scenes));
  const flat = narration.flat();
  const notes: string[] = [];
  if (!flat.length) return { clipsByScene: scenes.map(() => []), notes: ["voiceover: nothing to say in these scenes (set voiceover.script)"], voice: rv };
  const clips = synthesize(flat.map((l) => l.say), v, p.language, rv).map((c, n) => ({ ...c, text: flat[n]!.show }));
  let k = 0;
  const byScene = narration.map((ls) => ls.map(() => clips[k++]!));
  const tailOf = (i: number) => (i === scenes.length - 1 ? TAIL + 0.4 : TAIL);
  const needOf = (xs: VoiceClip[], i: number) => (xs.length ? LEAD + xs.reduce((a, c) => a + c.duration, 0) + GAP * (xs.length - 1) + tailOf(i) : 0);
  const scripted = (sc: Scene) => v.script[sc.id] !== undefined || v.script[sc.shot] !== undefined;
  // A scene may grow a little past its longest; beyond that its picture would stand still. Sentences
  // the scene has no room for are left out (the first one always stays).
  scenes.forEach((sc, i) => {
    const tm = timingOf(sc);
    if (tm.max - tm.min < 1e-6 || sc.shot === "clips") return;
    const cap = tm.max + GROW;
    const before = byScene[i]!.length;
    while (byScene[i]!.length > 1 && needOf(byScene[i]!, i) > cap) byScene[i]!.pop();
    if (byScene[i]!.length < before) notes.push(`voiceover: ${sc.id}: ${before - byScene[i]!.length} sentence(s) left out to keep the scene moving${scripted(sc) ? `; shorten voiceover.script["${sc.id}"]` : ""}`);
  });
  // A target length: the narration of less important scenes goes before the video runs long.
  if (target !== undefined) {
    const est = () => scenes.reduce((a, sc, i) => a + Math.max(timingOf(sc).min, needOf(byScene[i]!, i)), 0);
    const order = ["specs", "detail", "steps", "box", "certs", "variants", "beforeafter", "dimensions", "gallery", "compare", "reviews", "custom", "features", "spotlight"];
    const dropped: string[] = [];
    for (const shot of order) {
      if (est() <= target * 1.05) break;
      const idx = scenes.map((sc, i) => (sc.shot === shot && byScene[i]!.length && !scripted(sc) ? i : -1)).filter((i) => i >= 0).reverse();
      for (const i of idx) {
        if (est() <= target * 1.05) break;
        byScene[i] = [];
        dropped.push(scenes[i]!.id);
      }
    }
    if (dropped.length) notes.push(`voiceover: no narration in ${dropped.join(", ")} to stay near ${target} s`);
  }
  let longer = 0;
  scenes.forEach((sc, i) => {
    let cs = byScene[i]!;
    if (!cs.length) return;
    const tm = timingOf(sc);
    const tail = tailOf(i);
    const need = (xs: VoiceClip[]) => needOf(xs, i);
    const fixed = tm.max - tm.min < 1e-6 || sc.shot === "clips";
    if (fixed && need(cs) > tm.max + 1e-6) {
      const room = tm.max - LEAD - tail - GAP * (cs.length - 1);
      const speech = cs.reduce((a, c) => a + c.duration, 0);
      const tempo = room > 0 ? speech / room : Infinity;
      if (tempo <= MAX_TEMPO) {
        cs = cs.map((c) => faster(c, tempo));
        notes.push(`voiceover: ${sc.id} is as long as its footage; its narration is ${Math.round((tempo - 1) * 100)}% faster`);
      } else {
        const kept: VoiceClip[] = [];
        for (const c of cs) if (need([...kept, c].map((x) => faster(x, MAX_TEMPO))) <= tm.max) kept.push(c);
        cs = kept.map((c) => faster(c, MAX_TEMPO));
        notes.push(`voiceover: ${sc.id} is too short for its narration; ${byScene[i]!.length - kept.length} sentence(s) left out. Shorten voiceover.script["${sc.id}"]`);
      }
      byScene[i] = cs;
      return;
    }
    const n = r1up(need(cs));
    if (n > sc.duration + 1e-6) {
      sc.duration = n;
      longer++;
    }
    sc.timing = { min: Math.max(tm.min, n), base: Math.max(tm.base, n), max: Math.max(tm.max, n) };
  });
  if (longer) notes.push(`voiceover: ${longer} scene(s) lengthened to fit the narration`);
  const total = () => scenes.reduce((a, s) => a + s.duration, 0);
  if (target !== undefined && total() > target + 0.05) {
    let over = total() - target;
    const slack = scenes.map((s) => Math.max(0, s.duration - timingOf(s).min));
    const all = slack.reduce((a, b) => a + b, 0);
    if (all > 0) {
      const f = Math.min(1, over / all);
      scenes.forEach((s, i) => {
        const cut = Math.floor(slack[i]! * f * 10) / 10;
        s.duration = Math.round((s.duration - cut) * 10) / 10;
        over -= cut;
      });
    }
    if (total() > target + 0.05) notes.push(`voiceover: the narration needs ${Math.round(total() * 10) / 10} s, longer than the ${target} s asked for. Shorten voiceover.script, raise voiceover.speed or leave out shots`);
  }
  return { clipsByScene: byScene, notes, voice: rv };
}

/** Where each sentence plays, from the final scene lengths. */
export function placeClips(scenes: Scene[], clipsByScene: VoiceClip[][]): Placed[] {
  const placed: Placed[] = [];
  let t = 0;
  scenes.forEach((sc, i) => {
    let at = t + LEAD;
    for (const c of clipsByScene[i] ?? []) {
      placed.push({ start: r2(at), end: r2(at + c.duration), text: c.text, file: c.file, scene: sc.id });
      at += c.duration + GAP;
    }
    t += sc.duration;
  });
  return placed;
}

/** Mix the sentences into one track the length of the video, at a steady loudness. */
export function writeVoiceTrack(placed: Placed[], duration: number, projectDir: string): string {
  const total = new Int16Array(Math.ceil(duration * RATE));
  for (const p of placed) {
    const { samples } = readWav(p.file);
    const at = Math.round(p.start * RATE);
    for (let i = 0; i < samples.length && at + i < total.length; i++) total[at + i] = samples[i]!;
  }
  const wav = path.join(projectDir, "assets", "voice.wav");
  writeWav(wav, total);
  const m4a = path.join(projectDir, "assets", "voice.m4a");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", wav, "-af", "loudnorm=I=-16:TP=-2:LRA=11", "-ar", String(RATE), "-ac", "1", "-c:a", "aac", "-b:a", "160k", m4a], { encoding: "utf8" });
  if (r.status === 0) {
    rmSync(wav, { force: true });
    return "assets/voice.m4a";
  }
  return "assets/voice.wav";
}

/** Times when the voice speaks, merged where the pauses are short, for turning the music down. */
export function duckWindows(placed: { start: number; end: number }[], merge = 0.8): [number, number][] {
  const out: [number, number][] = [];
  for (const p of placed) {
    const last = out[out.length - 1];
    if (last && p.start - last[1] <= merge) last[1] = Math.max(last[1], p.end);
    else out.push([p.start, p.end]);
  }
  return out;
}

/** An FFmpeg volume expression: 1, falling to `level` (0.25 s ramps) while the voice speaks. */
export function duckExpression(windows: [number, number][], level: number, ramp = 0.25): string {
  if (!windows.length || level >= 1) return "1";
  const w = windows.map(([a, b]) => {
    const s = (a - 0.12).toFixed(3);
    const e = (b + 0.2).toFixed(3);
    return `clip((t-${s}+${ramp})/${ramp},0,1)*clip((${e}+${ramp}-t)/${ramp},0,1)`;
  });
  return `1-${(1 - level).toFixed(3)}*min(1,${w.join("+")})`;
}

/**
 * Turn the project's music down under the voice: writes assets/music-ducked.m4a from the music as
 * prepared (start offset applied). Undefined when FFmpeg fails (the music is then left as it was).
 */
export function duckMusic(projectDir: string, src: string, start: number, duration: number, placed: { start: number; end: number }[], level: number): string | undefined {
  const expr = duckExpression(duckWindows(placed), level);
  const out = path.join(projectDir, "assets", "music-ducked.m4a");
  const r = spawnSync(
    "ffmpeg",
    ["-v", "error", "-y", "-ss", String(start), "-i", path.join(projectDir, src), "-t", String(duration), "-vn", "-af", `volume=eval=frame:volume='${expr}'`, "-c:a", "aac", "-b:a", "192k", out],
    { encoding: "utf8" },
  );
  if (r.status !== 0) return undefined;
  if (path.join(projectDir, src) !== out) rmSync(path.join(projectDir, src), { force: true });
  return "assets/music-ducked.m4a";
}

/** Subtitles of what is said, when it is said. Long sentences are split at a comma or space. */
export function voiceCues(placed: Placed[], maxWidth = 84): Cue[] {
  const cues: Cue[] = [];
  for (const p of placed) {
    const parts = splitCue(p.text, maxWidth);
    const weights = parts.map((x) => Math.max(1, textWidth(x)));
    const sum = weights.reduce((a, b) => a + b, 0);
    let t = p.start;
    parts.forEach((text, i) => {
      const d = ((p.end - p.start) * weights[i]!) / sum;
      cues.push({ start: r2(t), end: r2(t + d), text });
      t += d;
    });
  }
  return cues;
}

function splitCue(s: string, max: number): string[] {
  if (textWidth(s) <= max) return [s];
  const chars = [...s];
  const mid = chars.length / 2;
  let best = -1;
  chars.forEach((ch, i) => {
    if (i < 4 || i > chars.length - 4) return;
    const good = /[,，、;；:：،]/.test(ch) ? 0 : /\s/.test(ch) ? 0.25 : undefined;
    if (good === undefined) return;
    if (best < 0 || Math.abs(i - mid) / chars.length + good < Math.abs(best - mid) / chars.length + (/[,，、;；:：،]/.test(chars[best]!) ? 0 : 0.25)) best = i;
  });
  if (best < 0) best = Math.floor(mid);
  const a = chars.slice(0, best + 1).join("").trim();
  const b = chars.slice(best + 1).join("").trim();
  return [...splitCue(a, max), ...splitCue(b, max)];
}
