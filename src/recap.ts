// `opm recap <folder> --theme "..."`: a folder of footage and one sentence in, a product.json out.
// The footage is reviewed as `opm footage` does, with the theme as the subject to look for; the model
// drafts the title, the line under it, a caption per shot and the closing line from the theme and
// what it saw. The video is opener, footage, closer, with the full-frame opener and closer. Without a
// model the theme is the title and the shots have no captions.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { askJson, clipEntries, extractFrame, footageEngine, FootageError, leadShots, listFootage, parsePrompts, reviewFootage, type FootageReport, type Shot } from "./footage.ts";
import { LANGUAGES, LIMITS, type Language } from "./schema.ts";
import { TranslateError, translateProduct } from "./translate.ts";
import { SpeechError, writeTranscripts } from "./speech.ts";

export interface RecapOptions {
  theme: string;
  /** A voiceover: with a model, lines drafted from the theme and what the shots show, read by a voice on this machine. */
  voiceover?: boolean;
  /** Also a 15 s teaser version (default on with 3 or more clips; false: only the full video). */
  teaser?: boolean;
  /** Language of the title and captions; by default Chinese when the theme is written in Chinese, else English. */
  language?: Language;
  /** Where product.json is written (default <folder>/product.json). */
  product?: string;
  /** Replace an existing product.json (kept as product.json.recap-backup). */
  force?: boolean;
  /** Subtitles of what is said in the clips ("speech" on each, with their sound). */
  speech?: boolean;
  /** brand.json to use (logo, colors, fonts, bumpers, closing link); by default brand.json in the folder or the one above. */
  brand?: string;
  /** Translate the drafted text into these languages too (product.json "translations"), for one video per language. */
  to?: Language[];
  engine?: string;
  model?: string;
  url?: string;
  max?: number;
  out?: string;
  /** Prompts file of AI-generated footage (default: prompts.csv in the folder). */
  prompts?: string;
  jobs?: number;
  log?: (s: string) => void;
}

export interface RecapResult {
  product: string;
  report: FootageReport;
  /** Text the model wrote (title, line, captions, closing): check it before posting. */
  drafted: string[];
  notes: string[];
  /** Languages added under "translations" (machine translated, to check). */
  translated: Language[];
}

/** The language a theme is written in, as far as the script tells. */
export function themeLanguage(theme: string): Language {
  if (/[぀-ヿ]/.test(theme)) return "ja";
  if (/[가-힯]/.test(theme)) return "ko";
  if (/[一-鿿]/.test(theme)) return "zh-CN";
  if (/[؀-ۿ]/.test(theme)) return "ar";
  if (/[Ѐ-ӿ]/.test(theme)) return "ru";
  return "en";
}

const NAMES: Record<Language, string> = { en: "English", "zh-CN": "Simplified Chinese", "zh-TW": "Traditional Chinese", ja: "Japanese", ko: "Korean", es: "Spanish", fr: "French", de: "German", pt: "Portuguese", ru: "Russian", ar: "Arabic" };

const COPY_SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, tagline: { type: "string" }, closing: { type: "string" }, hashtags: { type: "array", items: { type: "string" } } },
  required: ["title", "tagline", "closing", "hashtags"],
  additionalProperties: false,
};

function copyInstructions(theme: string, lang: Language, shots: string[]): string {
  return [
    "You write the on-screen text of a short B2B social media video made from real footage.",
    `The video's theme, from the user: ${theme}`,
    `What the chosen shots show, in order:\n${shots.map((d, i) => `${i + 1}. ${d}`).join("\n") || "(not described)"}`,
    `Write in ${NAMES[lang]}. Answer with JSON only:`,
    '- "title": the big title on the opener; short (at most 12 characters in Chinese or Japanese, 5 words otherwise).',
    '- "tagline": one line under the title (at most 20 characters in Chinese or Japanese, 9 words otherwise).',
    '- "closing": the line on the closer, an invitation to follow or get in touch (at most 16 characters in Chinese or Japanese, 7 words otherwise).',
    '- "hashtags": 3 to 5 hashtags for posting it (without #), in the language most people would search for the topic; general topic words, no brand or company names unless the theme gives them.',
    "Use only facts from the theme and the shot descriptions: no made-up numbers, dates, places, booth numbers, company or product names, prices or claims.",
  ].join("\n");
}

const NARRATION_SCHEMA = {
  type: "object",
  properties: { intro: { type: "string" }, clips: { type: "array", items: { type: "string" } }, outro: { type: "string" } },
  required: ["intro", "clips", "outro"],
  additionalProperties: false,
};

/** How much fits in a scene: about 2.3 words a second, or 4 characters in Chinese and Japanese. */
const room = (lang: Language, seconds: number) => (["zh-CN", "zh-TW", "ja"].includes(lang) ? `${Math.max(6, Math.floor(seconds * 4 - 3))} characters` : ["ko"].includes(lang) ? `${Math.max(5, Math.floor(seconds * 3 - 2))} syllables` : `${Math.max(3, Math.floor(seconds * 2.3 - 1))} words`);

function narrationInstructions(theme: string, lang: Language, shots: { what: string; seconds: number; own: boolean }[]): string {
  return [
    "You write the voiceover of a short B2B social media video made from real footage, read by a text-to-speech voice.",
    `The video's theme, from the user: ${theme}`,
    `The shots, in order, with how long each plays:\n${shots.map((s, i) => `${i + 1}. ${s.seconds.toFixed(1)} s: ${s.what || "(not described)"}${s.own ? " (plays its own sound: write an empty string)" : ""}`).join("\n")}`,
    `Write in ${NAMES[lang]}, spoken and plain, one sentence per part. Answer with JSON only:`,
    `- "intro": over the opener (at most ${room(lang, 3.2)}).`,
    `- "clips": one line per shot, in order, each at most what its time allows: ${shots.map((s, i) => `${i + 1}: ${s.own ? "empty" : room(lang, s.seconds)}`).join("; ")}. Lines follow on from each other.`,
    `- "outro": over the closer, an invitation to follow or get in touch (at most ${room(lang, 3)}).`,
    "Use only facts from the theme and the shot descriptions: no made-up numbers, dates, places, booth numbers, company or product names, prices or claims.",
  ].join("\n");
}

/**
 * The sharpest of five stills across the kept part of a shot, written to `dest`. A JPEG of a sharp
 * frame is larger than one of a blurred frame of the same scene (more detail to encode), so the
 * largest file wins.
 */
export function bestStill(s: Pick<Shot, "absPath" | "keep">, dest: string): boolean {
  let bestSize = -1;
  let found = false;
  for (const share of [0.15, 0.35, 0.5, 0.65, 0.85]) {
    const tmp = `${dest}.${Math.round(share * 100)}.jpg`;
    if (!extractFrame(s.absPath, s.keep.start + s.keep.length * share, tmp, 1920)) continue;
    const size = statSync(tmp).size;
    if (size > bestSize) {
      bestSize = size;
      renameSync(tmp, dest);
      found = true;
    } else rmSync(tmp, { force: true });
  }
  return found;
}

const cut = (s: unknown, n: number) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, n) : "");

/** Length of the short version recap writes next to the full video. */
export const TEASER_SECONDS = 15;

export const PEOPLE_FILES = ["people.csv", "people.tsv", "people.txt"];

/** One row of a CSV or TSV line, with "quoted, fields". */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"' && !cur.trim()) q = true;
    else if (ch === "," || ch === "\t") (out.push(cur.trim()), (cur = ""));
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** people.csv: file, name, title (title optional), one clip a line; a header line is skipped. */
export function readPeople(text: string): Map<string, { name: string; title?: string }> {
  const out = new Map<string, { name: string; title?: string }>();
  for (const [file, list] of readPeopleAll(text)) out.set(file, list[0]!);
  return out;
}

/** Every person named for each file, in the order of the rows: several rows for one file are the people in it, in the order they first speak. */
export function readPeopleAll(text: string): Map<string, { name: string; title?: string }[]> {
  const out = new Map<string, { name: string; title?: string }[]>();
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const [file, name, ...rest] = cells(raw);
    if (!file || !name || /^(file|filename|文件|文件名)$/i.test(file)) continue;
    const title = rest.join(", ").trim();
    const who = title ? { name: name.slice(0, LIMITS.speakerName), title: title.slice(0, LIMITS.speakerTitle) } : { name: name.slice(0, LIMITS.speakerName) };
    out.set(file, [...(out.get(file) ?? []), who]);
  }
  return out;
}

export async function recapFootage(folder: string, o: RecapOptions): Promise<RecapResult> {
  const log = o.log ?? console.log;
  const theme = o.theme?.trim();
  if (!theme) throw new FootageError('--theme is required: one sentence on what the video is about, e.g. "Highlights from our booth at the robotics expo"');
  const lang = o.language ?? themeLanguage(theme);
  if (!(LANGUAGES as readonly string[]).includes(lang)) throw new FootageError(`unknown language "${lang}". Use ${LANGUAGES.join(", ")}`);
  const dir = path.resolve(folder);
  const file = path.resolve(o.product ?? path.join(dir, "product.json"));
  if (existsSync(file) && !o.force) throw new FootageError(`${file} already exists; use --force to replace it (it is kept as ${path.basename(file)}.recap-backup) or --product to write another file`);
  const engine = footageEngine(o);
  const report = await reviewFootage(dir, { theme, language: lang, engine: o.engine, model: o.model, url: o.url, max: o.max, out: o.out, jobs: o.jobs, prompts: o.prompts, log });
  const chosen = report.chosen.map((id) => report.shots.find((s) => s.id === id)!) as Shot[];
  if (!chosen.length) throw new FootageError(`no shot passed the checks, so there is nothing to make a video from. See ${path.join(o.out ?? path.join(dir, "opm-footage"), "footage-report.md")}`);
  const notes: string[] = [];
  const drafted: string[] = [];

  // The opener's picture (and so the cover): the sharpest of five stills of the best chosen shot.
  const best = [...chosen].sort((a, b) => b.score - a.score)[0]!;
  const out = path.resolve(o.out ?? path.join(dir, "opm-footage"));
  mkdirSync(out, { recursive: true });
  const hero = path.join(out, "hero.jpg");
  if (!bestStill(best, hero)) throw new FootageError(`could not take a still from ${best.source} for the opener`);

  let title = theme.slice(0, 40);
  let tagline = "";
  let closing = "";
  let hashtags: string[] = [];
  if (engine) {
    try {
      const v = (await askJson(copyInstructions(theme, lang, chosen.map((s) => s.ai?.description ?? "")), "Write the text.", [], COPY_SCHEMA, engine)) as Record<string, unknown>;
      title = cut(v.title, 40) || title;
      tagline = cut(v.tagline, LIMITS.tagline);
      closing = cut(v.closing, LIMITS.ctaHeadline);
      hashtags = (Array.isArray(v.hashtags) ? v.hashtags : []).map((h) => cut(h, 40).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 5);
      drafted.push(`title: ${title}`, ...(tagline ? [`tagline: ${tagline}`] : []), ...(closing ? [`closing: ${closing}`] : []), ...(hashtags.length ? [`hashtags: ${hashtags.map((h) => `#${h}`).join(" ")}`] : []));
    } catch (e) {
      if (!(e instanceof FootageError)) throw e;
      notes.push(`the model could not draft the title (${e.message}); the theme is the title`);
    }
  } else notes.push("no model (--engine none / --local): the theme is the title and the shots have no captions; edit product.json to add them");

  const base = path.dirname(file);
  const ctx = { features: [], theme };
  const clips = clipEntries(base, chosen, ctx);
  // speech: the language spoken, so translated versions keep reading it right; and the clip's own sound on
  if (o.speech)
    for (const c of clips) {
      c.speech = lang;
      c.sound = true;
    }
  // Who speaks: people.csv in the footage folder (file, name, title). Names are only ever the user's.
  const peopleFile = PEOPLE_FILES.map((n) => path.join(dir, n)).find((f) => existsSync(f));
  if (peopleFile) {
    const people = readPeopleAll(readFileSync(peopleFile, "utf8"));
    let named = 0;
    for (const c of clips) {
      const f = path.basename(String(c.src));
      const list = people.get(f) ?? people.get(path.basename(f, path.extname(f)));
      if (!list) continue;
      named++;
      const one = (w: { name: string; title?: string }) => (w.title ? { name: w.name, title: w.title } : w.name);
      // Several people in one file: the bar follows whoever talks (opm setup speakers tells them apart).
      if (list.length > 1) c.speakers = list.map(one);
      else c.speaker = one(list[0]!);
    }
    notes.push(`people: ${named} of ${clips.length} clip(s) got a name bar from ${path.basename(peopleFile)}`);
  }
  clips.forEach((c, i) => {
    if (typeof c.caption === "string") drafted.push(`clip ${i + 1}: ${c.caption}`);
  });
  const raw: Record<string, unknown> = {
    name: title,
    ...(tagline ? { tagline } : {}),
    language: lang,
    images: { hero: path.relative(base, hero).split(path.sep).join("/") },
    clips,
    ...(closing ? { cta: { headline: closing } } : {}),
    ...(hashtags.length ? { hashtags } : {}),
  };
  // The brand kit: its logo, colors, fonts and music apply as for any product; its bumpers frame the video,
  // and its closing link stays under the drafted closing line.
  const team = o.brand?.startsWith("@");
  const kitFile = team ? o.brand : o.brand ? path.resolve(o.brand) : [path.join(dir, "brand.json"), path.join(path.dirname(dir), "brand.json")].find((f) => existsSync(f));
  if (o.brand && !team && !existsSync(kitFile!)) throw new FootageError(`${o.brand} not found`);
  if (kitFile) {
    raw.brandKit = team ? o.brand : path.relative(base, kitFile).split(path.sep).join("/");
    try {
      const kit = team ? {} : (JSON.parse(readFileSync(kitFile, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>);
      if (kit.bumpers) raw.bumpers = kit.bumpers;
      if (kit.cta && typeof kit.cta === "object") raw.cta = { ...(kit.cta as Record<string, unknown>), ...(closing ? { headline: closing } : {}) };
      notes.push(`brand: ${raw.brandKit} (logo, colors and fonts from it; edit it once for every video)`);
    } catch {
      notes.push(`brand: could not read ${kitFile}; it is named in product.json, check it with opm validate`);
    }
  }
  leadShots(raw);
  // Narration: a line for the opener, for each clip that does not play its own sound, and the closer.
  if (o.voiceover) {
    const script: Record<string, string | false> = {};
    if (engine) {
      try {
        const v = (await askJson(narrationInstructions(theme, lang, chosen.map((s, i) => ({ what: s.ai?.description ?? "", seconds: s.keep.length, own: clips[i]!.sound === true }))), "Write the narration.", [], NARRATION_SCHEMA, engine)) as { intro?: unknown; clips?: unknown; outro?: unknown };
        const say = (x: unknown) => cut(x, 160);
        if (say(v.intro)) script.intro = say(v.intro);
        (Array.isArray(v.clips) ? v.clips : []).forEach((x, i) => {
          if (i < clips.length && clips[i]!.sound !== true && say(x)) script[`clip-${i + 1}`] = say(x);
        });
        if (say(v.outro)) script.outro = say(v.outro);
        drafted.push(...Object.entries(script).map(([k, x]) => `voiceover ${k}: ${x}`));
      } catch (e) {
        if (!(e instanceof FootageError)) throw e;
        notes.push(`voiceover: the model could not write the narration (${e.message}); the title and captions are read instead`);
      }
    } else notes.push("voiceover: no model, so the narration reads the title, the line under it and the captions; write voiceover.script for more");
    // clips with their own sound are heard, not talked over
    clips.forEach((c, i) => {
      if (c.sound === true) script[`clip-${i + 1}`] = false;
    });
    raw.voiceover = { script };
    notes.push('voiceover: read on this computer when the video is made (opm setup voice for a natural voice); the music goes down under it');
  }
  // A 15 s teaser next to the full video: the strongest shots, in the video's order (opm make builds both).
  if (o.teaser !== false && clips.length >= 3) {
    const best = chosen.map((s, i) => ({ i, score: s.score })).sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.i + 1).sort((a, b) => a - b);
    raw.versions = [{ name: "teaser", duration: TEASER_SECONDS, keepClips: best }];
    notes.push(`teaser: a ${TEASER_SECONDS} s version with clips ${best.join(", ")} (the strongest); opm make builds it next to the full video ("versions" in product.json)`);
  }
  if (raw.bumpers && kitFile) delete raw.bumpers;
  if (existsSync(file)) copyFileSync(file, `${file}.recap-backup`);
  mkdirSync(base, { recursive: true });
  writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
  // Speech written down now, so --to translates it and each language's video has its own subtitles.
  if (o.speech) {
    try {
      const t = writeTranscripts(file);
      notes.push(`speech: ${t.lines} line(s) written down from ${t.clips} clip(s) (${t.model}); check the "transcript" of each clip`);
      if (t.moved.length) notes.push(`speech: ${t.moved.length} clip(s) moved to start and end with whole sentences (${t.moved.join("; ")})`);
    } catch (e) {
      if (!(e instanceof SpeechError)) throw e;
      notes.push(`speech: ${e.message}; the clips are marked "speech" and are read when the video is made`);
    }
  }
  const translated: Language[] = [];
  if (o.to?.length) {
    const want = o.to.filter((l) => l !== lang);
    if (!engine) notes.push(`--to needs a model to translate; no translations written (use opm translate ${path.basename(file)} --to ${want.join(",")} later)`);
    else if (want.length) {
      try {
        const res = await translateProduct(file, want, { engine: o.engine, model: o.model, url: o.url, force: true, log });
        for (const r of res) {
          if (r.skipped) continue;
          translated.push(r.lang);
          if (r.issues.length) notes.push(`${r.lang}: check ${r.issues.join("; ")}`);
        }
      } catch (e) {
        if (!(e instanceof TranslateError)) throw e;
        notes.push(`translation failed (${e.message}); product.json has the ${lang} text only`);
      }
    }
  }
  return { product: file, report, drafted, notes, translated };
}

export interface EachResult {
  folder: string;
  theme: string;
  result?: RecapResult;
  error?: string;
}

/**
 * `opm recap <parent> --each`: one product.json in each sub-folder that holds footage (an event, a
 * visit, a product each), ready for `opm batch <parent>`. The theme of each comes from themes.csv in
 * the parent (folder name, theme; the same format as prompts.csv), else from --theme with {folder}
 * standing for the folder's name, else the folder's name itself. A folder that fails is reported
 * and the rest go on.
 */
export async function recapEach(parent: string, o: Omit<RecapOptions, "theme" | "product"> & { theme?: string }): Promise<EachResult[]> {
  const log = o.log ?? console.log;
  const root = path.resolve(parent);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new FootageError(`${parent} is not a folder`);
  const subs = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "opm-footage")
    .map((d) => d.name)
    .filter((n) => listFootage(path.join(root, n)).length)
    .sort((a, b) => a.localeCompare(b));
  if (!subs.length) throw new FootageError(`no sub-folder of ${root} holds video files; put each event's footage in its own folder`);
  const themesFile = path.join(root, "themes.csv");
  const themes = existsSync(themesFile) ? parsePrompts(readFileSync(themesFile, "utf8")) : new Map<string, string>();
  const out: EachResult[] = [];
  for (const name of subs) {
    const theme = themes.get(name) ?? (o.theme ? o.theme.replace(/\{folder\}/g, name) : name.replace(/[-_]+/g, " "));
    log(`\n== ${name}: ${theme}`);
    try {
      const result = await recapFootage(path.join(root, name), { ...o, theme, out: path.join(root, name, "opm-footage") });
      out.push({ folder: name, theme, result });
    } catch (e) {
      if (!(e instanceof FootageError || e instanceof TranslateError)) throw e;
      log(`✗ ${name}: ${e.message}`);
      out.push({ folder: name, theme, error: e.message });
    }
  }
  return out;
}
