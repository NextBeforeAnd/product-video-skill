// Distribution pack: the rendered videos of an output folder, sorted per platform, each with a cover
// at the platform's size, a caption (and title) fitted to its limits, subtitles where the platform
// takes a subtitle file, and one upload sheet per platform. Nothing is uploaded and nothing is
// made up: the text comes from post.json, written from product.json when the project was generated.
import { spawnSync } from "node:child_process";
import { readJson } from "./json.ts";
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
import type { Format } from "./template.ts";
import type { PostData } from "./publish.ts";
import { OpmError } from "./project.ts";

export interface PackPlatform {
  label: string;
  /** Formats the platform takes, best first. */
  formats: Format[];
  /** Longest title, in characters, when the upload form has a separate title. */
  title?: number;
  /** Longest caption or description, in characters (hashtags included). 0: no caption field. */
  caption: number;
  /** Most hashtags to put in the caption. */
  hashtags: number;
  /** Specs in the caption (long descriptions) or not (short social captions). */
  specs: boolean;
  /** Subtitle file the upload form takes. */
  subtitles?: "srt" | "srt+vtt" | "srt-locale" | "vtt";
  /** Cover image size per format, and the largest file the platform takes. */
  cover: Partial<Record<Format, [number, number]>>;
  coverMaxBytes?: number;
  maxSeconds?: number;
  maxBytes?: number;
  /** One line for the upload checklist. */
  note: string;
}

/**
 * What each platform takes, from its own upload pages and help center as of December 2026
 * (YouTube: 100-character titles, 5,000-character descriptions, 1280x720 thumbnails up to 2 MB;
 * Instagram: 2,200-character captions and at most 5 hashtags since December 2025; TikTok:
 * 2,200 characters through its posting API; Facebook: SubRip files named name.ll_CC.srt).
 * LinkedIn: 3,000-character posts. Facebook's 5,000-character caption, Amazon's 60-character
 * title and LinkedIn's 10-minute limit (LinkedIn takes longer from a computer) are chosen here.
 * Platforms change these; check before you rely on a limit.
 */
export const PACK_PLATFORMS: Record<string, PackPlatform> = {
  tiktok: {
    label: "TikTok",
    formats: ["portrait"],
    caption: 2200,
    hashtags: 5,
    specs: false,
    cover: { portrait: [1080, 1920] },
    maxSeconds: 600,
    maxBytes: 4 * 1024 ** 3,
    note: "Upload video.mp4, paste caption.txt, pick the cover frame or upload cover.jpg. TikTok makes its own captions; check them against subtitles in the video.",
  },
  reels: {
    label: "Instagram Reels",
    formats: ["portrait"],
    caption: 2200,
    hashtags: 5,
    specs: false,
    cover: { portrait: [1080, 1920] },
    maxSeconds: 180,
    maxBytes: 4 * 1024 ** 3,
    note: "Upload video.mp4 as a Reel, paste caption.txt (at most 5 hashtags), add cover.jpg as the cover.",
  },
  instagram: {
    label: "Instagram feed",
    formats: ["feed", "square"],
    caption: 2200,
    hashtags: 5,
    specs: false,
    cover: { feed: [1080, 1350], square: [1080, 1080] },
    maxSeconds: 180,
    maxBytes: 4 * 1024 ** 3,
    note: "Post video.mp4 to the feed, paste caption.txt (at most 5 hashtags), add cover.jpg as the cover.",
  },
  shorts: {
    label: "YouTube Shorts",
    formats: ["portrait", "square"],
    title: 100,
    caption: 5000,
    hashtags: 8,
    specs: true,
    subtitles: "srt+vtt",
    cover: { portrait: [1080, 1920], square: [1080, 1080] },
    coverMaxBytes: 2 * 1024 ** 2,
    maxSeconds: 180,
    note: "Upload video.mp4, paste title.txt and caption.txt, add subtitles.srt under Subtitles.",
  },
  youtube: {
    label: "YouTube",
    formats: ["landscape"],
    title: 100,
    caption: 5000,
    hashtags: 8,
    specs: true,
    subtitles: "srt+vtt",
    cover: { landscape: [1280, 720] },
    coverMaxBytes: 2 * 1024 ** 2,
    note: "Upload video.mp4, paste title.txt and caption.txt, upload cover.jpg as the thumbnail and subtitles.srt under Subtitles.",
  },
  facebook: {
    label: "Facebook",
    formats: ["feed", "square", "portrait"],
    caption: 5000,
    hashtags: 5,
    specs: true,
    subtitles: "srt-locale",
    cover: { feed: [1080, 1350], square: [1080, 1080], portrait: [1080, 1920] },
    maxSeconds: 90,
    maxBytes: 4 * 1024 ** 3,
    note: "Upload video.mp4, paste caption.txt, upload the .srt file (its name tells Facebook the language), add cover.jpg as the thumbnail. Reels: 3-90 s.",
  },
  linkedin: {
    label: "LinkedIn",
    formats: ["landscape", "square", "feed", "portrait"],
    caption: 3000,
    hashtags: 5,
    specs: true,
    subtitles: "srt",
    cover: { landscape: [1920, 1080], square: [1080, 1080], feed: [1080, 1350], portrait: [1080, 1920] },
    maxSeconds: 600,
    maxBytes: 5 * 1024 ** 3,
    note: "Post video.mp4 from your page or profile, paste caption.txt, add subtitles.srt as captions and cover.jpg as the thumbnail. B2B posts read best with the first two lines saying what it is.",
  },
  amazon: {
    label: "Amazon listing",
    formats: ["landscape", "square"],
    title: 60,
    caption: 0,
    hashtags: 0,
    specs: false,
    cover: { landscape: [1920, 1080], square: [1080, 1080] },
    maxBytes: 5 * 1024 ** 3,
    note: "Upload video.mp4 in Seller Central (Catalog > Upload images & video), use title.txt as the video title and cover.jpg as the thumbnail. Amazon reviews each video before it goes live.",
  },
  shop: {
    label: "Your own shop",
    formats: ["landscape", "square", "feed", "portrait"],
    title: 120,
    caption: 5000,
    hashtags: 0,
    specs: true,
    subtitles: "vtt",
    cover: { landscape: [1920, 1080], square: [1080, 1080], feed: [1080, 1350], portrait: [1080, 1920] },
    note: "Put video.mp4 on the product page with cover.jpg as the poster and subtitles.vtt as a <track>. caption.txt is a product description you can use.",
  },
};

export const PACK_PLATFORM_IDS = Object.keys(PACK_PLATFORMS);

/** Locale suffix Facebook reads from a subtitle file name (name.en_US.srt). */
const FB_LOCALE: Record<string, string> = { en: "en_US", "zh-CN": "zh_CN", "zh-TW": "zh_TW", ja: "ja_JP", ko: "ko_KR", es: "es_ES", fr: "fr_FR", de: "de_DE", pt: "pt_BR", ru: "ru_RU", ar: "ar_AR" };

const chars = (s: string) => [...s].length;

function clip(s: string, max: number): string {
  const a = [...s];
  if (a.length <= max) return s;
  const cut = a.slice(0, Math.max(1, max - 1)).join("");
  const at = cut.search(/\s\S*$/);
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, "") + "…";
}

/** A hashtag as platforms read it: letters, digits and underscores only. */
export function hashtag(t: string): string {
  return t.replace(/^#/, "").normalize("NFC").replace(/[^\p{L}\p{N}_]+/gu, "");
}

export interface PlatformText {
  title?: string;
  caption: string;
  hashtags: string[];
  notes: string[];
}

/** Title and caption for one platform, cut to its limits: specs go first, then selling points from the end. */
export function platformText(post: PostData, id: string): PlatformText {
  const pf = PACK_PLATFORMS[id];
  if (!pf) throw new OpmError(`unknown platform "${id}". Use ${PACK_PLATFORM_IDS.join(", ")}`);
  const notes: string[] = [];
  const out: PlatformText = { caption: "", hashtags: [], notes };
  if (pf.title) {
    const full = post.title ?? (post.tagline ? `${post.name}: ${post.tagline}` : post.name);
    out.title = chars(full) <= pf.title ? full : clip(post.title ?? post.name, pf.title);
    if (out.title !== full) notes.push(`title shortened to ${pf.title} characters`);
  }
  if (pf.caption === 0) return out;
  const tags = [...new Set(post.hashtags.map(hashtag).filter(Boolean))];
  out.hashtags = tags.slice(0, pf.hashtags);
  if (pf.hashtags > 0 && tags.length > out.hashtags.length) notes.push(`${tags.length - out.hashtags.length} hashtag(s) left out: ${pf.label} takes at most ${pf.hashtags}`);
  // A short with its own words leaves the product's lists out.
  let features = post.description ? [] : [...post.features];
  let specs = pf.specs && !post.description ? [...post.specs] : [];
  const build = () => {
    const blocks: string[] = [];
    // Where there is no title field the first line does that job.
    if (post.description) {
      if (!pf.title) blocks.push(post.title ?? post.name);
      blocks.push(post.description);
    } else if (pf.title) {
      if (post.tagline && !out.title?.includes(post.tagline)) blocks.push(post.tagline);
    } else blocks.push(post.tagline ? `${post.name}: ${post.tagline}` : post.name);
    if (features.length) blocks.push(features.map((f) => `• ${f}`).join("\n"));
    if (specs.length) blocks.push(specs.map((s) => `${s.label}: ${s.value}`).join("\n"));
    if (post.promo) blocks.push(post.promo);
    if (post.cta) blocks.push([post.cta.headline, post.cta.detail, post.cta.url].filter(Boolean).join("\n"));
    if (out.hashtags.length) blocks.push(out.hashtags.map((t) => `#${t}`).join(" "));
    return blocks.join("\n\n");
  };
  let text = build();
  while (chars(text) > pf.caption && specs.length) {
    specs.pop();
    text = build();
  }
  while (chars(text) > pf.caption && features.length) {
    features.pop();
    text = build();
  }
  if (!post.description && specs.length < (pf.specs ? post.specs.length : 0)) notes.push(`${post.specs.length - specs.length} spec line(s) left out to fit ${pf.caption} characters`);
  if (!post.description && features.length < post.features.length) notes.push(`${post.features.length - features.length} selling point(s) left out to fit ${pf.caption} characters`);
  if (chars(text) > pf.caption) {
    text = clip(text, pf.caption);
    notes.push(`caption cut to ${pf.caption} characters`);
  }
  out.caption = text;
  return out;
}

interface Rendered {
  mp4: string;
  project: string;
  /** Path of the MP4 relative to the folder, without .mp4: the item's name in the pack. */
  rel: string;
  format: Format;
  language: string;
  version: string;
  name: string;
  coverAt: number;
  post?: PostData;
}

/** Every MP4 in the folder that has its generated project next to it (X.mp4 and X/meta.json). */
export function findRendered(folder: string): Rendered[] {
  const root = path.resolve(folder);
  const out: Rendered[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "pack" && dir === root) continue;
        if (e.name.startsWith(".") || e.name === "node_modules") continue;
        walk(abs);
      } else if (/\.mp4$/i.test(e.name)) {
        const project = abs.replace(/\.mp4$/i, "");
        const meta = path.join(project, "meta.json");
        if (!existsSync(meta)) continue;
        const m = readJson(meta) as { name: string; format: Format; language?: string; version?: string; coverAt?: number };
        const postFile = path.join(project, "post.json");
        out.push({
          mp4: abs,
          project,
          rel: path.relative(root, project).split(path.sep).join("/"),
          format: m.format,
          language: m.language ?? "en",
          version: m.version ?? "main",
          name: m.name,
          coverAt: m.coverAt ?? 2.5,
          post: existsSync(postFile) ? (readJson(postFile) as PostData) : undefined,
        });
      }
    }
  };
  if (!existsSync(root)) throw new OpmError(`${root} not found`);
  walk(root);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

/** Cover JPEG at the platform's size: the video's cover (or a frame at the cover moment), cropped to fill. */
function writeCover(r: Rendered, size: [number, number], maxBytes: number | undefined, out: string, seconds: number) {
  const png = `${r.project}-cover.png`;
  const [w, h] = size;
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
  for (const q of [2, 4, 6, 9, 13]) {
    const args = existsSync(png) ? ["-v", "error", "-y", "-i", png, "-vf", vf, "-q:v", String(q), out] : ["-v", "error", "-y", "-ss", String(Number.isFinite(seconds) && r.coverAt >= seconds ? seconds / 2 : r.coverAt), "-i", r.mp4, "-frames:v", "1", "-vf", vf, "-q:v", String(q), out];
    const p = spawnSync("ffmpeg", args, { encoding: "utf8" });
    if (p.status !== 0 || !existsSync(out)) throw new OpmError(`could not write ${out}: ${(p.stderr || p.error?.message || "no frame").trim()}`);
    if (!maxBytes || statSync(out).size <= maxBytes) return;
  }
}

function duration(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" });
  return r.status === 0 ? Number(r.stdout.trim()) : NaN;
}

function placeVideo(from: string, to: string) {
  rmSync(to, { force: true });
  try {
    linkSync(from, to);
  } catch {
    copyFileSync(from, to);
  }
}

const csv = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export interface PackOptions {
  platforms?: string[];
  /** Folder for the pack (default <folder>/pack). */
  outDir?: string;
  /** Also write <platform>.zip next to each platform folder. */
  zip?: boolean;
  log?: (s: string) => void;
}

export interface PackItem {
  platform: string;
  item: string;
  dir: string;
  files: string[];
  title?: string;
  caption: string;
  hashtags: string[];
  warnings: string[];
}

export interface PackResult {
  dir: string;
  items: PackItem[];
  /** Platforms with no video in a format they take. */
  missing: { platform: string; formats: Format[] }[];
  zips: string[];
}

/** Sort an output folder's videos into a pack per platform. */
export function buildPack(folder: string, opts: PackOptions = {}): PackResult {
  const log = opts.log ?? (() => {});
  const root = path.resolve(folder);
  const rendered = findRendered(root);
  if (rendered.length === 0) throw new OpmError(`no rendered videos in ${root}: expected <name>.mp4 next to its project folder (opm make, batch or watch write those)`);
  const platforms = opts.platforms?.length ? opts.platforms : PACK_PLATFORM_IDS.filter((id) => rendered.some((r) => PACK_PLATFORMS[id]!.formats.includes(r.format)));
  for (const p of platforms) if (!PACK_PLATFORMS[p]) throw new OpmError(`unknown platform "${p}". Use ${PACK_PLATFORM_IDS.join(", ")}`);
  const dir = path.resolve(opts.outDir ?? path.join(root, "pack"));
  mkdirSync(dir, { recursive: true });
  const items: PackItem[] = [];
  const missing: PackResult["missing"] = [];
  const zips: string[] = [];
  for (const id of platforms) {
    const pf = PACK_PLATFORMS[id]!;
    // One video per product, language and version: the platform's preferred format.
    const groups = new Map<string, Rendered[]>();
    for (const r of rendered) {
      if (!pf.formats.includes(r.format)) continue;
      const key = r.rel.replace(/(^|\/)(landscape|portrait|square|feed)$/, "");
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    if (groups.size === 0) {
      missing.push({ platform: id, formats: pf.formats });
      log(`– ${pf.label}: no video in ${pf.formats.join(" or ")}; render with --format ${pf.formats[0]} to include it`);
      continue;
    }
    const pdir = path.join(dir, id);
    rmSync(pdir, { recursive: true, force: true });
    mkdirSync(pdir, { recursive: true });
    const rows: string[][] = [["item", "product", "language", "version", "format", "video", "cover", "subtitles", "title", "caption", "hashtags", "warnings"]];
    for (const [key, list] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const r = [...list].sort((a, b) => pf.formats.indexOf(a.format) - pf.formats.indexOf(b.format))[0]!;
      // A single product's output folder holds only <format>.mp4: name it after the folder.
      const name = (key || path.basename(root)).replace(/\//g, "-");
      const idir = path.join(pdir, name);
      mkdirSync(idir, { recursive: true });
      const warnings: string[] = [];
      const files: string[] = [];
      const video = path.join(idir, "video.mp4");
      placeVideo(r.mp4, video);
      files.push(video);
      const size = statSync(r.mp4).size;
      const secs = duration(r.mp4);
      if (pf.maxBytes && size > pf.maxBytes) warnings.push(`${(size / 1024 ** 3).toFixed(2)} GB is over ${pf.label}'s upload limit`);
      if (pf.maxSeconds && secs > pf.maxSeconds + 0.05) warnings.push(`${secs.toFixed(1)} s is over ${pf.label}'s ${pf.maxSeconds} s`);
      const cover = path.join(idir, "cover.jpg");
      writeCover(r, pf.cover[r.format] ?? pf.cover[pf.formats[0]!]!, pf.coverMaxBytes, cover, secs);
      files.push(cover);
      if (pf.coverMaxBytes && statSync(cover).size > pf.coverMaxBytes) warnings.push(`cover.jpg is over ${pf.coverMaxBytes / 1024 ** 2} MB`);
      const subs: string[] = [];
      const srt = path.join(r.project, "captions.srt");
      const vtt = path.join(r.project, "captions.vtt");
      if (pf.subtitles && existsSync(srt)) {
        if (pf.subtitles === "srt-locale") subs.push(path.join(idir, `video.${FB_LOCALE[r.language] ?? "en_US"}.srt`));
        if (pf.subtitles === "srt" || pf.subtitles === "srt+vtt") subs.push(path.join(idir, "subtitles.srt"));
        for (const s of subs) copyFileSync(srt, s);
        if ((pf.subtitles === "vtt" || pf.subtitles === "srt+vtt") && existsSync(vtt)) {
          const v = path.join(idir, "subtitles.vtt");
          copyFileSync(vtt, v);
          subs.push(v);
        }
        files.push(...subs);
      }
      let text: PlatformText = { caption: "", hashtags: [], notes: [] };
      if (r.post) {
        text = platformText(r.post, id);
        warnings.push(...text.notes);
        if (text.title !== undefined) {
          writeFileSync(path.join(idir, "title.txt"), text.title + "\n");
          files.push(path.join(idir, "title.txt"));
        }
        if (text.caption) {
          writeFileSync(path.join(idir, "caption.txt"), text.caption + "\n");
          files.push(path.join(idir, "caption.txt"));
        }
      } else warnings.push("no post.json in the project (made before 0.7): run opm generate --force again for the caption");
      const upload = {
        platform: id,
        label: pf.label,
        product: r.name,
        language: r.language,
        version: r.version,
        format: r.format,
        seconds: +secs.toFixed(2),
        bytes: size,
        source: path.relative(dir, r.mp4).split(path.sep).join("/"),
        ...(text.title !== undefined ? { title: text.title } : {}),
        caption: text.caption,
        hashtags: text.hashtags,
        files: files.map((f) => path.basename(f)),
        steps: pf.note,
        warnings,
      };
      writeFileSync(path.join(idir, "upload.json"), JSON.stringify(upload, null, 2) + "\n");
      files.push(path.join(idir, "upload.json"));
      rows.push([name, r.name, r.language, r.version, r.format, `${name}/video.mp4`, `${name}/cover.jpg`, subs.map((s) => `${name}/${path.basename(s)}`).join(" "), text.title ?? "", text.caption, text.hashtags.map((t) => `#${t}`).join(" "), warnings.join("; ")]);
      items.push({ platform: id, item: name, dir: idir, files, ...(text.title !== undefined ? { title: text.title } : {}), caption: text.caption, hashtags: text.hashtags, warnings });
      const shown = path.relative(process.cwd(), idir);
      log(`✓ ${pf.label}: ${shown && !shown.startsWith("..") ? shown : idir}${warnings.length ? `  (${warnings.length} note(s))` : ""}`);
    }
    // A BOM so spreadsheet apps open the sheet as UTF-8.
    writeFileSync(path.join(pdir, "uploads.csv"), "﻿" + rows.map((row) => row.map(csv).join(",")).join("\r\n") + "\r\n");
    if (opts.zip) {
      const entries: Record<string, Uint8Array> = {};
      const add = (d: string, prefix: string) => {
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const abs = path.join(d, e.name);
          if (e.isDirectory()) add(abs, `${prefix}${e.name}/`);
          // Videos are compressed already: store them as they are.
          else entries[`${prefix}${e.name}`] = readFileSync(abs);
        }
      };
      add(pdir, `${id}/`);
      const zfile = path.join(dir, `${id}.zip`);
      writeFileSync(zfile, zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, [v, { level: /\.mp4$/i.test(k) ? 0 : 6 }]]))));
      zips.push(zfile);
      log(`✓ ${zfile}`);
    }
  }
  const md = [
    `# Distribution pack`,
    ``,
    `Made from \`${root}\` by \`opm pack\`. Nothing has been uploaded. Each folder holds one video with its cover, text and subtitles, sized for that platform. Limits are as of December 2026; check the platform before you post.`,
    ``,
    ...platforms.flatMap((id) => {
      const pf = PACK_PLATFORMS[id]!;
      const mine = items.filter((i) => i.platform === id);
      if (!mine.length) return [`## ${pf.label}`, ``, `No video in ${pf.formats.join(" or ")}.`, ``];
      return [
        `## ${pf.label} (\`${id}/\`)`,
        ``,
        pf.note,
        ``,
        ...mine.map((i) => `- [ ] \`${id}/${i.item}/\`${i.warnings.length ? `: ${i.warnings.join("; ")}` : ""}`),
        ``,
      ];
    }),
  ].join("\n");
  writeFileSync(path.join(dir, "README.md"), md);
  writeFileSync(path.join(dir, "pack.json"), JSON.stringify({ source: root, platforms, items: items.map((i) => ({ ...i, dir: path.relative(dir, i.dir).split(path.sep).join("/"), files: i.files.map((f) => path.relative(dir, f).split(path.sep).join("/")) })), missing }, null, 2) + "\n");
  return { dir, items, missing, zips };
}
