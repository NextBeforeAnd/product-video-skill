import { spawnSync } from "node:child_process";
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
  clips: 3,
  clipCaption: 70,
  variants: 4,
  variantName: 32,
  variantNote: 40,
  steps: 4,
  stepText: 80,
  boxItems: 8,
  boxItem: 40,
  dimension: 20,
  promoText: 16,
  promoDetail: 40,
  url: 300,
} as const;

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".svg"] as const;
export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".m4v", ".webm", ".mkv"] as const;
export const FONT_EXTENSIONS = [".woff2", ".woff", ".ttf", ".otf"] as const;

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
  /** Move scene cuts onto the beat of the music. */
  beatSync: boolean;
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
  variants: string;
  steps: string;
  box: string;
  dimensions: string;
  scan: string;
}

export const DEFAULT_LABELS: Record<Language, Labels> = {
  en: { sku: "SKU", closeUp: "Close-up", specs: "Specifications", features: "Key features", gallery: "Every angle", variants: "Choose yours", steps: "How to use", box: "In the box", dimensions: "Dimensions", scan: "Scan to learn more" },
  "zh-CN": { sku: "型号", closeUp: "细节特写", specs: "规格参数", features: "产品卖点", gallery: "多角度展示", variants: "多款可选", steps: "使用步骤", box: "包装清单", dimensions: "产品尺寸", scan: "扫码了解更多" },
  "zh-TW": { sku: "型號", closeUp: "細節特寫", specs: "規格參數", features: "產品賣點", gallery: "多角度展示", variants: "多款可選", steps: "使用步驟", box: "包裝內容", dimensions: "產品尺寸", scan: "掃碼了解更多" },
  ja: { sku: "型番", closeUp: "ディテール", specs: "仕様", features: "主な特長", gallery: "あらゆる角度から", variants: "カラー・モデル", steps: "使い方", box: "同梱物", dimensions: "サイズ", scan: "詳しくはこちら" },
  ko: { sku: "모델명", closeUp: "디테일", specs: "사양", features: "주요 특징", gallery: "다양한 각도", variants: "옵션 선택", steps: "사용 방법", box: "구성품", dimensions: "제품 크기", scan: "QR로 자세히 보기" },
  es: { sku: "Modelo", closeUp: "En detalle", specs: "Especificaciones", features: "Ventajas clave", gallery: "Desde cada ángulo", variants: "Elige el tuyo", steps: "Cómo se usa", box: "En la caja", dimensions: "Medidas", scan: "Escanea para saber más" },
  fr: { sku: "Réf.", closeUp: "En détail", specs: "Fiche technique", features: "Points forts", gallery: "Sous tous les angles", variants: "Choisissez le vôtre", steps: "Mode d'emploi", box: "Contenu", dimensions: "Dimensions", scan: "Scannez pour en savoir plus" },
  de: { sku: "Art.-Nr.", closeUp: "Im Detail", specs: "Technische Daten", features: "Vorteile", gallery: "Aus jedem Winkel", variants: "Ihre Auswahl", steps: "So geht's", box: "Lieferumfang", dimensions: "Abmessungen", scan: "Scannen für mehr Infos" },
  pt: { sku: "Ref.", closeUp: "Em detalhe", specs: "Especificações", features: "Destaques", gallery: "De todos os ângulos", variants: "Escolha o seu", steps: "Como usar", box: "Na caixa", dimensions: "Dimensões", scan: "Leia para saber mais" },
  ru: { sku: "Артикул", closeUp: "Детали", specs: "Характеристики", features: "Преимущества", gallery: "Со всех сторон", variants: "Варианты", steps: "Как пользоваться", box: "Комплектация", dimensions: "Размеры", scan: "Сканируйте, чтобы узнать больше" },
  ar: { sku: "رقم الطراز", closeUp: "عن قرب", specs: "المواصفات", features: "أبرز المزايا", gallery: "من كل الزوايا", variants: "اختر ما يناسبك", steps: "طريقة الاستخدام", box: "محتويات العلبة", dimensions: "الأبعاد", scan: "امسح لمعرفة المزيد" },
};

const LABEL_MAX = 32;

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

/** A short piece of the user's own product footage, shown full-frame as one scene. */
export interface Clip extends ResolvedImage {
  /** Where in the file the scene starts, in seconds. */
  start: number;
  /** Seconds of footage available from `start` (the most the scene can use). */
  length: number;
  caption?: string;
  /** Keep the clip's own sound (otherwise muted). */
  sound: boolean;
  /** Pixel size of the source video, when ffprobe could read it. */
  width?: number;
  height?: number;
}

export interface Variant {
  image: ResolvedImage;
  name: string;
  note?: string;
}

export interface Step {
  text: string;
  image?: ResolvedImage;
}

export interface Dimensions {
  width?: string;
  height?: string;
  depth?: string;
  weight?: string;
  image?: ResolvedImage;
}

/** Brand look adjustments that apply on top of the style. */
export interface Look {
  /** Corner radius of cards and photo cards, px. */
  radius?: number;
  shadow?: "none" | "soft" | "strong";
  /** Motion pace on top of the style: calm is slower, lively is faster. */
  motion?: "calm" | "normal" | "lively";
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
    fonts?: { heading?: ResolvedImage; body?: ResolvedImage };
    look?: Look;
  };
  hero: ResolvedImage;
  gallery: ResolvedImage[];
  details: DetailImage[];
  features: string[];
  specs: Spec[];
  cta?: { headline: string; detail?: string; url?: string };
  clips: Clip[];
  variants: Variant[];
  steps: Step[];
  box?: { items: string[]; image?: ResolvedImage };
  dimensions?: Dimensions;
  promo?: { text: string; detail?: string };
  shots?: ShotId[];
  language: Language;
  labels: Labels;
  style: StyleId;
  /** Target video length in seconds; absent keeps the default length of each shot. */
  duration?: number;
  music?: Music;
  /** Languages with a translation in product.json (besides `language`). */
  translations?: Language[];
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
  "clips",
  "variants",
  "steps",
  "box",
  "dimensions",
  "promo",
  "translations",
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
    if (key === "brand" && isObject(v)) {
      v = { ...v, ...(v.logo !== undefined ? { logo: absPath(v.logo) } : {}) };
      const fonts = (v as Record<string, unknown>).fonts;
      if (isObject(fonts)) (v as Record<string, unknown>).fonts = Object.fromEntries(Object.entries(fonts).map(([k, f]) => [k, absPath(f)]));
    }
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

/**
 * Lay a translation over the product: strings and string lists are replaced, objects merge key by
 * key, and lists of objects (specs, details, variants, steps, clips) merge item by item, so image
 * paths and numbers only need to be written once.
 */
export function mergeTranslation(base: unknown, over: unknown): unknown {
  if (over === undefined || over === null) return base;
  if (Array.isArray(over)) {
    if (!Array.isArray(base) || !over.some(isObject)) return over;
    return over.map((o, i) => (isObject(o) && isObject(base[i]) ? mergeTranslation(base[i], o) : o));
  }
  if (isObject(over) && isObject(base)) {
    const out: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(over)) out[k] = mergeTranslation(base[k], v);
    return out;
  }
  return over;
}

/** Translatable fields: text only. Paths, colors, numbers and settings stay as in the product. */
const TRANSLATABLE = ["name", "tagline", "features", "specs", "cta", "labels", "images", "variants", "steps", "box", "dimensions", "promo", "clips", "brand"];

export interface ValidateOptions {
  /** brand.json to use when the product names none (batch: the folder's brand.json). */
  defaultKit?: string;
  /** Make the video in this language, from the product's `translations`. */
  lang?: string;
}

/** Validate an already-parsed product object. `baseDir` is where relative asset paths are resolved. */
export function validateProduct(rawInput: unknown, baseDir: string, opts: ValidateOptions = {}): ValidationResult {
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
  const translations: Language[] = [];
  if (raw.translations !== undefined && raw.translations !== null) {
    if (!isObject(raw.translations)) {
      ctx.err("translations", 'must be an object keyed by language, e.g. {"zh-CN": {"name": "..."}}');
    } else {
      for (const [lang, t] of Object.entries(raw.translations)) {
        if (!(LANGUAGES as readonly string[]).includes(lang)) ctx.err(`translations.${lang}`, `unknown language. Use one of ${LANGUAGES.join(", ")}`);
        else if (!isObject(t)) ctx.err(`translations.${lang}`, "must be an object with the translated fields");
        else {
          translations.push(lang as Language);
          for (const k of Object.keys(t)) if (!TRANSLATABLE.includes(k)) ctx.warn(`translations.${lang}.${k}`, `not a translatable field, ignored. Translatable: ${TRANSLATABLE.join(", ")}`);
        }
      }
    }
  }
  const baseLang = typeof raw.language === "string" ? raw.language : "en";
  if (opts.lang && opts.lang !== baseLang) {
    const t = isObject(raw.translations) ? raw.translations[opts.lang] : undefined;
    if (!isObject(t)) {
      ctx.err("translations", `no "${opts.lang}" translation in this product (has: ${[baseLang, ...translations].join(", ")})`);
      return { ok: false, errors: ctx.errors, warnings: ctx.warnings };
    }
    const picked = Object.fromEntries(Object.entries(t).filter(([k]) => TRANSLATABLE.includes(k)));
    raw = { ...(mergeTranslation(raw, picked) as Record<string, unknown>), language: opts.lang };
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
  let fonts: Product["brand"]["fonts"];
  let look: Look | undefined;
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
    for (const key of Object.keys(brand)) if (!["name", "logo", "colors", "fonts", "look"].includes(key)) ctx.warn(`brand.${key}`, "unknown field, ignored");
    if (brand.fonts !== undefined && brand.fonts !== null) {
      if (!isObject(brand.fonts)) ctx.err("brand.fonts", 'must be an object like {"heading": "fonts/Brand-Bold.woff2", "body": "fonts/Brand.woff2"}');
      else {
        const f: NonNullable<Product["brand"]["fonts"]> = {};
        for (const k of Object.keys(brand.fonts)) if (k !== "heading" && k !== "body") ctx.warn(`brand.fonts.${k}`, "unknown field, ignored. Use heading and body");
        for (const k of ["heading", "body"] as const) {
          const file = resolveFile(ctx, brand.fonts[k], `brand.fonts.${k}`, FONT_EXTENSIONS, "font");
          if (file) {
            const size = statSync(file.absPath).size;
            if (size > 8 * 1024 * 1024) ctx.warn(`brand.fonts.${k}`, `"${file.input}" is ${(size / 1048576).toFixed(1)} MB; a .woff2 file of the weights you need keeps projects small`);
            f[k] = file;
          }
        }
        if (f.heading || f.body) fonts = f;
      }
    }
    if (brand.look !== undefined && brand.look !== null) {
      if (!isObject(brand.look)) ctx.err("brand.look", 'must be an object like {"radius": 12, "shadow": "soft", "motion": "calm"}');
      else {
        const l = brand.look;
        const lk: Look = {};
        for (const k of Object.keys(l)) if (!["radius", "shadow", "motion"].includes(k)) ctx.warn(`brand.look.${k}`, "unknown field, ignored. Use radius, shadow and motion");
        if (l.radius !== undefined && l.radius !== null) {
          if (typeof l.radius !== "number" || !Number.isFinite(l.radius) || l.radius < 0 || l.radius > 60) ctx.err("brand.look.radius", `must be a number of pixels from 0 to 60, got ${JSON.stringify(l.radius)}`);
          else lk.radius = l.radius;
        }
        if (l.shadow !== undefined && l.shadow !== null) {
          if (l.shadow !== "none" && l.shadow !== "soft" && l.shadow !== "strong") ctx.err("brand.look.shadow", `must be none, soft or strong, got ${JSON.stringify(l.shadow)}`);
          else lk.shadow = l.shadow;
        }
        if (l.motion !== undefined && l.motion !== null) {
          if (l.motion !== "calm" && l.motion !== "normal" && l.motion !== "lively") ctx.err("brand.look.motion", `must be calm, normal or lively, got ${JSON.stringify(l.motion)}`);
          else lk.motion = l.motion;
        }
        if (Object.keys(lk).length) look = lk;
      }
    }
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
      const url = optString(ctx, raw.cta, "url", "cta.url", LIMITS.url);
      for (const key of Object.keys(raw.cta)) if (!["headline", "detail", "url"].includes(key)) ctx.warn(`cta.${key}`, "unknown field, ignored");
      if (url && !/^(https?:\/\/|mailto:|tel:)\S+$/i.test(url)) ctx.err("cta.url", `must start with https://, http://, mailto: or tel:, got ${JSON.stringify(url)}`);
      if (headline) {
        cta = { headline };
        if (detail) cta.detail = detail;
        if (url) cta.url = url;
      } else if (detail || url) ctx.err("cta.headline", "is required when cta.detail or cta.url is set");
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
        if (!["src", "volume", "start", "fadeIn", "fadeOut", "beatSync"].includes(key)) ctx.warn(`music.${key}`, "unknown field, ignored");
      }
      const volume = num("volume", 0.8, 0, 2);
      const start = num("start", 0, 0, 3600);
      const fadeIn = num("fadeIn", 1, 0, 10);
      const fadeOut = num("fadeOut", 2, 0, 10);
      let beatSync = false;
      if (m.beatSync !== undefined && m.beatSync !== null) {
        if (typeof m.beatSync !== "boolean") ctx.err("music.beatSync", `must be true or false, got ${JSON.stringify(m.beatSync)}`);
        else beatSync = m.beatSync;
      }
      if (file) music = { ...file, beatSync, volume, start, fadeIn, fadeOut };
    }
  }

  const extra = parseExtras(ctx, raw);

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
    ...extra,
    baseDir: ctx.baseDir,
  };
  if (fonts) product.brand.fonts = fonts;
  if (look) product.brand.look = look;
  if (translations.length) product.translations = translations;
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

/** Length, width and height of a video file with ffprobe; undefined when ffprobe is missing or cannot read it. */
export function probeMedia(file: string): { duration: number; width?: number; height?: number; audio: boolean } | undefined {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", file], { encoding: "utf8" });
  if (r.status !== 0) return undefined;
  try {
    const j = JSON.parse(r.stdout);
    const v = (j.streams ?? []).find((x: { codec_type?: string }) => x.codec_type === "video");
    const duration = Number(j.format?.duration);
    if (!v || !Number.isFinite(duration) || duration <= 0) return undefined;
    return { duration, width: v.width, height: v.height, audio: (j.streams ?? []).some((x: { codec_type?: string }) => x.codec_type === "audio") };
  } catch {
    return undefined;
  }
}

type Extras = Pick<Product, "clips" | "variants" | "steps" | "box" | "dimensions" | "promo">;

function list(ctx: Ctx, raw: unknown, p: string, max: number, what: string): unknown[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    ctx.err(p, `must be an array of ${what}`);
    return [];
  }
  if (raw.length > max) ctx.err(p, `has ${raw.length} items; at most ${max} are shown`);
  return raw;
}

function only(ctx: Ctx, o: Record<string, unknown>, p: string, keys: string[]) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) ctx.warn(`${p}.${k}`, `unknown field, ignored. Known: ${keys.join(", ")}`);
}

/** Footage, variants, steps, box contents, dimensions and the promo badge. */
function parseExtras(ctx: Ctx, raw: Record<string, unknown>): Extras {
  const out: Extras = { clips: [], variants: [], steps: [] };

  list(ctx, raw.clips, "clips", LIMITS.clips, '{"src": "assets/clip.mp4"} objects').forEach((item, i) => {
    const p = `clips[${i}]`;
    const o = typeof item === "string" ? { src: item } : item;
    if (!isObject(o)) return ctx.err(p, 'must be a video path or {"src": ..., "start": 0, "duration": 4, "caption": ..., "sound": false}');
    only(ctx, o, p, ["src", "start", "duration", "caption", "sound"]);
    const file = resolveFile(ctx, o.src, `${p}.src`, VIDEO_EXTENSIONS, "video");
    if (o.src === undefined || o.src === null || o.src === "") ctx.err(`${p}.src`, "is required");
    const caption = optString(ctx, o, "caption", `${p}.caption`, LIMITS.clipCaption);
    const num = (k: string) => {
      const v = o[k];
      if (v === undefined || v === null) return undefined;
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
        ctx.err(`${p}.${k}`, `must be a number of seconds, got ${JSON.stringify(v)}`);
        return undefined;
      }
      return v;
    };
    const start = num("start") ?? 0;
    const want = num("duration");
    if (o.sound !== undefined && typeof o.sound !== "boolean") ctx.err(`${p}.sound`, "must be true or false");
    if (!file) return;
    const info = probeMedia(file.absPath);
    if (!info) return ctx.err(`${p}.src`, `could not read "${file.input}" as a video. Clips need FFmpeg (ffprobe) and a video stream`);
    if (start >= info.duration - 0.5) return ctx.err(`${p}.start`, `is ${start}s but "${file.input}" is only ${info.duration.toFixed(1)}s long`);
    let length = info.duration - start;
    if (want !== undefined) {
      if (want < 1.5) ctx.err(`${p}.duration`, "must be at least 1.5 seconds");
      if (want > length + 0.05) ctx.warn(`${p}.duration`, `${want}s asked but only ${length.toFixed(1)}s of footage from ${start}s; using ${length.toFixed(1)}s`);
      length = Math.min(length, want);
    }
    if (length < 1.5) return ctx.err(p, `only ${length.toFixed(1)}s of footage; a clip needs at least 1.5 seconds`);
    const sound = o.sound === true;
    if (sound && !info.audio) ctx.warn(`${p}.sound`, `"${file.input}" has no sound track; it plays silent`);
    const clip: Clip = { ...file, start, length: Math.round(length * 100) / 100, sound: sound && info.audio };
    if (caption) clip.caption = caption;
    if (info.width) clip.width = info.width;
    if (info.height) clip.height = info.height;
    out.clips.push(clip);
  });

  const variants = list(ctx, raw.variants, "variants", LIMITS.variants, '{"image": ..., "name": ...} objects');
  if (variants.length === 1) ctx.warn("variants", "has one item; the variants shot needs at least 2 and is skipped");
  variants.forEach((item, i) => {
    const p = `variants[${i}]`;
    if (!isObject(item)) return ctx.err(p, 'must be {"image": "assets/red.png", "name": "Red"}');
    only(ctx, item, p, ["image", "name", "note"]);
    const image = resolveImage(ctx, item.image, `${p}.image`, "details");
    if (item.image === undefined || item.image === null || item.image === "") ctx.err(`${p}.image`, "is required");
    const name = optString(ctx, item, "name", `${p}.name`, LIMITS.variantName);
    if (!name) ctx.err(`${p}.name`, "is required");
    const note = optString(ctx, item, "note", `${p}.note`, LIMITS.variantNote);
    if (image && name && variants.length > 1) out.variants.push(note ? { image, name, note } : { image, name });
  });

  const steps = list(ctx, raw.steps, "steps", LIMITS.steps, 'strings or {"text": ..., "image": ...} objects');
  if (steps.length === 1) ctx.warn("steps", "has one item; the steps shot needs at least 2 and is skipped");
  const stepImages = steps.filter((x) => isObject(x) && x.image).length;
  if (stepImages > 0 && stepImages < steps.length) ctx.err("steps", "give every step an image, or none");
  steps.forEach((item, i) => {
    const p = `steps[${i}]`;
    const o = typeof item === "string" ? { text: item } : item;
    if (!isObject(o)) return ctx.err(p, 'must be a string or {"text": ..., "image": ...}');
    only(ctx, o, p, ["text", "image"]);
    const text = optString(ctx, o, "text", `${p}.text`, LIMITS.stepText);
    if (!text) ctx.err(`${p}.text`, "is required");
    const image = resolveImage(ctx, o.image, `${p}.image`, "details");
    if (text && steps.length > 1) out.steps.push(image ? { text, image } : { text });
  });

  if (raw.box !== undefined && raw.box !== null) {
    const b = Array.isArray(raw.box) ? { items: raw.box } : raw.box;
    if (!isObject(b)) ctx.err("box", 'must be a list of items or {"items": [...], "image": "assets/box.png"}');
    else {
      only(ctx, b, "box", ["items", "image"]);
      const items: string[] = [];
      list(ctx, b.items, "box.items", LIMITS.boxItems, "short strings").forEach((it, i) => {
        const v = optString(ctx, { it }, "it", `box.items[${i}]`, LIMITS.boxItem);
        if (v) items.push(v);
      });
      if (items.length === 0) ctx.err("box.items", "needs at least one item");
      const image = resolveImage(ctx, b.image, "box.image", "details");
      if (items.length) out.box = image ? { items, image } : { items };
    }
  }

  if (raw.dimensions !== undefined && raw.dimensions !== null) {
    const d = raw.dimensions;
    if (!isObject(d)) ctx.err("dimensions", 'must be an object like {"width": "24 cm", "height": "31 cm", "weight": "1.2 kg"}');
    else {
      only(ctx, d, "dimensions", ["width", "height", "depth", "weight", "image"]);
      const dims: Dimensions = {};
      for (const k of ["width", "height", "depth", "weight"] as const) {
        const v = typeof d[k] === "number" ? String(d[k]) : d[k];
        const t = optString(ctx, { v }, "v", `dimensions.${k}`, LIMITS.dimension);
        if (t) dims[k] = t;
      }
      const image = resolveImage(ctx, d.image, "dimensions.image", "hero");
      if (image) dims.image = image;
      if (!dims.width && !dims.height) ctx.err("dimensions", "needs at least width or height");
      else out.dimensions = dims;
    }
  }

  if (raw.promo !== undefined && raw.promo !== null) {
    const pr = typeof raw.promo === "string" ? { text: raw.promo } : raw.promo;
    if (!isObject(pr)) ctx.err("promo", 'must be a short text or {"text": "-20%", "detail": "This week only"}');
    else {
      only(ctx, pr, "promo", ["text", "detail"]);
      const text = optString(ctx, pr, "text", "promo.text", LIMITS.promoText);
      const detail = optString(ctx, pr, "detail", "promo.detail", LIMITS.promoDetail);
      if (!text) ctx.err("promo.text", "is required");
      else out.promo = detail ? { text, detail } : { text };
    }
  }
  return out;
}

/** Read and validate a product.json file. Asset paths are resolved relative to the file. */
export function loadProduct(file: string, overrides?: Record<string, unknown>, opts: ValidateOptions = {}): ValidationResult {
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
