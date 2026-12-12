import { existsSync, readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import path from "node:path";
import { SHOT_IDS, type ShotId } from "./shots.ts";
import { contrast } from "./color.ts";
import { STYLES, STYLE_IDS, type StyleId } from "./styles.ts";

/** Limits that keep every text field inside its layout box at the minimum font size. */
export const LIMITS = {
  name: 90,
  sku: 40,
  tagline: 110,
  brandName: 40,
  feature: 90,
  features: 4,
  specLabel: 28,
  specValue: 48,
  specs: 6,
  details: 2,
  gallery: 4,
  detailCaption: 70,
  ctaHeadline: 60,
  ctaDetail: 80,
} as const;

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".svg"] as const;

export interface BrandColors {
  primary: string;
  accent: string;
  background: string;
  text: string;
}

export interface ResolvedImage {
  /** Path exactly as written in product.json. */
  input: string;
  /** Absolute path on disk. */
  absPath: string;
}

export interface DetailImage extends ResolvedImage {
  caption?: string;
}

export const LANGUAGES = ["en", "zh-CN", "zh-TW", "ja", "ko", "es", "fr", "de", "pt", "ru", "ar"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Languages written right to left. */
export const RTL_LANGUAGES: readonly Language[] = ["ar"];

export const AUDIO_EXTENSIONS = [".mp3", ".m4a", ".aac", ".wav", ".ogg"] as const;

/** Background music. Times are in seconds. */
export interface Music extends ResolvedImage {
  volume: number;
  /** Where in the file to start playing. */
  start: number;
  fadeIn: number;
  fadeOut: number;
}

export const MIN_DURATION = 8;
export const MAX_DURATION = 120;

export interface Labels {
  sku: string;
  closeUp: string;
  specs: string;
  features: string;
  gallery: string;
}

export const DEFAULT_LABELS: Record<Language, Labels> = {
  en: { sku: "SKU", closeUp: "Close-up", specs: "Specifications", features: "Key features", gallery: "Every angle" },
  "zh-CN": { sku: "型号", closeUp: "细节特写", specs: "规格参数", features: "产品卖点", gallery: "多角度展示" },
  "zh-TW": { sku: "型號", closeUp: "細節特寫", specs: "規格參數", features: "產品賣點", gallery: "多角度展示" },
  ja: { sku: "型番", closeUp: "ディテール", specs: "仕様", features: "主な特長", gallery: "あらゆる角度から" },
  ko: { sku: "모델명", closeUp: "디테일", specs: "사양", features: "주요 특징", gallery: "다양한 각도" },
  es: { sku: "Modelo", closeUp: "En detalle", specs: "Especificaciones", features: "Ventajas clave", gallery: "Desde cada ángulo" },
  fr: { sku: "Réf.", closeUp: "En détail", specs: "Fiche technique", features: "Points forts", gallery: "Sous tous les angles" },
  de: { sku: "Art.-Nr.", closeUp: "Im Detail", specs: "Technische Daten", features: "Vorteile", gallery: "Aus jedem Winkel" },
  pt: { sku: "Ref.", closeUp: "Em detalhe", specs: "Especificações", features: "Destaques", gallery: "De todos os ângulos" },
  ru: { sku: "Артикул", closeUp: "Детали", specs: "Характеристики", features: "Преимущества", gallery: "Со всех сторон" },
  ar: { sku: "رقم الطراز", closeUp: "عن قرب", specs: "المواصفات", features: "أبرز المزايا", gallery: "من كل الزوايا" },
};

const LABEL_MAX = 24;

/**
 * On-screen width of a string in "Latin character" units: CJK and other full-width
 * characters count as 2, so the same limit holds for English and Chinese text.
 */
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/u.test(ch) ? 2 : 1;
  return w;
}

export interface Spec {
  label: string;
  value: string;
}

/** A validated product. Optional fields are absent (never invented) when the input omits them. */
export interface Product {
  name: string;
  sku?: string;
  tagline?: string;
  brand: {
    name?: string;
    logo?: ResolvedImage;
    colors: BrandColors;
  };
  hero: ResolvedImage;
  gallery: ResolvedImage[];
  details: DetailImage[];
  features: string[];
  specs: Spec[];
  cta?: { headline: string; detail?: string };
  shots?: ShotId[];
  language: Language;
  labels: Labels;
  style: StyleId;
  /** Target video length in seconds; absent keeps the default length of each shot. */
  duration?: number;
  music?: Music;
  /** Directory that relative paths were resolved against. */
  baseDir: string;
}

export interface Issue {
  path: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  product?: Product;
  errors: Issue[];
  warnings: Issue[];
}

export const DEFAULT_COLORS: BrandColors = {
  primary: "#1F3A5F",
  accent: "#E07A2E",
  background: "#F5F3EE",
  text: "#16181D",
};

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const KNOWN_TOP = new Set([
  "$schema",
  "name",
  "sku",
  "tagline",
  "brand",
  "images",
  "features",
  "specs",
  "cta",
  "shots",
  "language",
  "labels",
  "style",
  "duration",
  "music",
  "brandKit",
]);

/** Fields a brand kit (brand.json) may set for every product that uses it. */
const KIT_FIELDS = ["brand", "style", "language", "labels", "music", "duration", "cta", "shots"];

/**
 * Merge a brand kit into a product: the kit gives defaults, the product wins. `brand` and
 * `brand.colors` merge key by key. Paths in the kit are resolved against the kit's own folder.
 */
function applyKit(ctx: Ctx, raw: Record<string, unknown>, kitFile: string, where: string): Record<string, unknown> {
  const abs = path.resolve(ctx.baseDir, kitFile);
  if (!existsSync(abs)) {
    ctx.err(where, `brand kit not found: "${kitFile}" (looked for ${abs})`);
    return raw;
  }
  let kit: unknown;
  try {
    kit = JSON.parse(readFileSync(abs, "utf8"));
  } catch (e) {
    ctx.err(where, `${abs} is not valid JSON: ${(e as Error).message}`);
    return raw;
  }
  if (!isObject(kit)) {
    ctx.err(where, `${abs} must contain a JSON object`);
    return raw;
  }
  const kitDir = path.dirname(abs);
  const absPath = (v: unknown) => (typeof v === "string" && v.trim() && !/^[a-z]+:\/\//i.test(v) ? path.resolve(kitDir, v.trim()) : v);
  for (const key of Object.keys(kit)) {
    if (key !== "$schema" && !KIT_FIELDS.includes(key)) ctx.warn(`${where}.${key}`, `not a brand kit field, ignored. Kit fields: ${KIT_FIELDS.join(", ")}`);
  }
  const out: Record<string, unknown> = { ...raw };
  for (const key of KIT_FIELDS) {
    if (kit[key] === undefined) continue;
    let v: unknown = kit[key];
    if (key === "brand" && isObject(v)) v = { ...v, ...(v.logo !== undefined ? { logo: absPath(v.logo) } : {}) };
    if (key === "music") v = isObject(v) ? { ...v, src: absPath(v.src) } : absPath(v);
    if (key === "brand" && isObject(v) && isObject(raw.brand)) {
      const colors = isObject(v.colors) || isObject(raw.brand.colors) ? { ...(isObject(v.colors) ? v.colors : {}), ...(isObject(raw.brand.colors) ? raw.brand.colors : {}) } : undefined;
      out.brand = { ...v, ...raw.brand, ...(colors ? { colors } : {}) };
    } else if (raw[key] === undefined || raw[key] === null) {
      out[key] = v;
    }
  }
  return out;
}

class Ctx {
  errors: Issue[] = [];
  warnings: Issue[] = [];
  readonly baseDir: string;
  constructor(baseDir: string) {
    this.baseDir = baseDir;
  }
  err(p: string, message: string) {
    this.errors.push({ path: p, message });
  }
  warn(p: string, message: string) {
    this.warnings.push({ path: p, message });
  }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Returns a trimmed string, or undefined when the field is missing/empty. Reports wrong types. */
function optString(ctx: Ctx, obj: Record<string, unknown>, key: string, p: string, max: number): string | undefined {
  const v = obj[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") {
    ctx.err(p, `must be a string, got ${typeof v}`);
    return undefined;
  }
  const s = v.replace(/\s+/g, " ").trim();
  if (s === "") return undefined;
  const w = textWidth(s);
  if (w > max) {
    ctx.err(
      p,
      w === s.length
        ? `is ${s.length} characters; the limit is ${max} so it fits on screen. Shorten it.`
        : `is too long to fit on screen (${w} width units, Chinese, Japanese and Korean characters count as 2; the limit is ${max}). Shorten it.`,
    );
  }
  return s;
}

function detectImageType(abs: string): string | undefined {
  const buf = Buffer.alloc(32);
  const fd = openSync(abs, "r");
  try {
    readSync(fd, buf, 0, 32, 0);
  } finally {
    closeSync(fd);
  }
  if (buf[0] === 0x89 && buf.toString("ascii", 1, 4) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  const head = readFileSync(abs, { encoding: "utf8" }).slice(0, 1024).trimStart();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg";
  return undefined;
}

/** Pixel size of a PNG, JPEG or WebP file, read from its header. Undefined for SVG or unknown layouts. */
export function imageSize(abs: string): { width: number; height: number } | undefined {
  const b = readFileSync(abs);
  if (b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG") return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1]!;
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
    return undefined;
  }
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = b.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  }
  return undefined;
}

/** Smallest sensible size (shorter side, px) per image role before the video looks soft at 1080p. */
const MIN_SIDE: Record<string, number> = { hero: 800, gallery: 800, details: 600, logo: 120 };

function checkSize(ctx: Ctx, img: ResolvedImage, p: string, role: keyof typeof MIN_SIDE) {
  const size = imageSize(img.absPath);
  if (!size) return;
  const side = Math.min(size.width, size.height);
  if (side < MIN_SIDE[role]!) {
    ctx.warn(p, `"${img.input}" is ${size.width}x${size.height}px; at least ${MIN_SIDE[role]}px on the shorter side looks sharp at 1080p`);
  }
}

function resolveFile(ctx: Ctx, raw: unknown, p: string, exts: readonly string[], kind: string): ResolvedImage | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") {
    ctx.err(p, `must be a file path string, got ${typeof raw}`);
    return undefined;
  }
  const input = raw.trim();
  if (/^[a-z]+:\/\//i.test(input)) {
    ctx.err(p, `"${input}" is a URL. Download the file into your assets folder and use a local path.`);
    return undefined;
  }
  const absPath = path.resolve(ctx.baseDir, input);
  if (!existsSync(absPath)) {
    ctx.err(p, `file not found: "${input}" (looked for ${absPath})`);
    return undefined;
  }
  if (!statSync(absPath).isFile()) {
    ctx.err(p, `"${input}" is not a file (${absPath})`);
    return undefined;
  }
  const ext = path.extname(absPath).toLowerCase();
  if (!exts.includes(ext)) {
    ctx.err(p, `"${input}" has unsupported ${kind} extension "${ext}". Use one of ${exts.join(", ")}`);
    return undefined;
  }
  return { input, absPath };
}

function resolveImage(ctx: Ctx, raw: unknown, p: string, role?: keyof typeof MIN_SIDE): ResolvedImage | undefined {
  const file = resolveFile(ctx, raw, p, IMAGE_EXTENSIONS, "image");
  if (!file) return undefined;
  const { input, absPath } = file;
  const kind = detectImageType(absPath);
  if (!kind) {
    ctx.err(p, `"${input}" does not look like a PNG, JPEG, WebP or SVG image (${absPath})`);
    return undefined;
  }
  const img = { input, absPath };
  if (role) checkSize(ctx, img, p, role);
  return img;
}

function parseColors(ctx: Ctx, raw: unknown, base: BrandColors, style: StyleId): BrandColors {
  const colors = { ...base };
  if (raw === undefined || raw === null) {
    ctx.warn("brand.colors", `not set; using the ${style} style palette`);
    return colors;
  }
  if (!isObject(raw)) {
    ctx.err("brand.colors", "must be an object like {\"primary\": \"#1F3A5F\"}");
    return colors;
  }
  for (const key of Object.keys(raw)) {
    if (!(key in DEFAULT_COLORS)) ctx.warn(`brand.colors.${key}`, "unknown color key, ignored");
  }
  for (const key of Object.keys(DEFAULT_COLORS) as (keyof BrandColors)[]) {
    const v = raw[key];
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" || !HEX.test(v.trim())) {
      ctx.err(`brand.colors.${key}`, `must be a hex color like "#1F3A5F", got ${JSON.stringify(v)}`);
      continue;
    }
    colors[key] = normalizeHex(v.trim());
  }
  return colors;
}

export function normalizeHex(hex: string): string {
  if (hex.length === 4) {
    return ("#" + hex.slice(1).split("").map((c) => c + c).join("")).toUpperCase();
  }
  return hex.toUpperCase();
}

/** Validate an already-parsed product object. `baseDir` is where relative asset paths are resolved. */
export function validateProduct(rawInput: unknown, baseDir: string, opts: { defaultKit?: string } = {}): ValidationResult {
  const ctx = new Ctx(path.resolve(baseDir));
  if (!isObject(rawInput)) {
    ctx.err("$", "product.json must contain a JSON object");
    return { ok: false, errors: ctx.errors, warnings: ctx.warnings };
  }
  let raw = rawInput;
  if (raw.brandKit !== undefined && raw.brandKit !== null) {
    if (typeof raw.brandKit !== "string") ctx.err("brandKit", "must be a path to a brand.json file");
    else raw = applyKit(ctx, raw, raw.brandKit, "brandKit");
  } else if (opts.defaultKit) {
    raw = applyKit(ctx, raw, opts.defaultKit, "brand.json");
  }
  for (const key of Object.keys(raw)) {
    if (!KNOWN_TOP.has(key)) ctx.warn(key, "unknown field, ignored");
  }

  const name = optString(ctx, raw, "name", "name", LIMITS.name);
  if (!name) ctx.err("name", "is required");
  const sku = optString(ctx, raw, "sku", "sku", LIMITS.sku);
  const tagline = optString(ctx, raw, "tagline", "tagline", LIMITS.tagline);

  // brand
  let brandName: string | undefined;
  let logo: ResolvedImage | undefined;
  // style comes first: its palette fills brand colors the product does not set
  let style: StyleId = "classic";
  if (raw.style !== undefined && raw.style !== null) {
    if (typeof raw.style === "string" && (STYLE_IDS as readonly string[]).includes(raw.style)) style = raw.style as StyleId;
    else ctx.err("style", `must be one of ${STYLE_IDS.join(", ")}, got ${JSON.stringify(raw.style)}`);
  }
  const palette = STYLES[style].palette;
  let colors = { ...palette };
  const brand = raw.brand;
  if (brand === undefined || brand === null) {
    ctx.warn("brand", `not set; no logo or brand name will be shown and the ${style} style colors are used`);
  } else if (!isObject(brand)) {
    ctx.err("brand", "must be an object");
  } else {
    brandName = optString(ctx, brand, "name", "brand.name", LIMITS.brandName);
    logo = resolveImage(ctx, brand.logo, "brand.logo", "logo");
    colors = parseColors(ctx, brand.colors, palette, style);
    const ratio = contrast(colors.text, colors.background);
    if (ratio < 4.5) {
      ctx.warn("brand.colors", `text on background contrast is ${ratio.toFixed(1)}:1; 4.5:1 or more reads better`);
    }
  }

  // images
  let hero: ResolvedImage | undefined;
  const details: DetailImage[] = [];
  const gallery: ResolvedImage[] = [];
  const images = raw.images;
  if (!isObject(images)) {
    ctx.err("images", "is required, with at least images.hero (path to the main product photo)");
  } else {
    hero = resolveImage(ctx, images.hero, "images.hero", "hero");
    if (images.hero === undefined || images.hero === null || images.hero === "") {
      ctx.err("images.hero", "is required (path to the main product photo)");
    }
    const g = images.gallery;
    if (g !== undefined && g !== null) {
      if (!Array.isArray(g)) {
        ctx.err("images.gallery", "must be an array of image paths");
      } else {
        if (g.length > LIMITS.gallery) ctx.err("images.gallery", `has ${g.length} items; at most ${LIMITS.gallery} are shown`);
        if (g.length === 1) ctx.warn("images.gallery", "has one image; the gallery shot needs at least 2 and is skipped");
        g.forEach((item, i) => {
          const img = resolveImage(ctx, item, `images.gallery[${i}]`, "gallery");
          if (img && g.length > 1) gallery.push(img);
        });
      }
    }
    const d = images.details;
    if (d !== undefined && d !== null) {
      if (!Array.isArray(d)) {
        ctx.err("images.details", "must be an array");
      } else {
        if (d.length > LIMITS.details) {
          ctx.err("images.details", `has ${d.length} items; at most ${LIMITS.details} are shown`);
        }
        d.forEach((item, i) => {
          const p = `images.details[${i}]`;
          if (typeof item === "string") {
            const img = resolveImage(ctx, item, p, "details");
            if (img) details.push(img);
          } else if (isObject(item)) {
            const img = resolveImage(ctx, item.src, `${p}.src`, "details");
            if (item.src === undefined) ctx.err(`${p}.src`, "is required");
            const caption = optString(ctx, item, "caption", `${p}.caption`, LIMITS.detailCaption);
            if (img) details.push(caption ? { ...img, caption } : img);
          } else {
            ctx.err(p, "must be a path string or {\"src\": ..., \"caption\": ...}");
          }
        });
      }
    }
  }

  // features
  const features: string[] = [];
  if (raw.features !== undefined && raw.features !== null) {
    if (!Array.isArray(raw.features)) {
      ctx.err("features", "must be an array of short strings");
    } else {
      if (raw.features.length > LIMITS.features) {
        ctx.err("features", `has ${raw.features.length} items; at most ${LIMITS.features} fit on one card`);
      }
      raw.features.forEach((f, i) => {
        const s = optString(ctx, { f }, "f", `features[${i}]`, LIMITS.feature);
        if (s) features.push(s);
        else if (f !== undefined && typeof f === "string") ctx.warn(`features[${i}]`, "is empty, omitted");
      });
    }
  }

  // specs
  const specs: Spec[] = [];
  if (raw.specs !== undefined && raw.specs !== null) {
    if (!Array.isArray(raw.specs)) {
      ctx.err("specs", "must be an array of {\"label\": ..., \"value\": ...}");
    } else {
      if (raw.specs.length > LIMITS.specs) {
        ctx.err("specs", `has ${raw.specs.length} items; at most ${LIMITS.specs} fit on the spec card`);
      }
      raw.specs.forEach((s, i) => {
        const p = `specs[${i}]`;
        if (!isObject(s)) {
          ctx.err(p, "must be an object {\"label\": ..., \"value\": ...}");
          return;
        }
        const label = optString(ctx, s, "label", `${p}.label`, LIMITS.specLabel);
        const value = optString(ctx, s, "value", `${p}.value`, LIMITS.specValue);
        if (!label) {
          ctx.err(`${p}.label`, "is required");
          return;
        }
        if (!value) {
          ctx.warn(p, `"${label}" has no value, so this row is left out of the video`);
          return;
        }
        specs.push({ label, value });
      });
    }
  }

  // cta
  let cta: Product["cta"];
  if (raw.cta !== undefined && raw.cta !== null) {
    if (!isObject(raw.cta)) {
      ctx.err("cta", "must be an object {\"headline\": ..., \"detail\": ...}");
    } else {
      const headline = optString(ctx, raw.cta, "headline", "cta.headline", LIMITS.ctaHeadline);
      const detail = optString(ctx, raw.cta, "detail", "cta.detail", LIMITS.ctaDetail);
      if (headline) cta = detail ? { headline, detail } : { headline };
      else if (detail) ctx.err("cta.headline", "is required when cta.detail is set");
    }
  }

  // language and labels
  let language: Language = "en";
  if (raw.language !== undefined && raw.language !== null) {
    if (typeof raw.language === "string" && (LANGUAGES as readonly string[]).includes(raw.language)) language = raw.language as Language;
    else ctx.err("language", `must be one of ${LANGUAGES.join(", ")}, got ${JSON.stringify(raw.language)}`);
  }
  const labels: Labels = { ...DEFAULT_LABELS[language] };
  if (raw.labels !== undefined && raw.labels !== null) {
    if (!isObject(raw.labels)) {
      ctx.err("labels", "must be an object, e.g. {\"features\": \"Why buyers choose it\"}");
    } else {
      for (const key of Object.keys(raw.labels)) {
        if (!(key in labels)) {
          ctx.warn(`labels.${key}`, `unknown label, ignored. Known: ${Object.keys(labels).join(", ")}`);
          continue;
        }
        const v = optString(ctx, raw.labels, key, `labels.${key}`, LABEL_MAX);
        if (v) labels[key as keyof Labels] = v;
      }
    }
  }

  // shots
  let shots: ShotId[] | undefined;
  if (raw.shots !== undefined && raw.shots !== null) {
    if (!Array.isArray(raw.shots) || raw.shots.some((s) => typeof s !== "string")) {
      ctx.err("shots", `must be an array of shot ids: ${SHOT_IDS.join(", ")}`);
    } else {
      shots = [];
      for (const s of raw.shots as string[]) {
        if (!(SHOT_IDS as readonly string[]).includes(s)) {
          ctx.err("shots", `unknown shot "${s}". Available: ${SHOT_IDS.join(", ")}`);
        } else if (shots.includes(s as ShotId)) {
          ctx.err("shots", `"${s}" is listed twice`);
        } else {
          shots.push(s as ShotId);
        }
      }
    }
  }

  // duration
  let duration: number | undefined;
  if (raw.duration !== undefined && raw.duration !== null) {
    if (typeof raw.duration !== "number" || !Number.isFinite(raw.duration)) {
      ctx.err("duration", `must be a number of seconds such as 15, 30 or 60, got ${JSON.stringify(raw.duration)}`);
    } else if (raw.duration < MIN_DURATION || raw.duration > MAX_DURATION) {
      ctx.err("duration", `must be between ${MIN_DURATION} and ${MAX_DURATION} seconds, got ${raw.duration}`);
    } else {
      duration = raw.duration;
    }
  }

  // music
  let music: Music | undefined;
  if (raw.music !== undefined && raw.music !== null) {
    const m = typeof raw.music === "string" ? { src: raw.music } : raw.music;
    if (!isObject(m)) {
      ctx.err("music", "must be a file path or an object {\"src\": \"assets/music.mp3\", \"volume\": 0.8}");
    } else {
      const file = resolveFile(ctx, m.src, "music.src", AUDIO_EXTENSIONS, "audio");
      if (m.src === undefined || m.src === null || m.src === "") ctx.err("music.src", "is required");
      const num = (key: string, def: number, lo: number, hi: number): number => {
        const v = m[key];
        if (v === undefined || v === null) return def;
        if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) {
          ctx.err(`music.${key}`, `must be a number from ${lo} to ${hi}, got ${JSON.stringify(v)}`);
          return def;
        }
        return v;
      };
      for (const key of Object.keys(m)) {
        if (!["src", "volume", "start", "fadeIn", "fadeOut"].includes(key)) ctx.warn(`music.${key}`, "unknown field, ignored");
      }
      const volume = num("volume", 0.8, 0, 2);
      const start = num("start", 0, 0, 3600);
      const fadeIn = num("fadeIn", 1, 0, 10);
      const fadeOut = num("fadeOut", 2, 0, 10);
      if (file) music = { ...file, volume, start, fadeIn, fadeOut };
    }
  }

  if (ctx.errors.length > 0 || !name || !hero) {
    return { ok: false, errors: ctx.errors, warnings: ctx.warnings };
  }
  const product: Product = {
    name,
    brand: { colors },
    hero,
    gallery,
    details,
    features,
    specs,
    language,
    labels,
    style,
    baseDir: ctx.baseDir,
  };
  if (duration !== undefined) product.duration = duration;
  if (music) product.music = music;
  if (sku) product.sku = sku;
  if (tagline) product.tagline = tagline;
  if (brandName) product.brand.name = brandName;
  if (logo) product.brand.logo = logo;
  if (cta) product.cta = cta;
  if (shots) product.shots = shots;
  return { ok: true, product, errors: [], warnings: ctx.warnings };
}

/** Read and validate a product.json file. Asset paths are resolved relative to the file. */
export function loadProduct(file: string, overrides?: Record<string, unknown>, opts: { defaultKit?: string } = {}): ValidationResult {
  const abs = path.resolve(file);
  if (!existsSync(abs)) {
    return { ok: false, errors: [{ path: "$", message: `product file not found: ${abs}` }], warnings: [] };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(abs, "utf8"));
  } catch (e) {
    return {
      ok: false,
      errors: [{ path: "$", message: `${abs} is not valid JSON: ${(e as Error).message}` }],
      warnings: [],
    };
  }
  if (overrides && typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    raw = { ...raw, ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined)) };
  }
  return validateProduct(raw, path.dirname(abs), opts);
}

export function formatIssues(result: ValidationResult): string {
  const lines: string[] = [];
  for (const e of result.errors) lines.push(`  error   ${e.path}: ${e.message}`);
  for (const w of result.warnings) lines.push(`  warning ${w.path}: ${w.message}`);
  return lines.join("\n");
}
