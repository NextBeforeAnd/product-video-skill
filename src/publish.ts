// What goes with a video when it is posted: subtitles (SRT and WebVTT) of the text on screen, timed
// to the scenes, and a post text (title, description, hashtags). Everything comes from product.json;
// nothing is made up.
import type { Product } from "./schema.ts";
import type { Scene } from "./plan.ts";

export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** The text a scene shows, as subtitle lines (each a separate cue, shown one after another). */
function sceneLines(p: Product, sc: Scene): string[] {
  const i = sc.index ?? 0;
  switch (sc.shot) {
    case "intro":
      return [[p.name, p.tagline].filter(Boolean).join("\n")];
    case "clips":
      return p.clips[i]?.caption ? [p.clips[i]!.caption!] : [];
    case "gallery":
      return [p.name];
    case "beforeafter":
      return [p.beforeAfter?.caption ?? `${p.labels.before} / ${p.labels.after}`];
    case "variants":
      return [`${p.labels.variants}: ${p.variants.map((v) => v.name).join(", ")}`];
    case "detail":
      return p.details.map((d) => d.caption).filter((c): c is string => Boolean(c));
    case "dimensions": {
      const d = p.dimensions;
      if (!d) return [];
      return [[d.width, d.height, d.depth, d.weight].filter(Boolean).join(" · ")];
    }
    case "compare":
      return p.compare ? [`${p.labels.compare}: ${p.compare.columns.join(", ")}`] : [];
    case "specs":
      return pairs(p.specs.map((s) => `${s.label}: ${s.value}`));
    case "features":
      return p.features;
    case "spotlight":
      return p.features[i] ? [p.features[i]!] : [];
    case "reviews":
      return p.reviews.map((r) => (r.author ? `“${r.text}” (${r.author})` : `“${r.text}”`));
    case "certs":
      return [`${p.labels.certs}: ${p.certs.map((c) => c.name).join(", ")}`];
    case "steps":
      return p.steps.map((s, k) => `${k + 1}. ${s.text}`);
    case "box":
      return [`${p.labels.box}: ${p.box?.items.join(", ") ?? ""}`];
    case "custom": {
      const c = p.customScenes[i];
      return c && Object.keys(c.text).length ? [Object.values(c.text).join("\n")] : [];
    }
    case "outro":
      return [[p.cta?.headline ?? p.brand.name ?? p.name, p.cta?.detail].filter(Boolean).join("\n")];
    default:
      return [];
  }
}

/** Two short lines per cue read better than six cues of one line. */
function pairs(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i += 2) out.push(lines.slice(i, i + 2).join("\n"));
  return out;
}

/** Subtitle cues for the planned scenes: each scene's lines share its time evenly. */
export function buildCues(p: Product, scenes: Scene[]): Cue[] {
  const cues: Cue[] = [];
  let t = 0;
  for (const sc of scenes) {
    const lines = sceneLines(p, sc).filter((l) => l.trim());
    const n = lines.length;
    lines.forEach((text, k) => {
      const start = t + (sc.duration * k) / n;
      const end = t + (sc.duration * (k + 1)) / n;
      // A short gap between cues so players do not run them together.
      cues.push({ start: +start.toFixed(3), end: +Math.max(start + 0.5, end - 0.08).toFixed(3), text });
    });
    t += sc.duration;
  }
  return cues;
}

const two = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");

function stamp(s: number, sep: "," | "."): string {
  const ms = Math.round(s * 1000);
  return `${two(ms / 3600000)}:${two((ms / 60000) % 60)}:${two((ms / 1000) % 60)}${sep}${two(ms % 1000, 3)}`;
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`).join("\n");
}

export function toVtt(cues: Cue[]): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${esc(c.text)}\n`).join("\n")}`;
}

/** Title, description and hashtags to paste when posting the video, from product.json only. */
export function postText(p: Product): string {
  const title = p.post?.title ?? (p.tagline ? `${p.name}: ${p.tagline}` : p.name);
  const lines: string[] = [];
  lines.push(`TITLE`, title.length > 100 ? p.name.slice(0, 100) : title, ``);
  lines.push(`DESCRIPTION`);
  // A short of its own (opm quotes --shorts): its own words, not the product's whole list.
  if (p.post?.description) lines.push(p.post.description);
  else if (p.tagline) lines.push(p.tagline);
  if (!p.post?.description && p.features.length) {
    lines.push(``);
    for (const f of p.features) lines.push(`• ${f}`);
  }
  if (!p.post?.description && p.specs.length) {
    lines.push(``);
    for (const s of p.specs) lines.push(`${s.label}: ${s.value}`);
  }
  if (p.promo) lines.push(``, [p.promo.text, p.promo.detail].filter(Boolean).join(" "));
  if (p.cta) {
    lines.push(``, p.cta.headline);
    if (p.cta.detail) lines.push(p.cta.detail);
    if (p.cta.url) lines.push(p.cta.url);
  }
  const tags = p.hashtags.length ? p.hashtags : p.brand.name ? [p.brand.name.replace(/\s+/g, "")] : [];
  if (tags.length) lines.push(``, `HASHTAGS`, tags.map((t) => `#${t}`).join(" "));
  lines.push(``, `(Written from product.json. Check each platform's title and description limits before posting.)`);
  return lines.join("\n") + "\n";
}

/** The parts of a post, as data, so a distribution pack can fit them to each platform's limits. */
export interface PostData {
  name: string;
  /** A video's own title and description (a short), used instead of name, tagline and the lists. */
  title?: string;
  description?: string;
  tagline?: string;
  brand?: string;
  language: string;
  features: string[];
  specs: { label: string; value: string }[];
  promo?: string;
  cta?: { headline: string; detail?: string; url?: string };
  hashtags: string[];
}

export function postData(p: Product): PostData {
  const tags = p.hashtags.length ? p.hashtags : p.brand.name ? [p.brand.name.replace(/\s+/g, "")] : [];
  return {
    name: p.name,
    ...(p.post?.title ? { title: p.post.title } : {}),
    ...(p.post?.description ? { description: p.post.description } : {}),
    ...(p.tagline ? { tagline: p.tagline } : {}),
    ...(p.brand.name ? { brand: p.brand.name } : {}),
    language: p.language,
    features: [...p.features],
    specs: p.specs.map((s) => ({ label: s.label, value: s.value })),
    ...(p.promo ? { promo: [p.promo.text, p.promo.detail].filter(Boolean).join(" ") } : {}),
    ...(p.cta ? { cta: { headline: p.cta.headline, ...(p.cta.detail ? { detail: p.cta.detail } : {}), ...(p.cta.url ? { url: p.cta.url } : {}) } } : {}),
    hashtags: tags,
  };
}
