// `opm setup`, `opm voice` and `opm cutout`: install and try the optional local AI add-ons.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { addonStatus, AddonError, CUTOUT_MODELS, DEFAULT_CUTOUT_MODEL, installCutoutModel, installFaceModel, installSpeakerModels, installRuntime, installSpeechModel, installVoiceModel, installedVoiceModels, SPEECH_MODELS, VOICE_MODELS } from "./addons.ts";
import { probeMedia } from "./schema.ts";
import { toSrt } from "./publish.ts";
import { SpeechError, transcribe, writeTranscripts } from "./speech.ts";
import { cutoutPhotos, CutoutError } from "./cutout.ts";
import { ffmpegStatus, installFfmpeg, missingTools } from "./ffmpeg.ts";
import { runHyperframes } from "./render.ts";
import { LANGUAGES, type Language, type Voiceover } from "./schema.ts";
import { resolveVoice, synthesize, systemVoices, VoiceError, VOICE_ENGINES } from "./voice.ts";

export class CommandError extends Error {}

function wrap<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof AddonError || e instanceof VoiceError || e instanceof CutoutError || e instanceof SpeechError) throw new CommandError(e.message);
    throw e;
  }
}

export async function setupCommand(what: string | undefined, rest: string[], values: Record<string, unknown>, log: (s: string) => void): Promise<void> {
  const from = values.from as string | undefined;
  try {
    if (!what || what === "list" || values.list) {
      log(ffmpegStatus());
      for (const l of addonStatus()) log(l);
      log(`\nInstall: opm setup ffmpeg   opm setup chrome   opm setup voice [${Object.keys(VOICE_MODELS).join("|")}]   opm setup speech [${Object.keys(SPEECH_MODELS).join("|")}]   opm setup cutout [--model ${Object.keys(CUTOUT_MODELS).join("|")}]   opm setup face   opm setup speakers`);
      return;
    }
    if (what === "ffmpeg") {
      await installFfmpeg(log, { from, force: Boolean(values.force) });
      return;
    }
    if (what === "chrome") {
      await ensureChrome(log, Boolean(values.force));
      return;
    }
    if (what === "voice") {
      const ids = rest.length ? rest : ["kokoro"];
      for (const id of ids) if (!VOICE_MODELS[id]) throw new CommandError(`unknown voice model "${id}". Available: ${Object.keys(VOICE_MODELS).join(", ")}`);
      if (from && ids.length > 1) throw new CommandError("--from takes one model at a time");
      installRuntime("voice", log);
      for (const id of ids) await installVoiceModel(id, log, from);
      log(`Voice ready. Add "voiceover": true to product.json (or --voiceover on); "opm voice test \\"Hello\\"" to listen.`);
      return;
    }
    if (what === "speech") {
      const ids = rest.length ? rest : ["sensevoice"];
      for (const id of ids) if (!SPEECH_MODELS[id]) throw new CommandError(`unknown speech model "${id}". Available: ${Object.keys(SPEECH_MODELS).join(", ")}`);
      if (from && ids.length > 1) throw new CommandError("--from takes one model at a time");
      installRuntime("voice", log);
      for (const id of ids) await installSpeechModel(id, log, from);
      log(`Speech subtitles ready. Add "speech": true to a clip in product.json; "opm speech clip.mp4" to try one video.`);
      return;
    }
    if (what === "cutout") {
      const id = (values.model as string | undefined) ?? DEFAULT_CUTOUT_MODEL;
      if (!CUTOUT_MODELS[id]) throw new CommandError(`unknown cut-out model "${id}". Available: ${Object.keys(CUTOUT_MODELS).join(", ")}`);
      installRuntime("cutout", log);
      await installCutoutModel(id, log, from);
      log(`Background removal ready. Add "cutout": true to product.json (or --cutout); "opm cutout photo.jpg" to try one photo.`);
      return;
    }
    if (what === "speakers") {
      installRuntime("voice", log);
      await installSpeakerModels(log);
      log(`Speaker turns ready. Clips with speech now know who speaks when; give the names as "speakers" on a clip (or several rows for one file in people.csv, in the order they first speak).`);
      return;
    }
    if (what === "face") {
      installRuntime("cutout", log);
      await installFaceModel(log, from);
      log(`Face framing ready. Vertical and square crops of people speaking now follow the face ("framing": "center" on a clip turns it off).`);
      return;
    }
    throw new CommandError(`opm setup: unknown add-on "${what}". Use: opm setup [list|ffmpeg|chrome|voice|speech|cutout|face|speakers]`);
  } catch (e) {
    if (e instanceof AddonError) throw new CommandError(e.message);
    throw e;
  }
}

export function voiceCommand(sub: string | undefined, rest: string[], values: Record<string, unknown>, log: (s: string) => void): void {
  const lang = (values.lang as string | undefined) ?? "en";
  if (!(LANGUAGES as readonly string[]).includes(lang)) throw new CommandError(`--lang: unknown language "${lang}". Use ${LANGUAGES.join(", ")}`);
  const engine = (values.engine as string | undefined) ?? "auto";
  if (!(VOICE_ENGINES as readonly string[]).includes(engine)) throw new CommandError(`--engine must be one of ${VOICE_ENGINES.join(", ")}`);
  const v: Voiceover = { engine: engine as Voiceover["engine"], speed: 1, volume: 1, duck: 0.35, script: {}, ...(values.voice ? { voice: values.voice as string } : {}) };
  if (!sub || sub === "list") {
    const sys = systemVoices();
    log(`System voices (${process.platform === "darwin" ? "macOS say" : process.platform === "win32" ? "Windows speech" : "espeak-ng"}): ${sys.length ? "" : "none"}`);
    for (const s of sys.filter((x) => !values.lang || x.locale.replace("_", "-").startsWith(lang.slice(0, 2)) || x.locale === lang)) log(`  ${s.name.padEnd(28)} ${s.locale}`);
    log("Local voices (opm setup voice NAME):");
    for (const [id, m] of Object.entries(VOICE_MODELS)) log(`  ${installedVoiceModels().includes(id) ? "✓" : "–"} ${id.padEnd(9)} ${Object.keys(m.speakers).join(", ").padEnd(12)} ${m.note}`);
    for (const l of values.lang ? [lang as Language] : (["en", "zh-CN", "ja", "ar"] as Language[])) {
      try {
        log(`${l}: ${resolveVoice(v, l).label}`);
      } catch (e) {
        log(`${l}: ${(e as Error).message}`);
      }
    }
    return;
  }
  if (sub === "test") {
    const text = rest.join(" ").trim();
    if (!text) throw new CommandError('opm voice test "Text to say" [--lang zh-CN] [--voice NAME] [-o voice.wav]');
    wrap(() => {
      const rv = resolveVoice(v, lang as Language);
      const [clip] = synthesize([text], v, lang as Language, rv);
      const out = path.resolve((values.output as string | undefined) ?? "voice-test.wav");
      mkdirSync(path.dirname(out), { recursive: true });
      copyFileSync(clip!.file, out);
      log(`✓ ${out} (${clip!.duration.toFixed(2)} s, ${rv.label})`);
    });
    return;
  }
  throw new CommandError(`opm voice: unknown command "${sub}". Use: opm voice list | opm voice test "text"`);
}

export function cutoutCommand(files: string[], values: Record<string, unknown>, log: (s: string) => void): void {
  if (!files.length) throw new CommandError("opm cutout <photo>... [--out DIR] [--model isnet|birefnet|u2netp]");
  wrap(() => {
    const model = values.model as string | undefined;
    const t = Date.now();
    const res = cutoutPhotos(files, model ?? undefined);
    for (const r of res) {
      if (!r.out) {
        log(`✗ ${r.file}: ${r.error}`);
        continue;
      }
      const dir = values.out ? path.resolve(values.out as string) : path.dirname(r.file);
      mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, `${path.basename(r.file, path.extname(r.file))}-cutout.png`);
      copyFileSync(r.out, dest);
      log(`✓ ${dest}${r.cached ? " (cached)" : ""}`);
    }
    log(`  ${((Date.now() - t) / 1000).toFixed(1)} s`);
    if (res.some((r) => !r.out)) process.exitCode = 1;
  });
}

/** `opm speech <video>...`: what is said in each video, as subtitles next to it (or printed). */
export function speechCommand(files: string[], values: Record<string, unknown>, log: (s: string) => void): void {
  if (values.write) {
    const file = values.write === true ? files[0] : String(values.write);
    if (!file || !file.endsWith(".json")) throw new CommandError("opm speech --write product.json: writes what is said in its clips with \"speech\" as their \"transcript\"");
    wrap(() => {
      const r = writeTranscripts(file, { model: values.model as string | undefined, force: Boolean(values.force) });
      for (const s of r.skipped) log(`  ${s}`);
      for (const m of r.moved) log(`  ${m} (whole sentences)`);
      if (!r.clips) log('no clip to read: add "speech": true (or the language spoken) to the clips with speech, or --force to read them again');
      else log(`✓ ${file}: ${r.lines} line(s) in ${r.clips} clip(s) (${r.model}) written as "transcript". Check them; "opm translate" translates them with the rest`);
    });
    return;
  }
  if (!files.length) throw new CommandError("opm speech <video>... [--lang zh-CN] [--model sensevoice|whisper-base|...] [--out DIR]");
  const lang = (values.lang as string | undefined) ?? "en";
  if (!(LANGUAGES as readonly string[]).includes(lang)) throw new CommandError(`--lang: unknown language "${lang}". Use ${LANGUAGES.join(", ")}`);
  wrap(() => {
    const jobs = files.map((f) => {
      const info = probeMedia(path.resolve(f));
      if (!info) throw new CommandError(`could not read "${f}" as a video or sound file`);
      if (!info.audio) throw new CommandError(`"${f}" has no sound track`);
      return { file: path.resolve(f), start: 0, length: info.duration };
    });
    const t = Date.now();
    const { model, results } = transcribe(jobs, lang as Language, values.model as string | undefined);
    results.forEach((segs, i) => {
      const f = files[i]!;
      const dir = values.out ? path.resolve(values.out as string) : path.dirname(path.resolve(f));
      mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, `${path.basename(f, path.extname(f))}.speech.srt`);
      writeFileSync(dest, toSrt(segs));
      log(`✓ ${dest}: ${segs.length} line(s)`);
      for (const s of segs) log(`  ${s.start.toFixed(1).padStart(5)}-${s.end.toFixed(1).padEnd(5)} ${s.text}`);
    });
    log(`  ${model}, ${((Date.now() - t) / 1000).toFixed(1)} s`);
  });
}

/** Find Chrome for rendering, or download the build HyperFrames renders with (into its own cache). */
export async function ensureChrome(log: (s: string) => void, force = false): Promise<void> {
  log("checking Chrome for rendering (downloaded once if it is missing) ...");
  try {
    await runHyperframes(["browser", "ensure", ...(force ? ["--force"] : [])], { cwd: process.cwd() });
  } catch (e) {
    throw new CommandError(`could not find or download Chrome: ${(e as Error).message}`);
  }
}

/** `opm doctor --fix`: install whatever rendering needs and is missing (FFmpeg, Chrome). */
export async function doctorFix(log: (s: string) => void): Promise<void> {
  try {
    if (missingTools().length) await installFfmpeg(log);
    else log(ffmpegStatus());
  } catch (e) {
    if (e instanceof AddonError) throw new CommandError(e.message);
    throw e;
  }
  await ensureChrome(log);
  log("✓ ready to render");
}
