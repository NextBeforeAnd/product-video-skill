import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { imageSize, RTL_LANGUAGES, type Product } from "./schema.ts";
import { selectShots, type ShotId } from "./shots.ts";
import { buildComposition, FORMATS, type AssetMap, type Format } from "./template.ts";
import { prepareFonts, screenText } from "./fonts.ts";
import { cutsOnBeat, planScenes, snapToBeats } from "./plan.ts";
import { detectBeats } from "./beats.ts";
import { prepareClip, ClipError, PUNCH_IN, planCutaways, CUTAWAY_SECONDS } from "./clips.ts";
import { DENOISE, matchFixes, measureLook, measureLoudness } from "./match.ts";
import { spanTime } from "./tighten.ts";
import { trackSubject } from "./framing.ts";
import { faceReady, trackFace } from "./face.ts";
import { qrSvg } from "./qr.ts";
import { analyzePhoto } from "./photos.ts";
import { MusicError, prepareMusic } from "./music.ts";
import { preparePhoto } from "./photos.ts";
import { prepareCustomScene } from "./custom.ts";
import { buildCues, postData, postText, toSrt, toVtt } from "./publish.ts";
import { duckMusic, narrate, placeClips, voiceCues, VoiceError, writeVoiceTrack, type Placed } from "./voice.ts";
import { cutoutMissing, cutoutModel, cutoutPhotos, CutoutError, wantsCutout } from "./cutout.ts";
import { captionComposition, captionWidth, chunkWords, timedWords, wordTimes, type Word } from "./captions.ts";
import { SpeechError, transcribe, within } from "./speech.ts";
import type { Cue } from "./publish.ts";
import { cachedMusic, planMusic, seedOf, STYLE_MOOD, synthSfx, writeAudio, type MusicPlan } from "./soundtrack.ts";
import { editedFiles, removeRecorded, writeManifest } from "./manifest.ts";

const require = createRequire(import.meta.url);

/** HyperFrames version this release was tested with. Generated projects pin it. */
export const HYPERFRAMES_VERSION = "0.10.33";
const OPM_VERSION: string = (require("../package.json") as { version: string }).version;

export interface GenerateOptions {
  outDir: string;
  format: Format;
  shots?: ShotId[];
  /** Target length in seconds (overrides product.duration). */
  duration?: number;
  fps?: number;
  /** Overwrite an existing project folder. */
  force?: boolean;
  /** Leave out the voiceover even when product.json has one. */
  noVoiceover?: boolean;
}

export interface GeneratedProject {
  dir: string;
  format: Format;
  shots: ShotId[];
  /** Scene ids in order, including per-feature spotlight scenes. */
  scenes: string[];
  duration: number;
  /** What the planner changed to reach the target length, and music notes. */
  notes: string[];
  width: number;
  height: number;
  /** Version from product.json "versions" ("main": the product as written) and language. */
  version: string;
  language: string;
}

export class OpmError extends Error {}

function pkgFile(pkg: string, rel: string): string {
  const root = path.dirname(require.resolve(`${pkg}/package.json`));
  return path.join(root, rel);
}

function copyAsset(abs: string, destDir: string, base: string): string {
  const name = base + path.extname(abs).toLowerCase();
  copyFileSync(abs, path.join(destDir, name));
  return `assets/${name}`;
}

export function generateProject(product: Product, opts: GenerateOptions): GeneratedProject {
  const requested = opts.shots ?? product.shots;
  const { shots: wanted, errors } = selectShots(product, requested);
  if (errors.length) throw new OpmError(errors.join("\n"));
  if (wanted.length === 0) throw new OpmError("no shots selected");
  const plan = planScenes({
    shots: wanted,
    featureCount: product.features.length,
    target: opts.duration ?? product.duration,
    fixed: Boolean(requested && requested.length),
    clipLengths: product.clips.map((c) => c.length),
    clipsFull: product.layout === "footage",
    ...(product.hook !== undefined ? { hook: product.hook } : {}),
    clipsWhole: product.clips.map((c) => c.sound && (!!c.spans || !!c.transcript?.some((l) => l.end > c.start && l.start < c.start + c.length))),
    customScenes: product.customScenes.map((c) => ({ id: c.id, duration: c.duration, ...(c.after ? { after: c.after } : {}) })),
    bumpers: { open: product.bumpers.open?.duration, close: product.bumpers.close?.duration },
  });
  const fps = opts.fps ?? 30;
  const notes = [...plan.notes];
  let narration: ReturnType<typeof narrate> | undefined;
  if (product.voiceover && !opts.noVoiceover) {
    try {
      narration = narrate(product, plan.scenes, opts.duration ?? product.duration);
    } catch (e) {
      if (e instanceof VoiceError) throw new OpmError(e.message);
      throw e;
    }
    notes.push(...narration.notes);
    plan.duration = Math.round(plan.scenes.reduce((a, s) => a + s.duration, 0) * 1000) / 1000;
  }
  if (product.music?.library) notes.push(`music: "${product.music.input}" from the ${product.music.library.tracks} track(s) in ${product.music.library.dir}: ${product.music.library.why}. "music": {"src": "${product.music.library.dir}", "mood": "calm"} asks for another mood`);
  if (product.music?.beatSync) {
    const grid = detectBeats(product.music.absPath, product.music.start, plan.duration + 1);
    if (!grid) notes.push("music.beatSync: could not read the music with ffmpeg; cuts were left as planned");
    else if (grid.confidence < 0.15) notes.push(`music.beatSync: no steady beat found (confidence ${grid.confidence}); cuts were left as planned`);
    else {
      const moved = snapToBeats(plan.scenes, grid.beats, { fps });
      const on = cutsOnBeat(plan.scenes, grid.beats, fps);
      notes.push(`music.beatSync: ${grid.bpm} BPM; ${on} of ${plan.scenes.length - 1} cut(s) on the beat (${moved} moved)`);
    }
  }
  // Without a music file the video gets music made for it, with the cuts moved onto its beat.
  const wantTrack = !product.music && product.soundtrack !== false;
  let track: { plan: MusicPlan; volume: number; seed: number } | undefined;
  if (wantTrack) {
    const st = product.soundtrack || undefined;
    const mood = st?.mood ?? STYLE_MOOD[product.style] ?? "upbeat";
    const seed = seedOf(`${product.brand.name ?? ""}|${product.name}`);
    const mp = planMusic(mood, seed, plan.duration + 1);
    const moved = snapToBeats(plan.scenes, mp.beats, { fps });
    const on = cutsOnBeat(plan.scenes, mp.beats, fps);
    notes.push(`soundtrack: ${mood} music made for this video, ${mp.bpm} BPM; ${on} of ${plan.scenes.length - 1} cut(s) on the beat (${moved} moved). "soundtrack": false or --soundtrack off for none`);
    track = { plan: mp, volume: st?.volume ?? 0.8, seed };
  }
  const sfxOn = product.sfx !== false;
  const sfxVolume = (product.sfx || undefined)?.volume ?? 0.5;
  const shots = wanted.filter((id) => plan.scenes.some((s) => s.shot === id));

  const dir = path.resolve(opts.outDir);
  const fresh = !existsSync(dir) || readdirSync(dir).length === 0;
  if (!fresh) {
    // A project opm wrote earlier and nobody edited since is simply written again (also after a
    // failed render). Anything else needs --force.
    const edited = editedFiles(dir);
    if (!opts.force) {
      if (edited === undefined) throw new OpmError(`${dir} already exists and was not made by this version of opm. Pass --force to overwrite it (any edits there will be lost).`);
      if (edited.length) {
        const list = edited.slice(0, 5).join(", ") + (edited.length > 5 ? ` and ${edited.length - 5} more` : "");
        throw new OpmError(`${dir} was edited by hand since opm wrote it (${list}). Pass --force to overwrite it (those edits will be lost), or --out to write somewhere else.`);
      }
    }
    if (edited !== undefined) removeRecorded(dir);
  }
  const started = Date.now();
  try {
    for (const sub of ["assets", "fonts", "vendor"]) mkdirSync(path.join(dir, sub), { recursive: true });
    const used = new Set(plan.scenes.map((s) => s.shot));

    // Photos of the product itself (not close-ups or how-to steps) lose a busy background when asked.
    const cut = new Map<string, string>();
    if (product.cutout) {
      const cands = [product.hero.absPath, ...product.gallery.map((g) => g.absPath)];
      if (used.has("variants")) cands.push(...product.variants.map((v) => v.image.absPath));
      if (used.has("box") && product.box?.image) cands.push(product.box.image.absPath);
      if (used.has("dimensions") && product.dimensions?.image) cands.push(product.dimensions.image.absPath);
      const want = [...new Set(cands)].filter((f) => wantsCutout(f, product.cutout!));
      const missing = want.length ? cutoutMissing() : undefined;
      if (missing) notes.push(`cutout: ${missing}; ${want.length} photo(s) used as they are`);
      else if (want.length) {
        try {
          const model = cutoutModel();
          for (const r of cutoutPhotos(want, model)) {
            if (r.out) cut.set(r.file, r.out);
            else notes.push(`cutout: ${path.basename(r.file)}: ${r.error}; used as it is`);
          }
          if (cut.size) notes.push(`cutout: background removed from ${cut.size} photo(s) (${model})`);
        } catch (e) {
          if (e instanceof CutoutError) notes.push(`${e.message}; photos used as they are`);
          else throw e;
        }
      }
    }

    const photoBg: Record<string, string> = {};
    const photo = (abs0: string, base: string, label: string) => {
      const abs = cut.get(abs0) ?? abs0;
      const r = preparePhoto(abs, path.join(dir, "assets"), base);
      if (r.background) photoBg[r.src] = r.background;
      if (r.trimmed) notes.push(`${label}: cropped the plain ${r.background} background around the product`);
      return r.src;
    };
    const assets: AssetMap = {
      hero: photo(product.hero.absPath, "hero", "images.hero"),
      details: product.details.map((d, i) => photo(d.absPath, `detail-${i + 1}`, `images.details[${i}]`)),
      gallery: product.gallery.map((g, i) => photo(g.absPath, `gallery-${i + 1}`, `images.gallery[${i}]`)),
      photoBg,
    };
    if (product.brand.logo) assets.logo = copyAsset(product.brand.logo.absPath, path.join(dir, "assets"), "logo");
    if (used.has("clips")) {
      try {
        const fixes = product.matchClips === false ? [] : matchFixes(product.clips.map((c) => ({
          look: product.clips.length > 1 ? measureLook(c.absPath, c.start, c.length) : undefined,
          lufs: c.sound ? measureLoudness(c.absPath, c.start, c.length) : undefined,
        })));
        const fixed = fixes.map((f, i) => (f.said.length ? `clip ${i + 1} ${f.said.join(", ")}` : "")).filter(Boolean);
        if (fixed.length) notes.push(`matchClips: brought the clips together (${fixed.join("; ")}). "matchClips": false to use them as they are`);
        const tight = product.clips.map((c, i) => (c.cutPauses ? `clip ${i + 1} ${c.cutPauses}s` : "")).filter(Boolean);
        if (tight.length) notes.push(`tighten: cut the pauses out of what is said (${tight.join("; ")}). "tighten": false on a clip to keep them`);
        const cleaned = product.clips.map((c, i) => (c.sound && (c.transcript || c.speech) && c.denoise !== false ? `clip ${i + 1}` : "")).filter(Boolean);
        if (cleaned.length) notes.push(`denoise: took the background noise down under the voice (${cleaned.join(", ")}). "denoise": false on a clip to keep its sound as recorded`);
        const punched = product.clips.map((c, i) => (c.spans && c.spans.length > 1 && c.punchIn !== false ? `clip ${i + 1}` : "")).filter(Boolean);
        if (punched.length) notes.push(`punchIn: every other part after a cut is ${Math.round((PUNCH_IN - 1) * 100)}% closer, so the cuts read as a second camera (${punched.join(", ")}). "punchIn": false on a clip to keep them as shot`);
        assets.clips = product.clips.map((c, i) => {
          // Someone talking: clean the voice first (crowd-reaction clips keep their sound as it is).
          const talk = c.sound && (c.transcript || c.speech) && c.denoise !== false;
          const fix = talk ? { vf: fixes[i]?.vf ?? [], af: [...DENOISE, ...(fixes[i]?.af ?? [])] } : fixes[i];
          const src = prepareClip(c, path.join(dir, "assets"), `clip-${i + 1}`, fix);
          const out: NonNullable<AssetMap["clips"]>[number] = { src, sound: c.sound };
          // Someone talking at length: cut to the product now and then while they go on (B-roll).
          if (c.sound && (c.transcript || c.speech) && c.cutaways !== false) {
            const cuts = planCutaways(c.length, [...assets.gallery, ...assets.details, assets.hero].filter(Boolean));
            if (cuts.length) {
              out.cutaways = cuts;
              notes.push(`clips[${i}].cutaways: ${cuts.length} product photo(s) shown for ${CUTAWAY_SECONDS} s while the speaker goes on (at ${cuts.map((x) => `${x.at}s`).join(", ")}). "cutaways": false on the clip to stay on the speaker`);
            }
          }
          if (c.width && c.height) {
            out.size = { width: c.width, height: c.height };
            const F = FORMATS[opts.format];
            const sameShape = Math.abs(c.width / c.height - F.width / F.height) < 0.02;
            if (c.framing === "center" || sameShape) { /* the middle, as before */ }
            else if (c.framing) out.path = [{ t: 0, ...c.framing }];
            else {
              // Someone speaking to camera: follow the face when the face add-on is installed.
              // Who talks when, in the converted clip's time, so the crop can follow whoever is talking.
              const voices = (c.transcript ?? []).filter((l) => l.who).map((l) => ({ who: l.who!, start: spanTime(l.start, c.start, c.spans) ?? -1, end: spanTime(l.end, c.start, c.spans) ?? -1 })).filter((v) => v.end > v.start && v.start >= 0);
              const face = c.sound && faceReady() ? trackFace(path.join(dir, src), c.width, c.height, voices) : undefined;
              out.path = face ?? trackSubject(path.join(dir, src), c.width, c.height);
              if (face) notes.push(`clips[${i}].framing: followed the face of whoever speaks when cropping to ${F.label}. "framing": "center" to turn this off`);
              else notes.push(out.path
                ? `clips[${i}].framing: followed the subject when cropping to ${F.label} (the product, or in a busy scene what moves). "framing": "center" to turn this off`
                : `clips[${i}].framing: could not tell the product from the background; cropped to the middle. Set "framing": {"x": 0.5, "y": 0.5} to choose the point`);
            }
          }
          return out;
        });
      } catch (e) {
        if (e instanceof ClipError) throw new OpmError(e.message);
        throw e;
      }
    }
    if (used.has("variants")) assets.variants = product.variants.map((v, i) => photo(v.image.absPath, `variant-${i + 1}`, `variants[${i}].image`));
    if (used.has("steps")) assets.steps = product.steps.filter((x) => x.image).map((x, i) => photo(x.image!.absPath, `step-${i + 1}`, `steps[${i}].image`));
    if (used.has("box") && product.box?.image) assets.box = photo(product.box.image.absPath, "box", "box.image");
    if (used.has("dimensions") && product.dimensions) {
      const src = product.dimensions.image ? photo(product.dimensions.image.absPath, "dimensions", "dimensions.image") : assets.hero;
      const info = analyzePhoto(path.join(dir, src));
      const content = info?.content ?? { x: 0, y: 0, w: 1, h: 1 };
      // Photos on a card are measured edge to edge of the product, not the card.
      assets.dims = { src, aspect: info ? info.width / info.height : 1, content };
      if (!info) notes.push("dimensions: could not measure the photo (SVG, or ffmpeg missing); the measure lines follow the whole image");
    }
    if (used.has("certs")) assets.certs = product.certs.map((c, i) => (c.image ? copyAsset(c.image.absPath, path.join(dir, "assets"), `cert-${i + 1}`) : undefined));
    if (used.has("beforeafter") && product.beforeAfter) {
      assets.beforeAfter = {
        before: copyAsset(product.beforeAfter.before.absPath, path.join(dir, "assets"), "before"),
        after: copyAsset(product.beforeAfter.after.absPath, path.join(dir, "assets"), "after"),
        aspect: (() => {
          const sz = imageSize(product.beforeAfter!.before.absPath);
          return sz ? sz.width / sz.height : 1;
        })(),
      };
    }
    for (const [k, shot] of [["open", "brand-in"], ["close", "brand-out"]] as const) {
      const b = product.bumpers[k];
      if (!b || !used.has(shot)) continue;
      assets.bumpers ??= {};
      try {
        const src = b.kind === "video" ? prepareClip({ ...b, length: b.duration, sound: b.sound }, path.join(dir, "assets"), `bumper-${k}`) : copyAsset(b.absPath, path.join(dir, "assets"), `bumper-${k}`);
        assets.bumpers[k] = { src, kind: b.kind, sound: b.sound };
      } catch (e) {
        if (e instanceof ClipError) throw new OpmError(e.message);
        throw e;
      }
    }
    if (used.has("custom")) {
      assets.custom = {};
      for (const c of product.customScenes) {
        if (plan.scenes.some((s) => s.id === `custom-${c.id}`)) assets.custom[c.id] = prepareCustomScene(product, c, dir, { hero: assets.hero, logo: assets.logo });
      }
    }
    if (product.cta?.url) {
      writeFileSync(path.join(dir, "assets", "qr.svg"), qrSvg(product.cta.url, product.cta.qrLogo && assets.logo ? "H" : "M"));
      assets.qr = "assets/qr.svg";
    }
    if (product.brand.fonts) {
      assets.fonts = {};
      for (const k of ["heading", "body"] as const) {
        const f = product.brand.fonts[k];
        if (!f) continue;
        const name = `brand-${k}${path.extname(f.absPath).toLowerCase()}`;
        copyFileSync(f.absPath, path.join(dir, "fonts", name));
        assets.fonts[k] = `fonts/${name}`;
      }
    }

    copyFileSync(pkgFile("gsap", "dist/gsap.min.js"), path.join(dir, "vendor", "gsap.min.js"));

    // Word-by-word captions show the spoken sentences: their characters go into the font subsets too.
    const spokenText = narration && product.captions ? " " + narration.clipsByScene.flat().map((c) => c.text).join(" ") : "";
    const fonts = prepareFonts(screenText(product) + spokenText, dir, product.language);
    let music;
    if (product.music) {
      try {
        music = prepareMusic(product.music, plan.duration, dir);
      } catch (e) {
        if (e instanceof MusicError) throw new OpmError(e.message);
        throw e;
      }
      notes.push(...music.notes);
    } else if (track) {
      const src = writeAudio(dir, "music", cachedMusic(track.plan, plan.duration, track.seed));
      music = { src, start: 0, volume: track.volume, fadeIn: 0.3, fadeOut: 1.2, notes: [] as string[] };
    }
    let sfx: { src: string; volume: number } | undefined;
    if (sfxOn && plan.scenes.length > 1) {
      const cuts: number[] = [];
      let t = 0;
      for (const sc of plan.scenes.slice(0, -1)) cuts.push((t += sc.duration));
      sfx = { src: writeAudio(dir, "sfx", synthSfx(cuts, plan.duration, seedOf(product.name))), volume: sfxVolume };
    }
    let voice: { src: string; volume: number } | undefined;
    let placed: Placed[] = [];
    if (narration) {
      placed = placeClips(plan.scenes, narration.clipsByScene);
      voice = { src: writeVoiceTrack(placed, plan.duration, dir), volume: product.voiceover!.volume };
      notes.push(`voiceover: ${placed.length} sentence(s), ${narration.voice.label}`);
    }
    // Speech in the user's own clips: read on this machine, shown as captions and put in the subtitles.
    const speechCues: Cue[] = [];
    const speechWords: Word[] = [];
    // Who speaks when in each clip (opm setup speakers), for name bars that follow the speaker.
    const voiceOf = (i: number, v: { who: number; start: number; end: number }) => {
      const a = assets.clips?.[i];
      if (a) (a.voices ??= []).push(v);
    };
    {
      let at = 0;
      const heard = plan.scenes.flatMap((sc) => {
        const t = at;
        at += sc.duration;
        const c = sc.shot === "clips" ? product.clips[sc.index ?? 0] : undefined;
        // written down already (and translated with the product): use those lines as they are
        if (c?.transcript) {
          // seconds in the file to seconds in the clip (a tightened clip has its pauses cut out)
          const segs = c.transcript
            .filter((l) => !c.spans || c.spans.some((x) => l.end > x.start && l.start < x.end))
            .map((l) => ({ start: spanTime(l.start, c.start, c.spans)!, end: spanTime(l.end, c.start, c.spans)!, text: l.text, ...(l.who ? { who: l.who } : {}), ...wordStarts(l.at && (!c.speech || c.speech === product.language) ? l.at.map((x) => spanTime(x, c.start, c.spans)) : undefined) }))
            .filter((l) => l.end > 0 && l.end > l.start);
          for (const l of within(segs, sc.duration)) {
            if (l.who) voiceOf(sc.index ?? 0, { who: l.who, start: Math.max(0, l.start), end: l.end });
            const a = t + Math.max(0, l.start);
            speechCues.push({ start: +a.toFixed(3), end: +(t + l.end).toFixed(3), text: l.text });
            speechWords.push(...timedWords(l.text, l.at?.map((x) => t + x), a, t + l.end, product.language));
          }
          return [];
        }
        return c?.speech ? [{ at: t, used: sc.duration, lang: c.speech, index: sc.index ?? 0, job: { file: c.absPath, start: c.start, length: c.length } }] : [];
      });
      const langs = [...new Set(heard.map((h) => h.lang))];
      for (const lang of langs) {
        const group = heard.filter((h) => h.lang === lang);
        try {
          const { model, results } = transcribe(group.map((h) => h.job), lang);
          let lines = 0;
          results.forEach((segs, n) => {
            const t = group[n]!.at;
            for (const s of within(segs, group[n]!.used)) {
              lines++;
              if (s.who) voiceOf(group[n]!.index, { who: s.who, start: s.start, end: s.end });
              speechCues.push({ start: +(t + s.start).toFixed(3), end: +(t + s.end).toFixed(3), text: s.text });
              speechWords.push(...timedWords(s.text, s.at?.map((x) => t + x), t + s.start, t + s.end, lang));
            }
          });
          notes.push(`speech: ${lines} line(s) heard in ${group.length} clip(s) (${model}, ${lang}); check them in captions.srt, recognition can mishear crowd noise`);
        } catch (e) {
          if (!(e instanceof SpeechError)) throw e;
          notes.push(`speech: ${e.message}; the clips play without speech subtitles`);
        }
      }
      speechCues.sort((a, b) => a.start - b.start);
      speechWords.sort((a, b) => a.start - b.start);
      product.clips.forEach((c, i) => {
        if (c.speakers?.length && !assets.clips?.[i]?.voices?.length && plan.scenes.some((sc) => sc.shot === "clips" && sc.index === i)) {
          notes.push(`clips[${i}].speakers: no name bars, because who speaks when is not known; "opm setup speakers", then write the transcript again (opm quotes, or "speech": true)`);
        }
      });
    }
    // The music goes down under the voiceover, under speech heard in the clips, and under clips
    // played with their own sound (all of a clip's time when its speech was not read).
    if (music) {
      const under: { start: number; end: number }[] = [...placed];
      let at = 0;
      for (const sc of plan.scenes) {
        const c = sc.shot === "clips" ? product.clips[sc.index ?? 0] : undefined;
        if (c?.sound && !c.speech) under.push({ start: at, end: at + sc.duration });
        at += sc.duration;
      }
      under.push(...speechCues);
      under.sort((a, b) => a.start - b.start);
      if (under.length) {
        const level = product.voiceover?.duck ?? 0.35;
        const src = duckMusic(dir, music.src, music.start, plan.duration, under, level);
        if (src) {
          music = { ...music, src, start: 0 };
          if (under.length > placed.length) notes.push(`music: turned down to ${Math.round(level * 100)}% under the clips' own sound`);
        } else notes.push("music: ffmpeg could not turn the music down under the voice; lower music.volume if the voice is hard to hear");
      }
    }
    let captions: { html: string; css: string } | undefined;
    if (product.captions && !narration && !speechWords.length) notes.push("captions: word-by-word captions follow the voiceover; turn it on (\"voiceover\": true or --voiceover on) to get them");
    else if ((product.captions && placed.length) || speechWords.length) {
      const words = [...(product.captions ? wordTimes(placed, product.language) : []), ...speechWords].sort((x, y) => x.start - y.start);
      const opts2 = product.captions ?? { position: "bottom" as const, size: 1 };
      const chunks = chunkWords(words, captionWidth(opts.format, opts2.size));
      captions = captionComposition(chunks, opts2, opts.format, plan.duration, product.brand.colors.accent, RTL_LANGUAGES.includes(product.language));
      notes.push(`captions: ${chunks.length} caption line(s), word by word`);
    }
    const { files, duration } = buildComposition({ product, scenes: plan.scenes, format: opts.format, assets, fps, fonts, music, voice, sfx, captions });
    for (const [rel, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), content);
    }

    const slug = path.basename(dir);
    writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify(
        {
          name: slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
          private: true,
          type: "module",
          scripts: {
            dev: `npx --yes hyperframes@${HYPERFRAMES_VERSION} preview`,
            check: `npx --yes hyperframes@${HYPERFRAMES_VERSION} check`,
            render: `npx --yes hyperframes@${HYPERFRAMES_VERSION} render`,
          },
        },
        null,
        2,
      ) + "\n",
    );
    let start = 0;
    const timeline = plan.scenes.map((sc) => {
      const row = { id: sc.id, shot: sc.shot, start: +start.toFixed(3), duration: sc.duration };
      start += sc.duration;
      return row;
    });
    const first = plan.scenes[0]!;
    // Cover frame: late in the opener, when the name and photo are in and before it fades out.
    const coverAt = +Math.max(0.5, first.duration - 0.6).toFixed(2);
    writeFileSync(
      path.join(dir, "meta.json"),
      JSON.stringify(
        {
          id: slug,
          name: product.name,
          format: opts.format,
          style: product.style,
          ...(product.theme ? { theme: product.theme.name ?? path.basename(product.theme.file, ".json") } : {}),
          language: product.language,
          version: product.version ?? "main",
          duration,
          ...(track ? { soundtrack: { mood: track.plan.mood, bpm: track.plan.bpm } } : {}),
        ...(narration ? { voiceover: { voice: narration.voice.label, lines: placed.map((p) => ({ scene: p.scene, start: p.start, end: p.end, text: p.text })) } } : {}),
          coverAt,
          scenes: timeline,
        },
        null,
        2,
      ) + "\n",
    );
    // With a voiceover the subtitles are what is said, when it is said; otherwise the text on screen.
    const cues = [...(narration ? voiceCues(placed) : buildCues(product, plan.scenes)), ...speechCues].sort((x, y) => x.start - y.start);
    writeFileSync(path.join(dir, "captions.srt"), toSrt(cues));
    writeFileSync(path.join(dir, "captions.vtt"), toVtt(cues));
    writeFileSync(path.join(dir, "post.txt"), postText(product));
    writeFileSync(path.join(dir, "post.json"), JSON.stringify(postData(product), null, 2) + "\n");
    writeFileSync(
      path.join(dir, "hyperframes.json"),
      JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }, null, 2) + "\n",
    );
    writeFileSync(
      path.join(dir, "README.md"),
      `# ${product.name} (${FORMATS[opts.format].label})

Generated by Open Product Motion. This folder is a HyperFrames ${HYPERFRAMES_VERSION} project.

- \`index.html\` holds the brand colors (\`:root\` variables), the layout CSS and the order and timing of the scenes.
- \`compositions/\` holds one file per scene: its text and its GSAP animation.
- \`captions.srt\` and \`captions.vtt\` are subtitles of ${narration ? "the voiceover, timed to the voice" : "the text on screen"}; \`post.txt\` is a title, description and hashtags to paste when posting. Both are written from product.json.
- \`assets/\` holds copies of your input images${product.music ? " and music" : track ? ", the music made for this video (music.m4a)" : ""}${sfx ? ", the scene-change sounds (sfx.m4a)" : ""}${narration ? ", and the voiceover (voice.m4a; its sentences and times are in meta.json)" : ""}. \`fonts/\` holds the font subsets the text needs (SIL Open Font License; license files are next to them). \`vendor/gsap.min.js\` is GSAP (its own license, https://gsap.com/standard-license).

Preview: \`npx hyperframes@${HYPERFRAMES_VERSION} preview\`
Render:  \`npx hyperframes@${HYPERFRAMES_VERSION} render -o video.mp4\`
`,
    );

    writeManifest(dir, OPM_VERSION, started);
    const { width, height } = FORMATS[opts.format];
    return { dir, format: opts.format, shots, scenes: plan.scenes.map((s) => s.id), duration, notes, width, height, version: product.version ?? "main", language: product.language };
  } catch (e) {
    // Do not leave a half-written project behind: the next run would find it in the way.
    // Over an earlier project, record what was written so the next run may replace it.
    if (fresh) rmSync(dir, { recursive: true, force: true });
    else writeManifest(dir, OPM_VERSION, started);
    throw e;
  }
}

/** Word starts that all fall in played time (a word in a cut pause has none): otherwise none, and captions spread the words. */
function wordStarts(at: (number | undefined)[] | undefined): { at: number[] } | Record<string, never> {
  return at && at.every((x) => x !== undefined) ? { at: at as number[] } : {};
}
