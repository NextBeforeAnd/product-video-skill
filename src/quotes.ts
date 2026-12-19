import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { askJson, footageEngine, FootageError } from "./footage.ts";
import { LIMITS, type Language } from "./schema.ts";
import { addShortVersions, HOOK_MAX, hookLine, localTitle, SHORTS_NOTE, type ShortPlan } from "./shorts.ts";
import { reactionsIn, type Reaction } from "./reactions.ts";
import { transcribe, type Speech } from "./speech.ts";

/**
 * The best things said in long footage (a talk, a panel, an interview at the booth, a live stream):
 * the video is written down on this machine, cut into passages of whole sentences, and the ones
 * that say most about the theme become clips, each with its transcript.
 */

export interface Quote {
  /** Index of the file in the list. */
  file: number;
  /** Seconds in the file. */
  start: number;
  end: number;
  text: string;
  lines: Speech[];
  /** The audience answered it: applause, cheering or laughter starts within 2.5 s of the end. */
  reaction?: boolean;
}

const END = /[.!?。！？…]["'”’)）]?$/u;

/**
 * Passages of whole lines, `min` to `max` seconds long, that start after a pause (or at the first
 * line) and do not run over a long gap. Passages overlap; pick from them.
 */
export function quoteCandidates(lines: Speech[], file = 0, o: { min?: number; max?: number; gap?: number } = {}): Quote[] {
  const min = o.min ?? 4;
  const max = o.max ?? 15;
  const gap = o.gap ?? 1.5;
  const ls = [...lines].sort((a, b) => a.start - b.start);
  const out: Quote[] = [];
  for (let i = 0; i < ls.length; i++) {
    for (let j = i; j < ls.length; j++) {
      if (j > i && ls[j]!.start - ls[j - 1]!.end > gap) break;
      const span = ls[j]!.end - ls[i]!.start;
      if (span > max) break;
      if (span >= min) {
        const part = ls.slice(i, j + 1);
        out.push({ file, start: ls[i]!.start, end: ls[j]!.end, text: part.map((l) => l.text).join(" "), lines: part });
      }
    }
  }
  return out;
}

/** Words of the theme to listen for: words of 3+ letters, and pairs of characters in Chinese, Japanese or Korean. */
export function themeTerms(theme: string): string[] {
  const STOP = new Set(["the", "and", "for", "our", "with", "from", "this", "that", "your", "are", "was", "highlights", "video"]);
  const words = (theme.toLowerCase().match(/[a-z0-9][a-z0-9'-]{2,}/g) ?? []).filter((w) => !STOP.has(w));
  const cjk = (theme.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu) ?? []).flatMap((run) => [...run].slice(0, -1).map((ch, i) => ch + run[i + 1]));
  return [...new Set([...words, ...cjk])];
}

/** Without a model: complete thoughts of about eight seconds, said steadily, that use the theme's words. */
export function scoreQuote(q: Quote, all: Speech[], terms: string[] = []): number {
  const len = q.end - q.start;
  const before = all.filter((l) => l.end <= q.start + 1e-6).at(-1);
  const after = all.find((l) => l.start >= q.end - 1e-6);
  let s = 1 - Math.min(1, Math.abs(len - 8) / 8);
  if (END.test(q.text.trim())) s += 0.6;
  if (!before || q.start - before.end >= 0.5) s += 0.3;
  if (!after || after.start - q.end >= 0.5) s += 0.3;
  const spoken = q.lines.reduce((t, l) => t + l.end - l.start, 0);
  s += 0.4 * Math.min(1, spoken / len);
  const text = q.text.toLowerCase();
  s += Math.min(1.5, 0.5 * terms.filter((t) => text.includes(t)).length);
  if (q.reaction) s += 1;
  return s;
}

/** `n` passages that do not overlap, best first; returned in the order they are said. */
export function pickLocal(cands: Quote[], all: Speech[][], n: number, terms: string[] = []): Quote[] {
  const scored = cands.map((q) => ({ q, s: scoreQuote(q, all[q.file] ?? [], terms) })).sort((a, b) => b.s - a.s);
  const out: Quote[] = [];
  for (const { q } of scored) {
    if (out.length >= n) break;
    if (out.some((p) => p.file === q.file && q.start < p.end + 1 && q.end > p.start - 1)) continue;
    out.push(q);
  }
  return out.sort((a, b) => a.file - b.file || a.start - b.start);
}

/** Mark the passages that a crowd reaction follows (within 2.5 s of the last word). */
export function markReactions(cands: Quote[], reactions: Reaction[][]): void {
  for (const q of cands) if ((reactions[q.file] ?? []).some((r) => r.start >= q.end - 0.5 && r.start <= q.end + 2.5)) q.reaction = true;
}

const PICK_SCHEMA = {
  type: "object",
  properties: { picks: { type: "array", items: { type: "integer" } } },
  required: ["picks"],
  additionalProperties: false,
};

/** Passages for the model: a few per stretch of the footage, so a long talk fits in one request. */
function shortlist(cands: Quote[], all: Speech[][], terms: string[], limit = 80): Quote[] {
  if (cands.length <= limit) return cands;
  return pickLocal(cands, all, limit, terms);
}

export interface QuotesOptions {
  theme: string;
  count?: number;
  language?: Language;
  /** Add the quotes as clips to this product.json. */
  write?: string;
  /** With `write`: also a short video of each quote (versions short-1, short-2...). */
  shorts?: boolean;
  engine?: string;
  model?: string;
  url?: string;
  speechModel?: string;
  log?: (s: string) => void;
}

export interface QuotesResult {
  quotes: (Quote & { src: string })[];
  model?: string;
  notes: string[];
}

function duration(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(String(r.stdout ?? "").trim());
}

export async function pickQuotes(files: string[], o: QuotesOptions): Promise<QuotesResult> {
  const log = o.log ?? console.log;
  const lang = o.language ?? "en";
  const count = Math.max(1, Math.min(LIMITS.clips, Math.floor(o.count ?? 3)));
  const abs = files.map((f) => path.resolve(f));
  for (const f of abs) if (!existsSync(f)) throw new FootageError(`${f} not found`);
  const jobs = abs.map((file) => {
    const length = duration(file);
    if (!(length > 0)) throw new FootageError(`could not read ${file} as a video (ffprobe)`);
    return { file, start: 0, length };
  });
  log(`reading what is said in ${abs.length} file(s) (${Math.round(jobs.reduce((t, j) => t + j.length, 0) / 60)} min) on this machine...`);
  const heard = transcribe(jobs, lang, o.speechModel);
  const all = heard.results;
  const cands = all.flatMap((lines, i) => quoteCandidates(lines, i));
  const notes: string[] = [];
  // What the room answered with applause, cheering or laughter (by sound, no model).
  const heardReactions = abs.map((f) => reactionsIn(f));
  markReactions(cands, heardReactions);
  const answered = cands.filter((q) => q.reaction).length;
  if (answered) notes.push(`${heardReactions.flat().length} crowd reaction(s) heard; passages the audience answered count for more`);
  const terms = themeTerms(o.theme);
  if (!cands.length) throw new FootageError("no passage of whole sentences, 4 to 15 seconds long, was heard; is there speech in the footage, in this language (--lang)?");
  let picked: Quote[] | undefined;
  const engine = footageEngine(o);
  if (engine) {
    const list = shortlist(cands, all, terms);
    try {
      const v = (await askJson(
        [
          "You pick quotes for a short social media video from what people said on camera (a talk, an interview, a live stream).",
          `The video's theme, from the user: ${o.theme}`,
          "Passages marked as answered by the audience landed with the room: prefer them when they fit the theme.",
          `Pick the ${count} passages that say most about the theme, each a complete thought that makes sense on its own, worth hearing; no small talk, greetings or filler. Passages must not overlap in time.`,
          'Answer with JSON only: {"picks": [ids, best first]}.',
        ].join("\n"),
        list.map((q, i) => `${i}. [${q.start.toFixed(1)}-${q.end.toFixed(1)} s] ${q.text}${q.reaction ? " (the audience applauded, cheered or laughed right after)" : ""}`).join("\n"),
        [],
        PICK_SCHEMA,
        engine,
      )) as { picks?: unknown };
      const ids = (Array.isArray(v.picks) ? v.picks : []).filter((x): x is number => Number.isInteger(x) && x >= 0 && x < list.length);
      const out: Quote[] = [];
      for (const id of ids) {
        const q = list[id]!;
        if (out.length >= count || out.some((p) => p.file === q.file && q.start < p.end && q.end > p.start)) continue;
        out.push(q);
      }
      if (out.length) picked = out.sort((a, b) => a.file - b.file || a.start - b.start);
      else notes.push("the model picked no passage; chosen by length and whole sentences instead");
    } catch (e) {
      if (!(e instanceof FootageError)) throw e;
      notes.push(`the model could not pick (${e.message}); chosen by length and whole sentences instead`);
    }
  } else notes.push("no model (--local): passages chosen by length, whole sentences and the theme's words, not by what they mean; listen before posting");
  picked ??= pickLocal(cands, all, count, terms);

  const base = o.write ? path.dirname(path.resolve(o.write)) : undefined;
  const quotes = picked.map((q) => ({ ...q, src: base ? path.relative(base, abs[q.file]!).split(path.sep).join("/") : files[q.file]! }));
  if (o.write) {
    const file = path.resolve(o.write);
    if (!existsSync(file)) throw new FootageError(`${o.write} not found: make one first (opm recap, opm init), then add the quotes to it`);
    const raw = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as Record<string, unknown>;
    const clips = Array.isArray(raw.clips) ? [...raw.clips] : [];
    // Running it again does not add the same passage twice: a quote already there keeps its clip.
    const at = (src: string, start: number) => clips.findIndex((c) => c && typeof c === "object" && (c as { src?: unknown }).src === src && Math.abs(Number((c as { start?: unknown }).start) - start) < 0.5);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    const line = (l: Speech) => ({ start: r2(l.start), end: r2(l.end), text: l.text, ...(l.at ? { at: l.at.map(r2) } : {}), ...(l.who ? { who: l.who } : {}) });
    const numbers: { n: number; q: (typeof quotes)[number] }[] = [];
    let added = 0, full = 0;
    for (const q of quotes) {
      const start = r2(Math.max(0, q.start - 0.2));
      const end = r2(Math.min(jobs[q.file]!.length, q.end + 0.3));
      const had = at(q.src, start);
      if (had >= 0) { numbers.push({ n: had + 1, q }); continue; }
      if (clips.length >= LIMITS.clips) { full++; continue; }
      clips.push({ src: q.src, start, duration: r2(end - start), sound: true, speech: lang, transcript: q.lines.map(line) });
      numbers.push({ n: clips.length, q });
      added++;
    }
    if (full) notes.push(`${full} quote(s) not added: a video takes ${LIMITS.clips} clips; remove some first`);
    raw.clips = clips;
    if (o.shorts && numbers.length) {
      // Each short: a hook of its strongest line, and its own title and description.
      const copy = engine ? await draftCopy(numbers.map((x) => x.q.text), o.theme, lang, engine, notes) : undefined;
      if (!engine) notes.push("shorts: titles are each passage's strongest line (no model); edit \"post\" in each short's version if you like");
      const plans: ShortPlan[] = numbers.map(({ n, q }, k) => {
        const h = hookLine(q.lines, terms, q.reaction);
        const c = copy?.[k];
        const title = c?.title || localTitle((h ?? q.lines[0]!).text);
        return {
          clip: n,
          ...(h ? { hook: { src: q.src, start: r2(Math.max(0, h.start - 0.1)), duration: r2(Math.min(HOOK_MAX, h.end - h.start + 0.3)), sound: true, speech: lang, transcript: [line(h)], cutaways: false } } : {}),
          post: { title, description: c?.description || `“${q.text}”` },
          ...([...title].length <= LIMITS.tagline ? { tagline: title } : {}),
          ...(c?.hashtags?.length ? { hashtags: c.hashtags } : {}),
        };
      });
      notes.push(SHORTS_NOTE(addShortVersions(raw, plans)));
    }
    writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
    notes.push(`added ${added} quote(s) as clips to ${path.basename(file)}, with what is said as their "transcript"`);
  }
  return { quotes, model: heard.model, notes };
}

const COPY_SCHEMA = {
  type: "object",
  properties: {
    shorts: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, description: { type: "string" }, hashtags: { type: "array", items: { type: "string" } } },
        required: ["title", "description", "hashtags"],
        additionalProperties: false,
      },
    },
  },
  required: ["shorts"],
  additionalProperties: false,
};

/**
 * A title, a description and a few hashtags for each short, drafted by the model from the quote
 * alone (and the theme). Undefined, with a note, when the model can't: titles then come from the quotes.
 */
export async function draftCopy(texts: string[], theme: string, lang: Language, engine: NonNullable<ReturnType<typeof footageEngine>>, notes: string[]): Promise<{ title: string; description: string; hashtags: string[] }[] | undefined> {
  try {
    const v = (await askJson(
      [
        "You write the post text for short social media videos, each one a quote from a talk or interview.",
        `The videos' theme, from the user: ${theme}`,
        `For each quote, in the language with code ${lang}: a title of at most 60 characters that makes people stop scrolling, a description of one or two sentences, and 3 to 5 hashtags without #.`,
        "Use only what the quote and the theme say: add no numbers, names, prices or claims that are not in them.",
        'Answer with JSON only: {"shorts": [{"title": "...", "description": "...", "hashtags": ["..."]}]}, one per quote, in order.',
      ].join("\n"),
      texts.map((t, i) => `${i + 1}. ${t}`).join("\n"),
      [],
      COPY_SCHEMA,
      engine,
    )) as { shorts?: { title?: unknown; description?: unknown; hashtags?: unknown }[] };
    const out = (v.shorts ?? []).slice(0, texts.length).map((s) => ({
      title: typeof s.title === "string" ? localTitle(s.title, 100) : "",
      description: typeof s.description === "string" ? s.description.trim().slice(0, 600) : "",
      hashtags: Array.isArray(s.hashtags) ? s.hashtags.filter((h): h is string => typeof h === "string").map((h) => h.replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 5) : [],
    }));
    if (out.length !== texts.length) throw new FootageError("the answer did not have one entry per quote");
    notes.push("shorts: titles, descriptions and hashtags drafted by the model from each quote; read them before posting (\"post\" and \"hashtags\" in each short's version)");
    return out;
  } catch (e) {
    if (!(e instanceof FootageError)) throw e;
    notes.push(`shorts: the model could not draft the post text (${e.message}); titles are each passage's strongest line`);
    return undefined;
  }
}
