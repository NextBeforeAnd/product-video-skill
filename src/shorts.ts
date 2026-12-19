// One long video, several short ones: each quote or crowd reaction taken from long footage becomes a
// version of its own (a hook, the opener, the clip at its own length, the closer), next to the full
// video, with its own title and description for posting.
import type { Speech } from "./speech.ts";

export interface ShortPlan {
  /** The clip's number in product.json (from 1). */
  clip: number;
  /** A few seconds played before the opener: a clip object, as in "clips". */
  hook?: Record<string, unknown>;
  /** Its own post text (post.txt and opm pack) and the line under the name on its opener. */
  post?: { title?: string; description?: string };
  tagline?: string;
  hashtags?: string[];
}

/** Versions named short-1, short-2...: one per plan. Replaces earlier short-N versions, keeps the rest. */
export function addShortVersions(raw: Record<string, unknown>, plans: (ShortPlan | number)[]): string[] {
  const kept = (Array.isArray(raw.versions) ? raw.versions : []).filter((v) => !(v && typeof v === "object" && /^short-\d+$/.test(String((v as { name?: unknown }).name))));
  const list = plans.map((p) => (typeof p === "number" ? { clip: p } : p));
  const names = list.map((_, i) => `short-${i + 1}`);
  raw.versions = [
    ...kept,
    ...list.map((p, i) => ({
      name: names[i],
      layout: "footage",
      shots: ["intro", "clips", "outro"],
      keepClips: [p.clip],
      ...(p.hook ? { hook: p.hook } : {}),
      ...(p.tagline ? { tagline: p.tagline } : {}),
      ...(p.post && (p.post.title || p.post.description) ? { post: p.post } : {}),
      ...(p.hashtags?.length ? { hashtags: p.hashtags } : {}),
    })),
  ];
  return names;
}

export const SHORTS_NOTE = (names: string[]) =>
  `shorts: ${names.join(", ")}, one video per passage (a hook of its strongest line, opener, the passage, closer), each with its own post text. "opm make product.json --format 9:16" builds them next to the full video; "--versions ${names[0]}" builds one`;

const END = /[.!?。！？…]["'”’)）]?$/u;
/** Longest hook, and the passage must be this much longer than the hook for one (else it would just repeat). */
export const HOOK_MAX = 4.5;

/**
 * The strongest line of a passage, for the hook: the line the audience answered when there was a
 * reaction, otherwise the one with most of the theme's words, then a whole sentence of about 2.5 s.
 * Undefined for a passage of one line, or when no line is 1.2 to 4.5 s long.
 */
export function hookLine(lines: Speech[], terms: string[] = [], answered = false): Speech | undefined {
  if (lines.length < 2) return undefined;
  const ok = lines.filter((l) => l.end - l.start >= 1.2 && l.end - l.start <= HOOK_MAX);
  if (!ok.length) return undefined;
  if (answered && ok.includes(lines[lines.length - 1]!)) return lines[lines.length - 1];
  const score = (l: Speech) => {
    const t = l.text.toLowerCase();
    return terms.filter((w) => t.includes(w)).length * 2 + (END.test(l.text.trim()) ? 1 : 0) - Math.abs(l.end - l.start - 2.5) / 2;
  };
  return ok.reduce((a, b) => (score(b) > score(a) ? b : a));
}

/** A title from the passage itself, without a model: its strongest line, cut at a word to `max` characters. */
export function localTitle(text: string, max = 60): string {
  const t = text.replace(/\s+/g, " ").trim().replace(/[,，、;；:：]$/u, "");
  if ([...t].length <= max) return t;
  const cut = [...t].slice(0, max - 1).join("");
  const sp = cut.lastIndexOf(" ");
  return (sp > max / 2 ? cut.slice(0, sp) : cut) + "…";
}
