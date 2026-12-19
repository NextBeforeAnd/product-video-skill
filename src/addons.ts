// Optional add-ons: the local AI models for voiceover, speech subtitles and photo cut-outs, and the runtimes that run
// them. Nothing here is installed with the package: `opm setup` puts runtimes in
// <OPM_HOME>/addons/node_modules and models in <OPM_HOME>/models (OPM_HOME defaults to ~/.opm), so
// everything else works the same without them.
import { spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, cpSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Language } from "./schema.ts";

export class AddonError extends Error {}

export function opmHome(): string {
  return process.env.OPM_HOME ? path.resolve(process.env.OPM_HOME) : path.join(homedir(), ".opm");
}

export const addonsDir = () => path.join(opmHome(), "addons");
export const modelsDir = () => path.join(opmHome(), "models");
export const cacheDir = (kind: string) => path.join(opmHome(), "cache", kind);

/** Runtimes, pinned to the versions this release was tested with. */
export const RUNTIMES = {
  /** Local speech synthesis (Kokoro, Piper voices). 1.13 still reads words it has no dictionary entry for (brand names) with espeak-ng. */
  voice: { pkg: "sherpa-onnx-node", version: "1.13.8", license: "Apache-2.0 (includes espeak-ng, GPL-3.0)" },
  /** ONNX Runtime for the background removal models. */
  cutout: { pkg: "onnxruntime-node", version: "1.31.1", license: "MIT" },
} as const;

export type RuntimeId = keyof typeof RUNTIMES;

const SHERPA = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models";
const REMBG = "https://github.com/danielgatis/rembg/releases/download/v0.0.0";

export interface VoiceModel {
  id: string;
  kind: "kokoro" | "vits";
  /** Languages it speaks, and the speaker used for each unless the product names one. */
  speakers: Partial<Record<Language, number>>;
  url: string;
  /** Folder name inside the archive. */
  folder: string;
  /** Model file name inside the folder (VITS). */
  onnx?: string;
  size: string;
  license: string;
  note: string;
}

/** Voice models for `opm setup voice NAME`: sherpa-onnx builds of Kokoro and Piper voices, from GitHub. */
export const VOICE_MODELS: Record<string, VoiceModel> = {
  kokoro: {
    id: "kokoro",
    kind: "kokoro",
    speakers: { en: 0, "zh-CN": 3 },
    url: `${SHERPA}/kokoro-int8-multi-lang-v1_1.tar.bz2`,
    folder: "kokoro-int8-multi-lang-v1_1",
    size: "147 MB",
    license: "Apache-2.0",
    note: "Kokoro 82M v1.1 (int8): natural English and Mandarin, 103 speakers (0-2 English, 3 and up Mandarin)",
  },
  ...Object.fromEntries(
    (
      [
        ["piper-en", "en_US-amy-medium", "en", "English (US), Amy"],
        ["piper-zh", "zh_CN-huayan-medium", "zh-CN", "Mandarin, Huayan"],
        ["piper-de", "de_DE-thorsten-medium", "de", "German, Thorsten"],
        ["piper-es", "es_ES-davefx-medium", "es", "Spanish (Spain), Davefx"],
        ["piper-fr", "fr_FR-siwis-medium", "fr", "French, Siwis"],
        ["piper-pt", "pt_BR-faber-medium", "pt", "Portuguese (Brazil), Faber"],
        ["piper-ru", "ru_RU-irina-medium", "ru", "Russian, Irina"],
        ["piper-ar", "ar_JO-kareem-medium", "ar", "Arabic, Kareem"],
      ] as const
    ).map(([id, name, lang, note]) => [
      id,
      {
        id,
        kind: "vits",
        speakers: { [lang]: 0 },
        url: `${SHERPA}/vits-piper-${name}.tar.bz2`,
        folder: `vits-piper-${name}`,
        onnx: `${name}.onnx`,
        size: "67 MB",
        license: "see MODEL_CARD in the model folder",
        note: `Piper voice: ${note}`,
      } satisfies VoiceModel,
    ]),
  ),
};

export interface CutoutModel {
  id: string;
  file: string;
  url: string;
  /** Input size, normalization and how the output becomes a 0-1 mask. */
  size: number;
  mean: [number, number, number];
  std: [number, number, number];
  output: "minmax" | "sigmoid";
  bytes: string;
  license: string;
  note: string;
}

/** Background removal models for `opm setup cutout [--model NAME]` (ONNX exports published with rembg). */
export const CUTOUT_MODELS: Record<string, CutoutModel> = {
  isnet: {
    id: "isnet",
    file: "isnet-general-use.onnx",
    url: `${REMBG}/isnet-general-use.onnx`,
    size: 1024,
    mean: [0.5, 0.5, 0.5],
    std: [1, 1, 1],
    output: "minmax",
    bytes: "179 MB",
    license: "Apache-2.0 (DIS / IS-Net)",
    note: "IS-Net general use: clean edges on products (default)",
  },
  birefnet: {
    id: "birefnet",
    file: "BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx",
    url: `${REMBG}/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx`,
    size: 1024,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    output: "sigmoid",
    bytes: "224 MB",
    license: "MIT (BiRefNet)",
    note: "BiRefNet lite: best on busy scenes and fine detail, slower",
  },
  u2netp: {
    id: "u2netp",
    file: "u2netp.onnx",
    url: `${REMBG}/u2netp.onnx`,
    size: 320,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    output: "minmax",
    bytes: "4.6 MB",
    license: "Apache-2.0 (U-2-Net)",
    note: "U-2-Net small: fast and tiny, rougher edges",
  },
};

export const DEFAULT_CUTOUT_MODEL = "isnet";

/** Face detector for `opm setup face`: vertical crops of someone speaking follow the face. Runs on the cut-out runtime. */
export const FACE_MODEL = {
  id: "ultraface",
  file: "ultraface-rfb-320.onnx",
  url: "https://raw.githubusercontent.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB/master/models/onnx/version-RFB-320.onnx",
  bytes: "1.3 MB",
  license: "MIT (Ultra-Light-Fast-Generic-Face-Detector-1MB)",
  note: "UltraFace RFB-320: finds faces so vertical crops follow whoever speaks",
};

const ASR = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models";

export interface SpeechModel {
  id: string;
  kind: "sensevoice" | "whisper";
  url: string;
  /** Folder name inside the archive. */
  folder: string;
  /** Languages it is good at; undefined means the 99 Whisper languages. */
  languages?: Language[];
  size: string;
  license: string;
  note: string;
}

/** Speech recognition models for `opm setup speech NAME` (sherpa-onnx builds, from GitHub), run with the voice runtime. */
export const SPEECH_MODELS: Record<string, SpeechModel> = {
  sensevoice: {
    id: "sensevoice",
    kind: "sensevoice",
    url: `${ASR}/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2`,
    folder: "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09",
    languages: ["zh-CN", "en", "ja", "ko"],
    size: "166 MB",
    license: "FunASR model license (SenseVoice), see README in the model folder",
    note: "SenseVoice small (int8): Mandarin, English, Japanese, Korean, Cantonese; fast, with punctuation",
  },
  ...Object.fromEntries(
    (
      [
        ["whisper-tiny", "116 MB", "Whisper tiny: 99 languages, fastest, rough"],
        ["whisper-base", "208 MB", "Whisper base: 99 languages"],
        ["whisper-small", "639 MB", "Whisper small: 99 languages, most accurate here, slowest"],
      ] as const
    ).map(([id, size, note]) => [
      id,
      { id, kind: "whisper", url: `${ASR}/sherpa-onnx-${id}.tar.bz2`, folder: `sherpa-onnx-${id}`, size, license: "MIT (OpenAI Whisper)", note } satisfies SpeechModel,
    ]),
  ),
};

/** Voice activity detection: finds where people speak before the recognizer reads it. */
export const VAD_MODEL = { file: "silero_vad.onnx", url: `${ASR}/silero_vad.onnx`, size: "0.6 MB", license: "MIT (Silero VAD)" };

/** The speech model used for a language when the product does not name one: the first installed that knows it. */
export function speechModelFor(lang: Language, want?: string): string | undefined {
  if (want) return speechModelDir(want) ? want : undefined;
  const order = ["sensevoice", "whisper-small", "whisper-base", "whisper-tiny"];
  return order.find((id) => speechModelDir(id) && (!SPEECH_MODELS[id]!.languages || SPEECH_MODELS[id]!.languages!.includes(lang)));
}

/** Folder of an installed runtime package, or undefined. Looks in the add-ons folder, then next to this package. */
export function runtimePath(id: RuntimeId): string | undefined {
  const pkg = RUNTIMES[id].pkg;
  for (const base of [path.join(addonsDir(), "package.json"), import.meta.url]) {
    try {
      const req = createRequire(base);
      return path.dirname(req.resolve(`${pkg}/package.json`));
    } catch {
      // not installed there
    }
  }
  return undefined;
}

/** Folder of an installed voice model, or undefined. */
export function voiceModelDir(id: string): string | undefined {
  const m = VOICE_MODELS[id];
  if (!m) return undefined;
  const dir = path.join(modelsDir(), "voice", m.folder);
  return existsSync(dir) ? dir : undefined;
}

export function speechModelDir(id: string): string | undefined {
  const m = SPEECH_MODELS[id];
  if (!m) return undefined;
  const dir = path.join(modelsDir(), "speech", m.folder);
  return existsSync(dir) ? dir : undefined;
}

export function vadFile(): string | undefined {
  const f = path.join(modelsDir(), "speech", VAD_MODEL.file);
  return existsSync(f) ? f : undefined;
}

export function installedSpeechModels(): string[] {
  return Object.keys(SPEECH_MODELS).filter((id) => speechModelDir(id));
}

export function cutoutModelFile(id: string): string | undefined {
  const m = CUTOUT_MODELS[id];
  if (!m) return undefined;
  const f = path.join(modelsDir(), "cutout", m.file);
  return existsSync(f) ? f : undefined;
}

/**
 * Who speaks when (opm setup speakers): pyannote's segmentation model finds the turns, and a
 * 3D-Speaker CAM++ model (Mandarin and English) tells the voices apart. Run by the speech runtime.
 */
const SPK = "https://github.com/k2-fsa/sherpa-onnx/releases/download";
export const SPEAKER_MODELS = {
  segmentation: { id: "pyannote-segmentation-3.0", kind: "speaker turn", url: `${SPK}/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2`, folder: "sherpa-onnx-pyannote-segmentation-3-0", size: "7 MB", license: "MIT (pyannote.audio)" },
  embedding: { id: "campplus-zh-en", file: "3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx", url: `${SPK}/speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx`, size: "28 MB", license: "Apache-2.0 (3D-Speaker)" },
  note: "tells the people in a clip apart, so name bars and vertical crops follow whoever is speaking",
};

/** The two speaker models, when both are installed. */
export function speakerModels(): { segmentation: string; embedding: string } | undefined {
  const seg = path.join(modelsDir(), "speakers", SPEAKER_MODELS.segmentation.folder, "model.int8.onnx");
  const emb = path.join(modelsDir(), "speakers", SPEAKER_MODELS.embedding.file);
  return existsSync(seg) && existsSync(emb) ? { segmentation: seg, embedding: emb } : undefined;
}

export async function installSpeakerModels(log: (s: string) => void): Promise<void> {
  const root = path.join(modelsDir(), "speakers");
  mkdirSync(root, { recursive: true });
  const seg = SPEAKER_MODELS.segmentation;
  if (existsSync(path.join(root, seg.folder, "model.int8.onnx"))) log(`✓ ${seg.id} already installed`);
  else await installArchive(seg, root, log);
  const emb = SPEAKER_MODELS.embedding;
  const dest = path.join(root, emb.file);
  if (existsSync(dest)) log(`✓ ${emb.id} already installed`);
  else {
    log(`downloading ${emb.id} (${emb.size}) from ${emb.url}`);
    await download(emb.url, dest, log);
    log(`✓ speaker model ${emb.id} installed in ${dest}`);
  }
}

/** The face model's file, when it and the runtime that runs it are both installed. */
export function faceModelFile(): string | undefined {
  const f = path.join(modelsDir(), "face", FACE_MODEL.file);
  return existsSync(f) ? f : undefined;
}

export function installedVoiceModels(): string[] {
  return Object.keys(VOICE_MODELS).filter((id) => voiceModelDir(id));
}

export function installedCutoutModels(): string[] {
  return Object.keys(CUTOUT_MODELS).filter((id) => cutoutModelFile(id));
}

/** Install a runtime into <OPM_HOME>/addons with npm. */
export function installRuntime(id: RuntimeId, log: (s: string) => void): string {
  const have = runtimePath(id);
  if (have) {
    log(`✓ ${RUNTIMES[id].pkg} already installed (${have})`);
    return have;
  }
  const dir = addonsDir();
  mkdirSync(dir, { recursive: true });
  if (!existsSync(path.join(dir, "package.json"))) writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "opm-addons", private: true }, null, 2) + "\n");
  const spec = `${RUNTIMES[id].pkg}@${RUNTIMES[id].version}`;
  log(`installing ${spec} into ${dir} ...`);
  const win = process.platform === "win32";
  const r = spawnSync(win ? "npm.cmd" : "npm", ["install", "--prefix", dir, "--no-audit", "--no-fund", "--omit=dev", "--save-exact", spec], {
    stdio: "inherit",
    shell: win,
  });
  if (r.status !== 0) throw new AddonError(`npm install ${spec} failed${r.error ? `: ${r.error.message}` : ""}. Is npm on the PATH?`);
  const got = runtimePath(id);
  if (!got) throw new AddonError(`${spec} was installed but cannot be loaded from ${dir}`);
  log(`✓ ${spec} installed`);
  return got;
}

/** Download a file, following redirects, to `dest` (written to a temporary name first). */
export async function download(url: string, dest: string, log: (s: string) => void): Promise<void> {
  mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) throw new AddonError(`download failed: ${url} (HTTP ${res.status})`);
  const total = Number(res.headers.get("content-length") ?? 0);
  let got = 0;
  let shown = -1;
  const body = Readable.fromWeb(res.body as never);
  body.on("data", (chunk: Buffer) => {
    got += chunk.length;
    const pct = total ? Math.floor((got / total) * 10) : -1;
    if (pct !== shown && pct >= 0) {
      shown = pct;
      log(`  ${(got / 1048576).toFixed(0)} / ${(total / 1048576).toFixed(0)} MB`);
    }
  });
  const part = `${dest}.part`;
  await pipeline(body, createWriteStream(part));
  renameSync(part, dest);
}

/** Unpack a .tar.bz2 with the system's tar (macOS, Linux, Windows 10 and later all have one). */
function untar(file: string, dir: string): void {
  mkdirSync(dir, { recursive: true });
  const r = spawnSync("tar", ["-xjf", file, "-C", dir], { encoding: "utf8" });
  if (r.status !== 0) throw new AddonError(`could not unpack ${file} with tar: ${r.stderr || r.error?.message}`);
}

/**
 * Install a voice model. `from` is an archive or an unpacked folder you downloaded yourself
 * (for machines without internet access); otherwise it is downloaded from GitHub.
 */
export async function installVoiceModel(id: string, log: (s: string) => void, from?: string): Promise<string> {
  const m = VOICE_MODELS[id];
  if (!m) throw new AddonError(`unknown voice model "${id}". Available: ${Object.keys(VOICE_MODELS).join(", ")}`);
  const have = voiceModelDir(id);
  if (have) {
    log(`✓ voice model ${id} already installed (${have})`);
    return have;
  }
  return installArchive({ ...m, kind: "voice" }, path.join(modelsDir(), "voice"), log, from);
}

/** Install a speech recognition model, and the voice activity model it needs (`from` as for voices). */
export async function installSpeechModel(id: string, log: (s: string) => void, from?: string): Promise<string> {
  const m = SPEECH_MODELS[id];
  if (!m) throw new AddonError(`unknown speech model "${id}". Available: ${Object.keys(SPEECH_MODELS).join(", ")}`);
  const root = path.join(modelsDir(), "speech");
  if (!vadFile()) {
    log(`downloading voice activity model (${VAD_MODEL.size}) from ${VAD_MODEL.url}`);
    await download(VAD_MODEL.url, path.join(root, VAD_MODEL.file), log);
  }
  const have = speechModelDir(id);
  if (have) {
    log(`✓ speech model ${id} already installed (${have})`);
    return have;
  }
  return installArchive({ ...m, kind: "speech" }, root, log, from);
}

async function installArchive(m: { id: string; kind: string; url: string; folder: string; size: string }, root: string, log: (s: string) => void, from?: string): Promise<string> {
  const dest = path.join(root, m.folder);
  if (from && statSync(from).isDirectory()) {
    cpSync(from, dest, { recursive: true });
  } else {
    const archive = from ?? path.join(root, `${m.folder}.tar.bz2`);
    if (!from) {
      log(`downloading ${m.id} (${m.size}) from ${m.url}`);
      await download(m.url, archive, log);
    }
    const tmp = path.join(root, `.unpack-${process.pid}`);
    rmSync(tmp, { recursive: true, force: true });
    untar(archive, tmp);
    const inner = existsSync(path.join(tmp, m.folder)) ? path.join(tmp, m.folder) : path.join(tmp, readdirSync(tmp)[0] ?? "");
    renameSync(inner, dest);
    rmSync(tmp, { recursive: true, force: true });
    if (!from) rmSync(archive, { force: true });
  }
  log(`✓ ${m.kind} model ${m.id} installed in ${dest}`);
  return dest;
}

export async function installCutoutModel(id: string, log: (s: string) => void, from?: string): Promise<string> {
  const m = CUTOUT_MODELS[id];
  if (!m) throw new AddonError(`unknown cut-out model "${id}". Available: ${Object.keys(CUTOUT_MODELS).join(", ")}`);
  const have = cutoutModelFile(id);
  if (have) {
    log(`✓ cut-out model ${id} already installed (${have})`);
    return have;
  }
  const dest = path.join(modelsDir(), "cutout", m.file);
  mkdirSync(path.dirname(dest), { recursive: true });
  if (from) cpSync(from, dest);
  else {
    log(`downloading ${m.id} (${m.bytes}) from ${m.url}`);
    await download(m.url, dest, log);
  }
  log(`✓ cut-out model ${id} installed in ${dest}`);
  return dest;
}

export async function installFaceModel(log: (s: string) => void, from?: string): Promise<string> {
  const have = faceModelFile();
  if (have) {
    log(`✓ face model already installed (${have})`);
    return have;
  }
  const dest = path.join(modelsDir(), "face", FACE_MODEL.file);
  mkdirSync(path.dirname(dest), { recursive: true });
  if (from) cpSync(from, dest);
  else {
    log(`downloading ${FACE_MODEL.id} (${FACE_MODEL.bytes}) from ${FACE_MODEL.url}`);
    await download(FACE_MODEL.url, dest, log);
  }
  log(`✓ face model installed in ${dest}`);
  return dest;
}

/** What is installed, for `opm setup --list` and `opm doctor`. */
export function addonStatus(): string[] {
  const lines: string[] = [];
  for (const id of Object.keys(RUNTIMES) as RuntimeId[]) {
    const p = runtimePath(id);
    lines.push(`${p ? "✓" : "–"} ${id} runtime: ${RUNTIMES[id].pkg}@${RUNTIMES[id].version}${p ? ` (${p})` : " not installed"}`);
  }
  for (const [id, m] of Object.entries(VOICE_MODELS)) {
    lines.push(`${voiceModelDir(id) ? "✓" : "–"} voice ${id.padEnd(9)} ${Object.keys(m.speakers).join(", ").padEnd(12)} ${m.size.padStart(7)}  ${m.note}`);
  }
  for (const [id, m] of Object.entries(SPEECH_MODELS)) {
    lines.push(`${speechModelDir(id) ? "✓" : "–"} speech ${id.padEnd(13)} ${m.size.padStart(7)}  ${m.note}`);
  }
  for (const [id, m] of Object.entries(CUTOUT_MODELS)) {
    lines.push(`${cutoutModelFile(id) ? "✓" : "–"} cutout ${id.padEnd(8)} ${m.bytes.padStart(7)}  ${m.note}`);
  }
  lines.push(`${faceModelFile() ? "✓" : "–"} face   ${FACE_MODEL.id.padEnd(8)} ${FACE_MODEL.bytes.padStart(7)}  ${FACE_MODEL.note}`);
  lines.push(`${speakerModels() ? "✓" : "–"} speakers         35 MB  ${SPEAKER_MODELS.note}`);
  return lines;
}
