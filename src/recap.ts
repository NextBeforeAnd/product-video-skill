// `opm recap <folder> --theme "..."`: a folder of footage and one sentence in, a product.json out.
// The footage is reviewed as `opm footage` does, with the theme as the subject to look for; the model
// drafts the title, the line under it, a caption per shot and the closing line from the theme and
// what it saw. The video is opener, footage, closer, with the full-frame opener and closer. Without a
// model the theme is the title and the shots have no captions.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { askJson, clipEntries, extractFrame, footageEngine, FootageError, leadShots, reviewFootage, type FootageReport, type Shot } from "./footage.ts";
import { LANGUAGES, LIMITS, type Language } from "./schema.ts";

export interface RecapOptions {
  theme: string;
  /** Language of the title and captions; by default Chinese when the theme is written in Chinese, else English. */
  language?: Language;
  /** Where product.json is written (default <folder>/product.json). */
  product?: string;
  /** Replace an existing product.json (kept as product.json.recap-backup). */
  force?: boolean;
  /** Subtitles of what is said in the clips ("speech": true on each). */
  speech?: boolean;
  engine?: string;
  model?: string;
  url?: string;
  max?: number;
  out?: string;
  jobs?: number;
  log?: (s: string) => void;
}

export interface RecapResult {
  product: string;
  report: FootageReport;
  /** Text the model wrote (title, line, captions, closing): check it before posting. */
  drafted: string[];
  notes: string[];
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
  properties: { title: { type: "string" }, tagline: { type: "string" }, closing: { type: "string" } },
  required: ["title", "tagline", "closing"],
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
    "Use only facts from the theme and the shot descriptions: no made-up numbers, dates, places, booth numbers, company or product names, prices or claims.",
  ].join("\n");
}

const cut = (s: unknown, n: number) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, n) : "");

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
  const report = await reviewFootage(dir, { theme, language: lang, engine: o.engine, model: o.model, url: o.url, max: o.max, out: o.out, jobs: o.jobs, log });
  const chosen = report.chosen.map((id) => report.shots.find((s) => s.id === id)!) as Shot[];
  if (!chosen.length) throw new FootageError(`no shot passed the checks, so there is nothing to make a video from. See ${path.join(o.out ?? path.join(dir, "opm-footage"), "footage-report.md")}`);
  const notes: string[] = [];
  const drafted: string[] = [];

  // The opener's picture: the middle of the best chosen shot, full size.
  const best = [...chosen].sort((a, b) => b.score - a.score)[0]!;
  const out = path.resolve(o.out ?? path.join(dir, "opm-footage"));
  mkdirSync(out, { recursive: true });
  const hero = path.join(out, "hero.jpg");
  if (!extractFrame(best.absPath, best.keep.start + best.keep.length / 2, hero, 1920)) throw new FootageError(`could not take a still from ${best.source} for the opener`);

  let title = theme.slice(0, 40);
  let tagline = "";
  let closing = "";
  if (engine) {
    try {
      const v = (await askJson(copyInstructions(theme, lang, chosen.map((s) => s.ai?.description ?? "")), "Write the text.", [], COPY_SCHEMA, engine)) as Record<string, unknown>;
      title = cut(v.title, 40) || title;
      tagline = cut(v.tagline, LIMITS.tagline);
      closing = cut(v.closing, LIMITS.ctaHeadline);
      drafted.push(`title: ${title}`, ...(tagline ? [`tagline: ${tagline}`] : []), ...(closing ? [`closing: ${closing}`] : []));
    } catch (e) {
      if (!(e instanceof FootageError)) throw e;
      notes.push(`the model could not draft the title (${e.message}); the theme is the title`);
    }
  } else notes.push("no model (--engine none / --local): the theme is the title and the shots have no captions; edit product.json to add them");

  const base = path.dirname(file);
  const ctx = { features: [], theme };
  const clips = clipEntries(base, chosen, ctx);
  if (o.speech) for (const c of clips) c.speech = true;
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
  };
  leadShots(raw);
  if (existsSync(file)) copyFileSync(file, `${file}.recap-backup`);
  mkdirSync(base, { recursive: true });
  writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
  return { product: file, report, drafted, notes };
}
