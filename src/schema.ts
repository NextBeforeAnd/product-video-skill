import { tightSpans } from "./tighten.ts";
import { spawnSync } from "node:child_process";
import { readJson } from "./json.ts";
import { existsSync, readFileSync, statSync, openSync, readSync, closeSync } from "node:fs";
import path from "node:path";
import { isTemplateRef, resolveTemplateRef } from "./templates.ts";
import { SHOT_IDS, type ShotId } from "./shots.ts";
import { contrast } from "./color.ts";
import { MOODS, seedOf, STYLE_MOOD, type Mood } from "./soundtrack.ts";
import { listTracks, pickTrack } from "./library.ts";
import { STYLES, STYLE_IDS, type StyleId } from "./styles.ts";

/** Limits that keep every text field inside its layout box at the minimum font size. */
export const CORNERS = ["top-right", "top-left", "bottom-right", "bottom-left"] as const;
export type Corner = (typeof CORNERS)[number];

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
  clips: 8,
  clipCaption: 70,
  speakerName: 40,
  speakerTitle: 60,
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
  reviews: 3,
  reviewText: 140,
  reviewAuthor: 40,
  certs: 6,
  certName: 40,
  certNote: 40,
  compareColumns: 3,
  compareRows: 6,
  compareCell: 24,
  beforeAfterLabel: 24,
  customScenes: 4,
  customText: 120,
  hashtags: 8,
  hashtag: 30,
  versions: 12,
  versionName: 24,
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
  /** Picked from a music library folder: the folder and why this track. */
  library?: { dir: string; why: string; tracks: number };
}

/** Music made on the spot (see soundtrack.ts), used when the product has no music file. */
export interface Soundtrack {
  /** Absent: the mood of the style (classic upbeat, minimal calm, industrial bold, premium elegant). */
  mood?: Mood;
  volume: number;
}

/** Big captions of the voiceover, word by word (see captions.ts). */
export interface Captions {
  position: "bottom" | "middle";
  size: number;
}

/** Sound effects at the scene changes. */
export interface Sfx {
  volume: number;
}

/** Narration spoken over the video (see voice.ts). */
export interface Voiceover {
  engine: "auto" | "system" | "local" | "command" | "http";
  /** System voice name, local voice model ("kokoro", "kokoro:12", "piper-de") or API voice. */
  voice?: string;
  /** 0.5-2; 1 is the voice's own pace. */
  speed: number;
  /** Loudness of the voice track (1 = as normalized). */
  volume: number;
  /** Music level while the voice speaks, as a fraction of music.volume. */
  duck: number;
  /** Your own lines by scene id ("spotlight-2") or shot ("intro"); false or "" for silence. */
  script: Record<string, string | false>;
  /** engine "command": a program that writes a WAV to {out}; the text is on stdin and in {text}, {textFile}. */
  command?: string;
  /** engine "http": an OpenAI-compatible /v1/audio/speech endpoint, its model, and style instructions. */
  url?: string;
  model?: string;
  instructions?: string;
}

/** Cut the product out of its photo with the local background removal add-on. */
export type Cutout = "cluttered" | "all";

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
  reviews: string;
  certs: string;
  compare: string;
  before: string;
  after: string;
}

export const DEFAULT_LABELS: Record<Language, Labels> = {
  en: { sku: "SKU", closeUp: "Close-up", specs: "Specifications", features: "Key features", gallery: "Every angle", variants: "Choose yours", steps: "How to use", box: "In the box", dimensions: "Dimensions", scan: "Scan to learn more", reviews: "What customers say", certs: "Certifications", compare: "Compare models", before: "Before", after: "After" },
  "zh-CN": { sku: "型号", closeUp: "细节特写", specs: "规格参数", features: "产品卖点", gallery: "多角度展示", variants: "多款可选", steps: "使用步骤", box: "包装清单", dimensions: "产品尺寸", scan: "扫码了解更多", reviews: "用户评价", certs: "认证资质", compare: "型号对比", before: "使用前", after: "使用后" },
  "zh-TW": { sku: "型號", closeUp: "細節特寫", specs: "規格參數", features: "產品賣點", gallery: "多角度展示", variants: "多款可選", steps: "使用步驟", box: "包裝內容", dimensions: "產品尺寸", scan: "掃碼了解更多", reviews: "用戶評價", certs: "認證資質", compare: "型號比較", before: "使用前", after: "使用後" },
  ja: { sku: "型番", closeUp: "ディテール", specs: "仕様", features: "主な特長", gallery: "あらゆる角度から", variants: "カラー・モデル", steps: "使い方", box: "同梱物", dimensions: "サイズ", scan: "詳しくはこちら", reviews: "お客様の声", certs: "認証・規格", compare: "モデル比較", before: "使用前", after: "使用後" },
  ko: { sku: "모델명", closeUp: "디테일", specs: "사양", features: "주요 특징", gallery: "다양한 각도", variants: "옵션 선택", steps: "사용 방법", box: "구성품", dimensions: "제품 크기", scan: "QR로 자세히 보기", reviews: "고객 후기", certs: "인증", compare: "모델 비교", before: "사용 전", after: "사용 후" },
  es: { sku: "Modelo", closeUp: "En detalle", specs: "Especificaciones", features: "Ventajas clave", gallery: "Desde cada ángulo", variants: "Elige el tuyo", steps: "Cómo se usa", box: "En la caja", dimensions: "Medidas", scan: "Escanea para saber más", reviews: "Lo que dicen los clientes", certs: "Certificaciones", compare: "Compara modelos", before: "Antes", after: "Después" },
  fr: { sku: "Réf.", closeUp: "En détail", specs: "Fiche technique", features: "Points forts", gallery: "Sous tous les angles", variants: "Choisissez le vôtre", steps: "Mode d'emploi", box: "Contenu", dimensions: "Dimensions", scan: "Scannez pour en savoir plus", reviews: "Avis clients", certs: "Certifications", compare: "Comparez les modèles", before: "Avant", after: "Après" },
  de: { sku: "Art.-Nr.", closeUp: "Im Detail", specs: "Technische Daten", features: "Vorteile", gallery: "Aus jedem Winkel", variants: "Ihre Auswahl", steps: "So geht's", box: "Lieferumfang", dimensions: "Abmessungen", scan: "Scannen für mehr Infos", reviews: "Kundenstimmen", certs: "Zertifikate", compare: "Modelle im Vergleich", before: "Vorher", after: "Nachher" },
  pt: { sku: "Ref.", closeUp: "Em detalhe", specs: "Especificações", features: "Destaques", gallery: "De todos os ângulos", variants: "Escolha o seu", steps: "Como usar", box: "Na caixa", dimensions: "Dimensões", scan: "Leia para saber mais", reviews: "O que dizem os clientes", certs: "Certificações", compare: "Compare os modelos", before: "Antes", after: "Depois" },
  ru: { sku: "Артикул", closeUp: "Детали", specs: "Характеристики", features: "Преимущества", gallery: "Со всех сторон", variants: "Варианты", steps: "Как пользоваться", box: "Комплектация", dimensions: "Размеры", scan: "Сканируйте, чтобы узнать больше", reviews: "Отзывы покупателей", certs: "Сертификаты", compare: "Сравнение моделей", before: "До", after: "После" },
  ar: { sku: "رقم الطراز", closeUp: "عن قرب", specs: "المواصفات", features: "أبرز المزايا", gallery: "من كل الزوايا", variants: "اختر ما يناسبك", steps: "طريقة الاستخدام", box: "محتويات العلبة", dimensions: "الأبعاد", scan: "امسح لمعرفة المزيد", reviews: "آراء العملاء", certs: "الشهادات", compare: "مقارنة الطرازات", before: "قبل", after: "بعد" },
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
  /** Subtitles of what is said in the clip, read from its sound on this machine (speech.ts), in this language. */
  speech?: Language;
  /** What is said, written down (opm speech --write): seconds in the source file and the line. Translated with the product. */
  transcript?: { start: number; end: number; text: string; at?: number[]; who?: number }[];
  /** How the clip is cropped to the format: undefined follows the product ("auto"). */
  framing?: "center" | { x: number; y: number };
  /** Tightened: the parts of the file that are played, one after another (pauses cut). `length` is their total. */
  spans?: { start: number; end: number }[];
  /** Seconds of pauses cut out by tightening. */
  cutPauses?: number;
  /** false: no punch-in at the cuts tightening makes (by default every other part is 8% closer). */
  punchIn?: false;
  /** false: stay on the speaker (by default a long talking clip cuts to product photos now and then). */
  cutaways?: false;
  /** false: keep the sound as recorded (by default the background noise under someone talking is taken down). */
  denoise?: false;
  /** Who speaks in the clip, shown as a name bar. Given by the user (people.csv), never guessed. */
  speaker?: { name: string; title?: string };
  /** Several people talking (opm setup speakers): their names in the order they first speak; the bar follows the transcript's "who". */
  speakers?: { name: string; title?: string }[];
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

export interface Review {
  text: string;
  author?: string;
  /** Stars, 1 to 5, as given by the reviewer. */
  rating?: number;
  source?: string;
}

export interface Cert {
  name: string;
  image?: ResolvedImage;
  note?: string;
}

export interface Compare {
  columns: string[];
  rows: { label: string; values: string[] }[];
  /** Column to highlight (0-based), usually the product in the video. */
  highlight?: number;
}

export interface BeforeAfter {
  before: ResolvedImage;
  after: ResolvedImage;
  caption?: string;
}

/** A brand sting before the opener or after the closer: the user's own video or image. */
export interface Bumper extends ResolvedImage {
  kind: "video" | "image";
  /** Scene length, seconds. */
  duration: number;
  /** For video: where to start in the file. */
  start: number;
  sound: boolean;
  fit: "contain" | "cover";
}

/** A scene the user wrote in HTML and CSS. */
export interface CustomScene {
  id: string;
  file: ResolvedImage;
  duration: number;
  /** Put the scene right after this shot; otherwise it goes where "custom" is in the shot order. */
  after?: ShotId;
  /** Text for {{text.key}} placeholders (translatable). */
  text: Record<string, string>;
}

export const TRANSITIONS = ["lift", "fade", "slide", "zoom", "cut"] as const;
export type Transition = (typeof TRANSITIONS)[number];

/** A theme file: a built-in style plus the user's own palette, motion, transition and CSS. */
export interface Theme {
  file: string;
  name?: string;
  extends: StyleId;
  speed: number;
  distance: number;
  ease: Record<string, string>;
  transition: Transition;
  css: string;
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
    /** The logo (or the brand name) small in a corner of the footage scenes; absent: top-right. */
    watermark?: Corner | false;
  };
  hero: ResolvedImage;
  gallery: ResolvedImage[];
  details: DetailImage[];
  features: string[];
  specs: Spec[];
  cta?: { headline: string; detail?: string; url?: string; qrLogo?: boolean };
  clips: Clip[];
  /** Index in `clips` of the hook: a few seconds of the strongest line, played before the opener (it is not played again with the other clips). */
  hook?: number;
  /** Title and description for post.txt when this video has its own (a short): instead of the product's tagline, features and specs. */
  post?: { title?: string; description?: string };
  variants: Variant[];
  steps: Step[];
  box?: { items: string[]; image?: ResolvedImage };
  dimensions?: Dimensions;
  promo?: { text: string; detail?: string };
  reviews: Review[];
  certs: Cert[];
  compare?: Compare;
  beforeAfter?: BeforeAfter;
  bumpers: { open?: Bumper; close?: Bumper };
  customScenes: CustomScene[];
  hashtags: string[];
  theme?: Theme;
  /** Names of the versions defined in product.json, and the one this product was built for. */
  versions?: string[];
  version?: string;
  shots?: ShotId[];
  language: Language;
  labels: Labels;
  style: StyleId;
  /** Target video length in seconds; absent keeps the default length of each shot. */
  duration?: number;
  music?: Music;
  /** Music made for the video when there is no music file: absent means on, in the style's mood. */
  soundtrack?: Soundtrack | false;
  /** Whooshes at the scene changes: absent means on. */
  sfx?: Sfx | false;
  /** Word-by-word captions of the voiceover burned into the picture. */
  captions?: Captions;
  /**
   * "footage": a video built on footage. The opener and closer show the hero picture full frame
   * under a large title instead of the product card, and clip scenes run as long as their footage
   * (up to 8 s) instead of 4.5 s.
   */
  layout?: "footage";
  voiceover?: Voiceover;
  cutout?: Cutout;
  /** Footage from different cameras: color and sound level brought together (absent: on). */
  matchClips?: false;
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
  "hook",
  "post",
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
  "reviews",
  "certs",
  "compare",
  "beforeAfter",
  "bumpers",
  "customScenes",
  "hashtags",
  "theme",
  "versions",
  "voiceover",
  "cutout",
  "matchClips",
  "keepClips",
  "soundtrack",
  "sfx",
  "captions",
  "layout",
]);

/** Fields a brand kit (brand.json) may set for every product that uses it. */
const KIT_FIELDS = ["brand", "style", "language", "labels", "music", "soundtrack", "sfx", "captions", "layout", "duration", "cta", "shots", "theme", "bumpers", "certs", "hashtags", "customScenes", "voiceover", "cutout", "matchClips"];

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
    kit = readJson(abs);
  } catch (e) {
    ctx.err(where, `${abs} is not valid JSON: ${(e as Error).message}`);
    return raw;
  }
  if (!isObject(kit)) {
    ctx.err(where, `${abs} must contain a JSON object`);
    return raw;
  }
  const kitDir = path.dirname(abs);
  const absPath = (v: unknown) => {
    if (isTemplateRef(v)) {
      try {
        return resolveTemplateRef(v, kitDir);
      } catch (e) {
        ctx.err(where, (e as Error).message);
        return undefined;
      }
    }
    return typeof v === "string" && v.trim() && !/^[a-z]+:\/\//i.test(v) ? path.resolve(kitDir, v.trim()) : v;
  };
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
    if (key === "theme") v = absPath(v);
    if (key === "bumpers" && isObject(v)) {
      v = Object.fromEntries(Object.entries(v).map(([k, b]) => [k, isObject(b) ? { ...b, src: absPath(b.src) } : absPath(b)]));
    }
    if (key === "customScenes" && Array.isArray(v)) v = v.map((c) => (isObject(c) && c.file !== undefined ? { ...c, file: absPath(c.file) } : c));
    if (key === "certs" && Array.isArray(v)) v = v.map((c) => (isObject(c) && c.image !== undefined ? { ...c, image: absPath(c.image) } : c));
    if (key === "brand" && isObject(v) && isObject(raw.brand)) {
      const colors = isObject(v.colors) || isObject(raw.brand.colors) ? { ...(isObject(v.colors) ? v.colors : {}), ...(isObject(raw.brand.colors) ? raw.brand.colors : {}) } : undefined;
      out.brand = { ...v, ...raw.brand, ...(colors ? { colors } : {}) };
    } else if (key === "voiceover" && raw.voiceover === true && isObject(v)) {
      // "voiceover": true in the product (or --voiceover on) takes the kit's voice settings.
      out[key] = v;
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

function parseColors(ctx: Ctx, raw: unknown, base: BrandColors, style: StyleId, themeName?: string): BrandColors {
  const colors = { ...base };
  if (raw === undefined || raw === null) {
    ctx.warn("brand.colors", themeName ? `not set; using the colors of the theme ${themeName}` : `not set; using the ${style} style palette`);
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
const TRANSLATABLE = ["name", "tagline", "features", "specs", "cta", "labels", "images", "variants", "steps", "box", "dimensions", "promo", "clips", "brand", "reviews", "certs", "compare", "beforeAfter", "customScenes", "hashtags", "voiceover"];

/** Fields a version may change. */
const VERSIONABLE = ["style", "theme", "duration", "shots", "tagline", "cta", "promo", "music", "soundtrack", "sfx", "captions", "layout", "labels", "hashtags", "voiceover", "cutout", "keepClips", "hook", "post"];

export interface ValidateOptions {
  /** brand.json to use when the product names none (batch: the folder's brand.json). */
  defaultKit?: string;
  /** Make the video in this language, from the product's `translations`. */
  lang?: string;
  /** Make this version, from the product's `versions`. */
  version?: string;
  /** Fields set on the command line: a version does not change them. */
  keep?: string[];
  /** --voice: speak with this voice (turns the voiceover on). */
  voice?: string;
}

/**
 * Team template references ("@acme/harbor", "@acme" for its brand kit) in the fields that take a
 * file, turned into absolute paths before anything else reads them.
 */
function resolveRefs(ctx: Ctx, raw: Record<string, unknown>): Record<string, unknown> {
  const fix = (v: unknown, where: string): unknown => {
    if (!isTemplateRef(v)) return v;
    try {
      return resolveTemplateRef(v, ctx.baseDir);
    } catch (e) {
      ctx.err(where, (e as Error).message);
      return undefined;
    }
  };
  const src = (v: unknown, where: string): unknown => (isObject(v) ? { ...v, src: fix(v.src, `${where}.src`) } : fix(v, where));
  const out: Record<string, unknown> = { ...raw };
  if (raw.brandKit !== undefined) out.brandKit = fix(raw.brandKit, "brandKit");
  if (raw.theme !== undefined) out.theme = fix(raw.theme, "theme");
  if (raw.music !== undefined) out.music = src(raw.music, "music");
  if (isObject(raw.brand)) {
    const b: Record<string, unknown> = { ...raw.brand };
    if (b.logo !== undefined) b.logo = fix(b.logo, "brand.logo");
    if (isObject(b.fonts)) b.fonts = Object.fromEntries(Object.entries(b.fonts).map(([k, f]) => [k, fix(f, `brand.fonts.${k}`)]));
    out.brand = b;
  }
  if (isObject(raw.bumpers)) out.bumpers = Object.fromEntries(Object.entries(raw.bumpers).map(([k, b]) => [k, src(b, `bumpers.${k}`)]));
  if (Array.isArray(raw.customScenes)) out.customScenes = raw.customScenes.map((c, i) => (isObject(c) ? { ...c, file: fix(c.file, `customScenes[${i}].file`) } : c));
  if (Array.isArray(raw.versions)) out.versions = raw.versions.map((v, i) => (isObject(v) ? { ...v, ...(v.theme !== undefined ? { theme: fix(v.theme, `versions[${i}].theme`) } : {}), ...(v.music !== undefined ? { music: src(v.music, `versions[${i}].music`) } : {}) } : v));
  return out;
}

/** Validate an already-parsed product object. `baseDir` is where relative asset paths are resolved. */
export function validateProduct(rawInput: unknown, baseDir: string, opts: ValidateOptions = {}): ValidationResult {
  const ctx = new Ctx(path.resolve(baseDir));
  if (!isObject(rawInput)) {
    ctx.err("$", "product.json must contain a JSON object");
    return { ok: false, errors: ctx.errors, warnings: ctx.warnings };
  }
  let raw = resolveRefs(ctx, rawInput);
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
          for (const k of Object.keys(t)) if (!TRANSLATABLE.includes(k) && k !== "machineTranslated") ctx.warn(`translations.${lang}.${k}`, `not a translatable field, ignored. Translatable: ${TRANSLATABLE.join(", ")}`);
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
    // opm translate marks what a language model wrote until a person has checked it
    const mt = t.machineTranslated;
    if (mt) {
      const by = isObject(mt) && typeof mt.by === "string" ? ` by ${mt.by}` : "";
      const check = isObject(mt) && Array.isArray(mt.check) && mt.check.length ? `; ${mt.check.length} text(s) to look at first: ${mt.check.slice(0, 3).join("; ")}` : "";
      ctx.warn(`translations.${opts.lang}`, `machine translated${by}: have someone who reads this language check it, then delete "machineTranslated"${check}`);
    }
  }
  // versions: named sets of overrides, applied after the translation so a version can change the language's text too
  const versionNames: string[] = [];
  if (raw.versions !== undefined && raw.versions !== null) {
    if (!Array.isArray(raw.versions)) ctx.err("versions", 'must be an array like [{"name": "calm", "style": "minimal"}]');
    else {
      if (raw.versions.length > LIMITS.versions) ctx.err("versions", `has ${raw.versions.length} items; at most ${LIMITS.versions}`);
      raw.versions.forEach((v, i) => {
        if (!isObject(v) || typeof v.name !== "string" || !/^[a-z0-9][a-z0-9-]{0,23}$/.test(v.name)) {
          return ctx.err(`versions[${i}].name`, "is required: lowercase letters, digits and dashes, up to 24 characters (it becomes a folder name)");
        }
        if (versionNames.includes(v.name)) return ctx.err(`versions[${i}].name`, `"${v.name}" is used twice`);
        versionNames.push(v.name);
        for (const k of Object.keys(v)) if (k !== "name" && !VERSIONABLE.includes(k)) ctx.warn(`versions[${i}].${k}`, `a version cannot change this, ignored. Versions can set: ${VERSIONABLE.join(", ")}`);
      });
    }
  }
  if (opts.version) {
    const v = Array.isArray(raw.versions) ? raw.versions.find((x) => isObject(x) && x.name === opts.version) : undefined;
    if (!isObject(v)) {
      ctx.err("versions", `no version "${opts.version}" in this product (has: ${versionNames.join(", ") || "none"})`);
      return { ok: false, errors: ctx.errors, warnings: ctx.warnings };
    }
    const picked = Object.fromEntries(Object.entries(v).filter(([k]) => VERSIONABLE.includes(k) && !(opts.keep ?? []).includes(k)));
    raw = { ...raw, ...picked };
  }
  for (const key of Object.keys(raw)) {
    if (!KNOWN_TOP.has(key)) ctx.warn(key, "unknown field, ignored");
  }
  // keepClips (usually from a version, such as a short teaser): only these clips, by number from 1, in this order
  if (raw.keepClips !== undefined && raw.keepClips !== null) {
    const n = Array.isArray(raw.clips) ? raw.clips.length : 0;
    const k = raw.keepClips;
    if (!Array.isArray(k) || !k.length || k.some((x) => !Number.isInteger(x) || (x as number) < 1 || (x as number) > n) || new Set(k).size !== k.length) {
      ctx.err("keepClips", `must list clip numbers from 1 to ${n}, each once, like [1, 3]`);
    } else {
      const keep = k as number[];
      raw = { ...raw, clips: keep.map((x) => (raw.clips as unknown[])[x - 1]) };
      // the voiceover's lines for clips follow their clips to their new numbers
      const vo = raw.voiceover;
      if (isObject(vo) && isObject(vo.script)) {
        const script: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(vo.script)) {
          const m = key.match(/^clip-(\d+)$/);
          if (!m) script[key] = val;
          else if (keep.includes(Number(m[1]))) script[`clip-${keep.indexOf(Number(m[1])) + 1}`] = val;
        }
        raw = { ...raw, voiceover: { ...vo, script } };
      }
    }
  }
  const theme = parseTheme(ctx, raw.theme);

  const name = optString(ctx, raw, "name", "name", LIMITS.name);
  if (!name) ctx.err("name", "is required");
  const sku = optString(ctx, raw, "sku", "sku", LIMITS.sku);
  const tagline = optString(ctx, raw, "tagline", "tagline", LIMITS.tagline);

  // brand
  let brandName: string | undefined;
  let logo: ResolvedImage | undefined;
  let fonts: Product["brand"]["fonts"];
  let look: Look | undefined;
  let watermark: Corner | false | undefined;
  // style comes first: its palette fills brand colors the product does not set
  let style: StyleId = theme?.theme.extends ?? "classic";
  if (raw.style !== undefined && raw.style !== null) {
    if (typeof raw.style === "string" && (STYLE_IDS as readonly string[]).includes(raw.style)) style = raw.style as StyleId;
    else ctx.err("style", `must be one of ${STYLE_IDS.join(", ")}, got ${JSON.stringify(raw.style)}`);
    if (theme && raw.style !== theme.theme.extends) ctx.warn("style", `"${raw.style}" is used under the theme instead of the theme's own base style "${theme.theme.extends}"`);
  }
  const palette = { ...STYLES[style].palette, ...(theme?.colors ?? {}) };
  let colors = { ...palette };
  const brand = raw.brand;
  if (brand === undefined || brand === null) {
    ctx.warn("brand", `not set; no logo or brand name will be shown and the ${style} style colors are used`);
  } else if (!isObject(brand)) {
    ctx.err("brand", "must be an object");
  } else {
    brandName = optString(ctx, brand, "name", "brand.name", LIMITS.brandName);
    logo = resolveImage(ctx, brand.logo, "brand.logo", "logo");
    colors = parseColors(ctx, brand.colors, palette, style, theme?.colors ? (theme.theme.name ?? "file") : undefined);
    if (brand.watermark !== undefined && brand.watermark !== null && brand.watermark !== true) {
      if (brand.watermark === false || (CORNERS as readonly unknown[]).includes(brand.watermark)) watermark = brand.watermark as Corner | false;
      else ctx.err("brand.watermark", `must be true, false or a corner (${CORNERS.join(", ")}), got ${JSON.stringify(brand.watermark)}`);
    }
    for (const key of Object.keys(brand)) if (!["name", "logo", "colors", "fonts", "look", "watermark"].includes(key)) ctx.warn(`brand.${key}`, "unknown field, ignored");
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

  if (theme) {
    if (!fonts && theme.fonts) fonts = theme.fonts;
    if (theme.look) look = { ...theme.look, ...(look ?? {}) };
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
      for (const key of Object.keys(raw.cta)) if (!["headline", "detail", "url", "qrLogo"].includes(key)) ctx.warn(`cta.${key}`, "unknown field, ignored");
      const qrLogo = raw.cta.qrLogo;
      if (qrLogo !== undefined && typeof qrLogo !== "boolean") ctx.err("cta.qrLogo", "must be true or false");
      if (qrLogo === true && !url) ctx.warn("cta.qrLogo", "has no effect without cta.url");
      if (url && !/^(https?:\/\/|mailto:|tel:)\S+$/i.test(url)) ctx.err("cta.url", `must start with https://, http://, mailto: or tel:, got ${JSON.stringify(url)}`);
      if (headline) {
        cta = { headline };
        if (detail) cta.detail = detail;
        if (url) cta.url = url;
        if (url && raw.cta.qrLogo === true) cta.qrLogo = true;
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
      // A folder is a music library: the track that fits the video's mood is picked from it.
      const dirAbs = typeof m.src === "string" && m.src.trim() ? path.resolve(ctx.baseDir, m.src.trim()) : undefined;
      const isDir = !!dirAbs && existsSync(dirAbs) && statSync(dirAbs).isDirectory();
      let library: Music["library"];
      let file: ResolvedImage | undefined;
      if (isDir) {
        const want = typeof m.mood === "string" && (MOODS as readonly string[]).includes(m.mood) ? (m.mood as Mood)
          : isObject(raw.soundtrack) && typeof raw.soundtrack.mood === "string" && (MOODS as readonly string[]).includes(raw.soundtrack.mood) ? (raw.soundtrack.mood as Mood)
          : typeof raw.soundtrack === "string" && (MOODS as readonly string[]).includes(raw.soundtrack) ? (raw.soundtrack as Mood)
          : STYLE_MOOD[style] ?? "upbeat";
        if (m.mood !== undefined && m.mood !== null && !(MOODS as readonly unknown[]).includes(m.mood)) ctx.err("music.mood", `must be one of ${MOODS.join(", ")}, got ${JSON.stringify(m.mood)}`);
        const tracks = listTracks(dirAbs!);
        const pick = pickTrack(tracks, want, seedOf(`${isObject(raw.brand) ? raw.brand.name ?? "" : ""}|${raw.name ?? ""}`), typeof raw.duration === "number" ? raw.duration : 30);
        if (!pick) ctx.err("music.src", `no music in "${m.src}": put .mp3, .m4a, .wav or .ogg tracks (at least 5 s) in the folder`);
        else {
          file = { input: path.relative(ctx.baseDir, pick.track.file).split(path.sep).join("/"), absPath: pick.track.file };
          library = { dir: String(m.src), why: pick.why, tracks: tracks.length };
        }
      } else file = resolveFile(ctx, m.src, "music.src", AUDIO_EXTENSIONS, "audio");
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
        if (!["src", "volume", "start", "fadeIn", "fadeOut", "beatSync", "mood"].includes(key)) ctx.warn(`music.${key}`, "unknown field, ignored");
      }
      const volume = num("volume", 0.8, 0, 2);
      const start = num("start", 0, 0, 3600);
      const fadeIn = num("fadeIn", 1, 0, 10);
      const fadeOut = num("fadeOut", 2, 0, 10);
      // a library track: its beat is not known in advance, so cuts follow it unless asked not to
      let beatSync = isDir;
      if (m.beatSync !== undefined && m.beatSync !== null) {
        if (typeof m.beatSync !== "boolean") ctx.err("music.beatSync", `must be true or false, got ${JSON.stringify(m.beatSync)}`);
        else beatSync = m.beatSync;
      }
      if (file) music = { ...file, beatSync, volume, start, fadeIn, fadeOut, ...(library ? { library } : {}) };
    }
  }

  const soundtrack = parseSoundtrack(ctx, raw.soundtrack);
  const sfx = parseSfx(ctx, raw.sfx);
  const captions = parseCaptions(ctx, raw.captions);
  let layout: Product["layout"];
  if (raw.layout !== undefined && raw.layout !== null && raw.layout !== "product") {
    if (raw.layout === "footage") layout = "footage";
    else ctx.err("layout", `must be "footage" (opener and closer on the full-frame picture, clips at their own length) or "product", got ${JSON.stringify(raw.layout)}`);
  }
  const voiceover = parseVoiceover(ctx, raw.voiceover, opts.voice);
  let cutout: Cutout | undefined;
  if (raw.cutout !== undefined && raw.cutout !== null && raw.cutout !== false) {
    if (raw.cutout === true || raw.cutout === "cluttered") cutout = "cluttered";
    else if (raw.cutout === "all") cutout = "all";
    else ctx.err("cutout", `must be true (photos without a plain background), "all" (every photo that is not already cut out) or false, got ${JSON.stringify(raw.cutout)}`);
  }

  if (raw.matchClips !== undefined && raw.matchClips !== null && typeof raw.matchClips !== "boolean") ctx.err("matchClips", "must be true or false");
  // "hook": a clip like the others (usually a few seconds of one), played first, before the opener.
  let hookIndex: number | undefined;
  if (raw.hook !== undefined && raw.hook !== null) {
    const clipsIn = Array.isArray(raw.clips) ? raw.clips : [];
    if (!isObject(raw.hook)) ctx.err("hook", 'must be a clip: {"src": "talk.mp4", "start": 61.2, "duration": 3, "sound": true}');
    else if (!clipsIn.length) ctx.warn("hook", "a hook goes before the opener of a video with clips; this one has none, so it is left out");
    else if (clipsIn.length >= LIMITS.clips) ctx.warn("hook", `the video already has ${LIMITS.clips} clips, the most it takes; the hook is left out`);
    else {
      hookIndex = clipsIn.length;
      raw = { ...raw, clips: [...clipsIn, raw.hook] };
    }
  }
  const extra = parseExtras(ctx, raw);
  const more = parseMore(ctx, raw);
  if (more.customScenes.some((c) => c.after && shots && !shots.includes(c.after))) {
    for (const c of more.customScenes) if (c.after && shots && !shots.includes(c.after)) ctx.warn(`customScenes`, `"${c.id}" goes after "${c.after}", which is not in shots; it is placed where "custom" is`);
  }
  if (cta?.qrLogo && !logo) ctx.warn("cta.qrLogo", "needs brand.logo; the QR code is plain");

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
    ...more,
    baseDir: ctx.baseDir,
  };
  if (theme) product.theme = theme.theme;
  if (versionNames.length) product.versions = versionNames;
  if (opts.version) product.version = opts.version;
  if (fonts) product.brand.fonts = fonts;
  if (look) product.brand.look = look;
  if (translations.length) product.translations = translations;
  if (duration !== undefined) product.duration = duration;
  if (music) product.music = music;
  if (soundtrack !== undefined) product.soundtrack = soundtrack;
  if (sfx !== undefined) product.sfx = sfx;
  if (captions) product.captions = captions;
  if (layout) product.layout = layout;
  if (hookIndex !== undefined && extra.clips.length === hookIndex + 1) product.hook = hookIndex;
  if (raw.post !== undefined && raw.post !== null) {
    const po = raw.post;
    if (!isObject(po) || Object.keys(po).some((k) => k !== "title" && k !== "description")) ctx.err("post", 'must be {"title": "...", "description": "..."}');
    else {
      const title = optString(ctx, po, "title", "post.title", 100);
      const description = optString(ctx, po, "description", "post.description", 2000);
      if (title || description) product.post = { ...(title ? { title } : {}), ...(description ? { description } : {}) };
    }
  }
  if (voiceover) product.voiceover = voiceover;
  if (cutout) product.cutout = cutout;
  if (raw.matchClips === false) product.matchClips = false;
  if (watermark !== undefined) product.brand.watermark = watermark;
  if (sku) product.sku = sku;
  if (tagline) product.tagline = tagline;
  if (brandName) product.brand.name = brandName;
  if (logo) product.brand.logo = logo;
  if (cta) product.cta = cta;
  if (shots) product.shots = shots;
  return { ok: true, product, errors: [], warnings: ctx.warnings };
}

const VOICE_ENGINE_IDS = ["auto", "system", "local", "command", "http"] as const;
const SCRIPT_KEY = /^(intro|clips|gallery|variants|dimensions|steps|box|detail|specs|features|outro|beforeafter|compare|reviews|certs|custom|spotlight-[1-9]|clip-[1-9]|custom-[a-z0-9-]+)$/;

function parseVoiceover(ctx: Ctx, rawV: unknown, voice?: string): Voiceover | undefined {
  let v = rawV;
  if (voice !== undefined) v = isObject(v) ? { ...v, voice } : { voice };
  if (v === undefined || v === null || v === false) return undefined;
  if (v === true) v = {};
  if (typeof v === "string") v = { voice: v };
  if (!isObject(v)) {
    ctx.err("voiceover", 'must be true, false or an object like {"engine": "auto", "voice": "kokoro", "speed": 1}');
    return undefined;
  }
  only(ctx, v, "voiceover", ["engine", "voice", "speed", "volume", "duck", "script", "command", "url", "model", "instructions"]);
  const out: Voiceover = { engine: "auto", speed: 1, volume: 1, duck: 0.35, script: {} };
  if (v.engine !== undefined && v.engine !== null) {
    if (!(VOICE_ENGINE_IDS as readonly unknown[]).includes(v.engine)) ctx.err("voiceover.engine", `must be one of ${VOICE_ENGINE_IDS.join(", ")}, got ${JSON.stringify(v.engine)}`);
    else out.engine = v.engine as Voiceover["engine"];
  }
  for (const k of ["voice", "command", "url", "model", "instructions"] as const) {
    const x = v[k];
    if (x === undefined || x === null || x === "") continue;
    if (typeof x !== "string") ctx.err(`voiceover.${k}`, `must be a string, got ${JSON.stringify(x)}`);
    else out[k] = x.trim();
  }
  const num = (k: "speed" | "volume" | "duck", lo: number, hi: number) => {
    const x = v[k];
    if (x === undefined || x === null) return;
    if (typeof x !== "number" || !Number.isFinite(x) || x < lo || x > hi) ctx.err(`voiceover.${k}`, `must be a number from ${lo} to ${hi}, got ${JSON.stringify(x)}`);
    else out[k] = x;
  };
  num("speed", 0.5, 2);
  num("volume", 0, 2);
  num("duck", 0, 1);
  if (v.url && !/^https?:\/\//i.test(String(v.url))) ctx.err("voiceover.url", "must start with http:// or https://");
  if (out.engine === "command" && !out.command) ctx.err("voiceover.command", 'is required with engine "command", e.g. "piper --model voices/en.onnx --output_file {out}"');
  if (out.command && !out.command.includes("{out}")) ctx.err("voiceover.command", "must contain {out}, where the program writes its WAV file");
  if (v.script !== undefined && v.script !== null) {
    if (!isObject(v.script)) ctx.err("voiceover.script", 'must be an object like {"intro": "...", "outro": "..."}');
    else
      for (const [k, x] of Object.entries(v.script)) {
        if (!SCRIPT_KEY.test(k)) {
          ctx.warn(`voiceover.script.${k}`, "not a shot or scene id, ignored (use intro, features, spotlight-1, specs, outro, ...)");
          continue;
        }
        if (x === false || x === "" || x === null) out.script[k] = false;
        else if (typeof x !== "string") ctx.err(`voiceover.script.${k}`, `must be text or false, got ${JSON.stringify(x)}`);
        else if (x.length > 400) ctx.err(`voiceover.script.${k}`, `has ${x.length} characters; at most 400 per scene`);
        else out.script[k] = x;
      }
  }
  return out;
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

/** A clip's "framing": "auto" (or nothing) follows the product, "center" keeps the middle, {x, y} holds a point. */
function parseFraming(ctx: Ctx, v: unknown, p: string): Clip["framing"] {
  if (v === undefined || v === null || v === "auto") return undefined;
  if (v === "center") return "center";
  const unit = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
  if (isObject(v) && unit(v.x) && unit(v.y) && Object.keys(v).every((k) => k === "x" || k === "y")) return { x: v.x as number, y: v.y as number };
  ctx.err(p, `must be "auto", "center" or {"x": 0-1, "y": 0-1} (where the product is, as a share of the frame), got ${JSON.stringify(v)}`);
  return undefined;
}

/** Footage, variants, steps, box contents, dimensions and the promo badge. */
function parseExtras(ctx: Ctx, raw: Record<string, unknown>): Extras {
  const out: Extras = { clips: [], variants: [], steps: [] };

  list(ctx, raw.clips, "clips", LIMITS.clips, '{"src": "assets/clip.mp4"} objects').forEach((item, i) => {
    const p = `clips[${i}]`;
    const o = typeof item === "string" ? { src: item } : item;
    if (!isObject(o)) return ctx.err(p, 'must be a video path or {"src": ..., "start": 0, "duration": 4, "caption": ..., "sound": false, "speech": false}');
    only(ctx, o, p, ["src", "start", "duration", "caption", "sound", "speech", "transcript", "framing", "speaker", "tighten", "punchIn", "cutaways", "denoise", "speakers"]);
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
    if (o.speech !== undefined && typeof o.speech !== "boolean" && !(LANGUAGES as readonly unknown[]).includes(o.speech)) ctx.err(`${p}.speech`, `must be true, false or the language spoken in the clip (${LANGUAGES.join(", ")})`);
    const framing = parseFraming(ctx, o.framing, `${p}.framing`);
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
    if (o.speech === true || typeof o.speech === "string") {
      // true: people speak the product's language; a code: they speak that one (kept in translated versions)
      if (info.audio) clip.speech = typeof o.speech === "string" ? (o.speech as Language) : ((typeof raw.language === "string" && (LANGUAGES as readonly string[]).includes(raw.language) ? raw.language : "en") as Language);
      else ctx.warn(`${p}.speech`, `"${file.input}" has no sound track; no speech subtitles`);
    }
    if (o.transcript !== undefined) {
      if (!Array.isArray(o.transcript)) ctx.err(`${p}.transcript`, 'must be a list of {"start": 1.2, "end": 3.4, "text": "..."} (seconds in the video file)');
      else {
        const lines: NonNullable<Clip["transcript"]> = [];
        o.transcript.forEach((l, k) => {
          const q = `${p}.transcript[${k}]`;
          if (!isObject(l) || typeof l.start !== "number" || typeof l.end !== "number" || !(l.end > l.start) || typeof l.text !== "string" || !l.text.trim()) return ctx.err(q, 'must be {"start": seconds, "end": seconds after start, "text": "what is said"}');
          // "at": when each word starts (written by opm quotes when the recognizer timed the words), for captions
          const at = Array.isArray(l.at) && l.at.every((x) => typeof x === "number" && Number.isFinite(x)) ? (l.at as number[]) : undefined;
          const who = Number.isInteger(l.who) && (l.who as number) >= 1 ? (l.who as number) : undefined;
          lines.push({ start: l.start, end: l.end, text: l.text.trim().slice(0, 200), ...(at ? { at } : {}), ...(who ? { who } : {}) });
        });
        if (lines.length) clip.transcript = lines.sort((a, b) => a.start - b.start);
      }
    }
    if (framing) clip.framing = framing;
    if (o.tighten !== undefined && typeof o.tighten !== "boolean") ctx.err(`${p}.tighten`, "must be true or false");
    if (o.punchIn !== undefined && typeof o.punchIn !== "boolean") ctx.err(`${p}.punchIn`, "must be true or false");
    if (o.punchIn === false) clip.punchIn = false;
    if (o.cutaways !== undefined && typeof o.cutaways !== "boolean") ctx.err(`${p}.cutaways`, "must be true or false");
    if (o.cutaways === false) clip.cutaways = false;
    if (o.denoise !== undefined && typeof o.denoise !== "boolean") ctx.err(`${p}.denoise`, "must be true or false");
    if (o.denoise === false) clip.denoise = false;
    // Someone speaking, written down: the pauses between what is said are cut down to a breath.
    if (clip.sound && clip.transcript && o.tighten !== false) {
      const spans = tightSpans(clip.transcript, clip.start, clip.length);
      if (spans) {
        const kept = Math.round(spans.reduce((t, x) => t + x.end - x.start, 0) * 100) / 100;
        clip.cutPauses = Math.round((clip.length - kept) * 10) / 10;
        clip.spans = spans;
        clip.length = kept;
      }
    }
    if (o.speakers !== undefined && o.speakers !== null) {
      const list = Array.isArray(o.speakers) ? o.speakers : [];
      const people = list.map((sp) => (typeof sp === "string" ? { name: sp } : sp)).filter((sp): sp is { name: string; title?: string } => isObject(sp) && typeof sp.name === "string" && !!sp.name.trim() && (sp.title === undefined || typeof sp.title === "string"));
      if (!Array.isArray(o.speakers) || people.length !== list.length || !people.length) ctx.err(`${p}.speakers`, 'must list the people in the order they first speak: ["Dana Lee", {"name": "Li Wei", "title": "CTO"}]');
      else clip.speakers = people.slice(0, 6).map((sp) => ({ name: sp.name.trim().slice(0, LIMITS.speakerName), ...(sp.title?.trim() ? { title: sp.title.trim().slice(0, LIMITS.speakerTitle) } : {}) }));
    }
    if (o.speaker !== undefined && o.speaker !== null && o.speaker !== "") {
      const sp = typeof o.speaker === "string" ? { name: o.speaker } : o.speaker;
      if (!isObject(sp) || typeof sp.name !== "string" || !sp.name.trim() || (sp.title !== undefined && typeof sp.title !== "string") || Object.keys(sp).some((k) => k !== "name" && k !== "title")) {
        ctx.err(`${p}.speaker`, 'must be a name or {"name": "Dana Lee", "title": "Head of Product"}');
      } else {
        clip.speaker = { name: sp.name.trim().slice(0, LIMITS.speakerName) };
        const t = typeof sp.title === "string" ? sp.title.trim() : "";
        if (t) clip.speaker.title = t.slice(0, LIMITS.speakerTitle);
        if (sp.name.trim().length > LIMITS.speakerName) ctx.warn(`${p}.speaker.name`, `longer than ${LIMITS.speakerName} characters; cut`);
        if (t.length > LIMITS.speakerTitle) ctx.warn(`${p}.speaker.title`, `longer than ${LIMITS.speakerTitle} characters; cut`);
      }
    }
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
    raw = readJson(abs);
  } catch (e) {
    return {
      ok: false,
      errors: [{ path: "$", message: `${abs} is not valid JSON: ${(e as Error).message}` }],
      warnings: [],
    };
  }
  let keep: string[] = [];
  if (overrides && typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const r = raw as Record<string, unknown>;
    // "on" flags (--voiceover on, --cutout) keep the product's own settings when it has them.
    const set = Object.fromEntries(Object.entries(overrides).filter(([k, v]) => v !== undefined && !(v === true && (k === "voiceover" || k === "cutout") && r[k] !== undefined && r[k] !== null && r[k] !== false)));
    keep = Object.keys(set);
    raw = { ...raw, ...set };
  }
  return validateProduct(raw, path.dirname(abs), { ...opts, keep: [...(opts.keep ?? []), ...keep] });
}

export function formatIssues(result: ValidationResult): string {
  const lines: string[] = [];
  for (const e of result.errors) lines.push(`  error   ${e.path}: ${e.message}`);
  for (const w of result.warnings) lines.push(`  warning ${w.path}: ${w.message}`);
  return lines.join("\n");
}

type More = Pick<Product, "reviews" | "certs" | "compare" | "beforeAfter" | "bumpers" | "customScenes" | "hashtags">;

/** Reviews, certifications, model comparison, before/after, brand bumpers, custom scenes and hashtags. */
function parseMore(ctx: Ctx, raw: Record<string, unknown>): More {
  const out: More = { reviews: [], certs: [], bumpers: {}, customScenes: [], hashtags: [] };

  list(ctx, raw.reviews, "reviews", LIMITS.reviews, '{"text": ..., "author": ...} objects').forEach((item, i) => {
    const p = `reviews[${i}]`;
    const o = typeof item === "string" ? { text: item } : item;
    if (!isObject(o)) return ctx.err(p, 'must be {"text": "What the customer wrote", "author": "Name", "rating": 5}');
    only(ctx, o, p, ["text", "author", "rating", "source"]);
    const text = optString(ctx, o, "text", `${p}.text`, LIMITS.reviewText);
    if (!text) return ctx.err(`${p}.text`, "is required");
    const r: Review = { text };
    const author = optString(ctx, o, "author", `${p}.author`, LIMITS.reviewAuthor);
    const source = optString(ctx, o, "source", `${p}.source`, LIMITS.reviewAuthor);
    if (author) r.author = author;
    if (source) r.source = source;
    if (o.rating !== undefined && o.rating !== null) {
      if (typeof o.rating !== "number" || !Number.isInteger(o.rating * 2) || o.rating < 1 || o.rating > 5) ctx.err(`${p}.rating`, `must be 1 to 5 (halves allowed), got ${JSON.stringify(o.rating)}`);
      else r.rating = o.rating;
    }
    out.reviews.push(r);
  });
  if (out.reviews.length) ctx.warn("reviews", "shown as written; use only real reviews you have permission to quote");

  list(ctx, raw.certs, "certs", LIMITS.certs, '{"name": ..., "image": ...} objects').forEach((item, i) => {
    const p = `certs[${i}]`;
    const o = typeof item === "string" ? { name: item } : item;
    if (!isObject(o)) return ctx.err(p, 'must be a name or {"name": "CE", "image": "assets/ce.svg", "note": "EN 60598"}');
    only(ctx, o, p, ["name", "image", "note"]);
    const name = optString(ctx, o, "name", `${p}.name`, LIMITS.certName);
    if (!name) return ctx.err(`${p}.name`, "is required");
    const c: Cert = { name };
    const image = resolveImage(ctx, o.image, `${p}.image`);
    const note = optString(ctx, o, "note", `${p}.note`, LIMITS.certNote);
    if (image) c.image = image;
    if (note) c.note = note;
    out.certs.push(c);
  });

  if (raw.compare !== undefined && raw.compare !== null) {
    const c = raw.compare;
    if (!isObject(c)) ctx.err("compare", 'must be {"columns": ["Model A", "Model B"], "rows": [{"label": "Capacity", "values": ["500 ml", "750 ml"]}]}');
    else {
      only(ctx, c, "compare", ["columns", "rows", "highlight"]);
      const columns: string[] = [];
      list(ctx, c.columns, "compare.columns", LIMITS.compareColumns, "model names").forEach((v, i) => {
        const t = optString(ctx, { v }, "v", `compare.columns[${i}]`, LIMITS.compareCell);
        if (t) columns.push(t);
        else ctx.err(`compare.columns[${i}]`, "is empty");
      });
      if (columns.length < 2) ctx.err("compare.columns", "needs 2 or 3 models");
      const rows: Compare["rows"] = [];
      list(ctx, c.rows, "compare.rows", LIMITS.compareRows, '{"label": ..., "values": [...]} objects').forEach((r, i) => {
        const p = `compare.rows[${i}]`;
        if (!isObject(r)) return ctx.err(p, 'must be {"label": ..., "values": [...]}');
        only(ctx, r, p, ["label", "values"]);
        const label = optString(ctx, r, "label", `${p}.label`, LIMITS.specLabel);
        if (!label) return ctx.err(`${p}.label`, "is required");
        if (!Array.isArray(r.values) || r.values.length !== columns.length) return ctx.err(`${p}.values`, `needs one value per model (${columns.length})`);
        const values = r.values.map((v, j) => optString(ctx, { v: typeof v === "number" ? String(v) : v }, "v", `${p}.values[${j}]`, LIMITS.compareCell) ?? "–");
        rows.push({ label, values });
      });
      if (rows.length === 0) ctx.err("compare.rows", "needs at least one row");
      let highlight: number | undefined;
      if (c.highlight !== undefined && c.highlight !== null) {
        if (typeof c.highlight !== "number" || !Number.isInteger(c.highlight) || c.highlight < 0 || c.highlight >= columns.length) ctx.err("compare.highlight", `must be a column number from 0 to ${columns.length - 1}`);
        else highlight = c.highlight;
      }
      if (columns.length >= 2 && rows.length) out.compare = highlight === undefined ? { columns, rows } : { columns, rows, highlight };
    }
  }

  if (raw.beforeAfter !== undefined && raw.beforeAfter !== null) {
    const b = raw.beforeAfter;
    if (!isObject(b)) ctx.err("beforeAfter", 'must be {"before": "assets/before.jpg", "after": "assets/after.jpg", "caption": ...}');
    else {
      only(ctx, b, "beforeAfter", ["before", "after", "caption"]);
      const before = resolveImage(ctx, b.before, "beforeAfter.before", "details");
      const after = resolveImage(ctx, b.after, "beforeAfter.after", "details");
      if (!b.before) ctx.err("beforeAfter.before", "is required");
      if (!b.after) ctx.err("beforeAfter.after", "is required");
      const caption = optString(ctx, b, "caption", "beforeAfter.caption", LIMITS.detailCaption);
      if (before && after) {
        const sa = imageSize(before.absPath);
        const sb = imageSize(after.absPath);
        if (sa && sb && Math.abs(sa.width / sa.height - sb.width / sb.height) > 0.02) ctx.warn("beforeAfter", "the two photos have different shapes; use the same framing so the wipe lines up");
        out.beforeAfter = caption ? { before, after, caption } : { before, after };
      }
    }
  }

  if (raw.bumpers !== undefined && raw.bumpers !== null) {
    if (!isObject(raw.bumpers)) ctx.err("bumpers", 'must be {"open": "assets/logo-sting.mp4", "close": "assets/end-card.png"}');
    else {
      only(ctx, raw.bumpers, "bumpers", ["open", "close"]);
      for (const k of ["open", "close"] as const) {
        const p = `bumpers.${k}`;
        const v = raw.bumpers[k];
        if (v === undefined || v === null) continue;
        const o = typeof v === "string" ? { src: v } : v;
        if (!isObject(o)) {
          ctx.err(p, 'must be a path or {"src": ..., "duration": 2.5, "fit": "contain", "sound": false}');
          continue;
        }
        only(ctx, o, p, ["src", "duration", "start", "fit", "sound"]);
        const file = resolveFile(ctx, o.src, `${p}.src`, [...VIDEO_EXTENSIONS, ...IMAGE_EXTENSIONS], "video or image");
        if (!o.src) ctx.err(`${p}.src`, "is required");
        if (!file) continue;
        const kind = (VIDEO_EXTENSIONS as readonly string[]).includes(path.extname(file.absPath).toLowerCase()) ? "video" : "image";
        const num = (key: string) => {
          const n = o[key];
          if (n === undefined || n === null) return undefined;
          if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
            ctx.err(`${p}.${key}`, `must be a number of seconds, got ${JSON.stringify(n)}`);
            return undefined;
          }
          return n;
        };
        const start = num("start") ?? 0;
        let duration = num("duration");
        if (duration !== undefined && (duration < 1 || duration > 6)) {
          ctx.err(`${p}.duration`, "must be 1 to 6 seconds");
          continue;
        }
        let sound = false;
        if (kind === "video") {
          const info = probeMedia(file.absPath);
          if (!info) {
            ctx.err(`${p}.src`, `could not read "${file.input}" as a video. Video bumpers need FFmpeg (ffprobe)`);
            continue;
          }
          const avail = info.duration - start;
          if (avail < 1) {
            ctx.err(`${p}.start`, `leaves ${avail.toFixed(1)}s of "${file.input}"; a bumper needs at least 1 second`);
            continue;
          }
          duration = Math.floor(Math.min(duration ?? Math.min(avail, 4), avail, 6) * 10) / 10;
          sound = o.sound === true && info.audio;
          if (o.sound === true && !info.audio) ctx.warn(`${p}.sound`, `"${file.input}" has no sound track`);
        } else {
          duration ??= 2;
          if (o.sound !== undefined) ctx.warn(`${p}.sound`, "an image has no sound, ignored");
          resolveImage(ctx, o.src, `${p}.src`);
        }
        let fit: Bumper["fit"] = "contain";
        if (o.fit !== undefined && o.fit !== null) {
          if (o.fit !== "contain" && o.fit !== "cover") ctx.err(`${p}.fit`, 'must be "contain" (whole frame visible, brand background around it) or "cover" (fills the frame, edges cropped)');
          else fit = o.fit;
        }
        out.bumpers[k] = { ...file, kind, duration, start, sound, fit };
      }
    }
  }

  list(ctx, raw.customScenes, "customScenes", LIMITS.customScenes, '{"id": ..., "file": "scenes/my-scene.html"} objects').forEach((item, i) => {
    const p = `customScenes[${i}]`;
    if (!isObject(item)) return ctx.err(p, 'must be {"id": "warranty", "file": "scenes/warranty.html", "duration": 4}');
    only(ctx, item, p, ["id", "file", "duration", "after", "text"]);
    if (typeof item.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,23}$/.test(item.id)) return ctx.err(`${p}.id`, "is required: lowercase letters, digits and dashes, up to 24 characters");
    if (out.customScenes.some((c) => c.id === item.id)) return ctx.err(`${p}.id`, `"${item.id}" is used twice`);
    const file = resolveFile(ctx, item.file, `${p}.file`, [".html", ".htm"], "scene");
    if (!item.file) ctx.err(`${p}.file`, "is required");
    let duration = 4;
    if (item.duration !== undefined && item.duration !== null) {
      if (typeof item.duration !== "number" || !Number.isFinite(item.duration) || item.duration < 2 || item.duration > 10) ctx.err(`${p}.duration`, "must be 2 to 10 seconds");
      else duration = item.duration;
    }
    let after: ShotId | undefined;
    if (item.after !== undefined && item.after !== null) {
      if (typeof item.after !== "string" || !(SHOT_IDS as readonly string[]).includes(item.after) || item.after === "custom") ctx.err(`${p}.after`, `must be a shot id: ${SHOT_IDS.filter((x) => x !== "custom").join(", ")}`);
      else after = item.after as ShotId;
    }
    const text: Record<string, string> = {};
    if (item.text !== undefined && item.text !== null) {
      if (!isObject(item.text)) ctx.err(`${p}.text`, 'must be an object like {"headline": "Two-year warranty"}');
      else
        for (const [k, v] of Object.entries(item.text)) {
          if (!/^[A-Za-z][\w-]*$/.test(k)) {
            ctx.err(`${p}.text.${k}`, "keys are letters, digits, _ and -");
            continue;
          }
          const t = optString(ctx, { v }, "v", `${p}.text.${k}`, LIMITS.customText);
          if (t) text[k] = t;
        }
    }
    if (!file) return;
    const size = statSync(file.absPath).size;
    if (size > 200 * 1024) return ctx.err(`${p}.file`, `"${file.input}" is ${Math.round(size / 1024)} KB; a scene file is at most 200 KB (put images in separate files)`);
    const html = readFileSync(file.absPath, "utf8").replace(/<!--[\s\S]*?-->/g, "");
    for (const m of html.matchAll(/\{\{\s*text\.([\w-]+)\s*\}\}/g)) if (!(m[1]! in text)) ctx.err(`${p}.text`, `"${file.input}" uses {{text.${m[1]}}} but text.${m[1]} is not set`);
    if (/<script(?![^>]*\bdata-opm-motion\b)/i.test(html)) ctx.err(`${p}.file`, `"${file.input}" has a <script>; only <script data-opm-motion> blocks with timeline lines are allowed`);
    if (/\bhttps?:\/\//i.test(html.replace(/xmlns(:\w+)?="[^"]*"/g, ""))) ctx.warn(`${p}.file`, `"${file.input}" links to the internet; renders are offline, so put files next to the scene instead`);
    const c: CustomScene = { id: item.id, file, duration, text };
    if (after) c.after = after;
    out.customScenes.push(c);
  });

  list(ctx, raw.hashtags, "hashtags", LIMITS.hashtags, "short words").forEach((h, i) => {
    const t = optString(ctx, { h }, "h", `hashtags[${i}]`, LIMITS.hashtag);
    if (!t) return;
    const tag = t.replace(/^#/, "").replace(/\s+/g, "");
    if (!tag) return ctx.err(`hashtags[${i}]`, "is empty");
    if (/[#,]/.test(tag)) return ctx.err(`hashtags[${i}]`, `"${t}" should be one tag without # or commas`);
    out.hashtags.push(tag);
  });
  return out;
}

/** Read a theme file: base style, colors, motion, transition, look, fonts and extra CSS. */
function parseTheme(ctx: Ctx, raw: unknown): { theme: Theme; colors?: Partial<BrandColors>; look?: Look; fonts?: Product["brand"]["fonts"] } | undefined {
  if (raw === undefined || raw === null) return undefined;
  const file = resolveFile(ctx, raw, "theme", [".json"], "theme");
  if (!file) return undefined;
  let t: unknown;
  try {
    t = readJson(file.absPath);
  } catch (e) {
    ctx.err("theme", `${file.absPath} is not valid JSON: ${(e as Error).message}`);
    return undefined;
  }
  if (!isObject(t)) {
    ctx.err("theme", `${file.absPath} must contain a JSON object`);
    return undefined;
  }
  const where = `theme (${file.input})`;
  only(ctx, t, where, ["$schema", "name", "description", "extends", "colors", "motion", "transition", "look", "fonts", "css"]);
  const dir = path.dirname(file.absPath);
  const sub = new Ctx(dir);
  let ext: StyleId = "classic";
  if (t.extends !== undefined && t.extends !== null) {
    if (typeof t.extends === "string" && (STYLE_IDS as readonly string[]).includes(t.extends)) ext = t.extends as StyleId;
    else sub.err("extends", `must be one of ${STYLE_IDS.join(", ")}`);
  }
  const theme: Theme = { file: file.absPath, extends: ext, speed: 1, distance: 1, ease: {}, transition: "lift", css: "" };
  if (typeof t.name === "string" && t.name.trim()) theme.name = t.name.trim().slice(0, 40);
  let colors: Partial<BrandColors> | undefined;
  if (t.colors !== undefined && t.colors !== null) {
    if (!isObject(t.colors)) sub.err("colors", 'must be like {"primary": "#123456"}');
    else {
      colors = {};
      for (const [k, v] of Object.entries(t.colors)) {
        if (!(k in DEFAULT_COLORS)) sub.warn(`colors.${k}`, "unknown color key, ignored");
        else if (typeof v !== "string" || !HEX.test(v.trim())) sub.err(`colors.${k}`, `must be a hex color, got ${JSON.stringify(v)}`);
        else colors[k as keyof BrandColors] = normalizeHex(v.trim());
      }
    }
  }
  if (t.motion !== undefined && t.motion !== null) {
    if (!isObject(t.motion)) sub.err("motion", 'must be like {"speed": 1.2, "distance": 0.8, "ease": {"power3.out": "expo.out"}}');
    else {
      only(sub, t.motion, "motion", ["speed", "distance", "ease"]);
      const m = t.motion;
      if (m.speed !== undefined) {
        if (typeof m.speed !== "number" || m.speed < 0.5 || m.speed > 2) sub.err("motion.speed", "must be 0.5 (fast) to 2 (slow)");
        else theme.speed = m.speed;
      }
      if (m.distance !== undefined) {
        if (typeof m.distance !== "number" || m.distance < 0 || m.distance > 2) sub.err("motion.distance", "must be 0 (no travel) to 2");
        else theme.distance = m.distance;
      }
      if (m.ease !== undefined) {
        if (!isObject(m.ease)) sub.err("motion.ease", 'must map eases, like {"power3.out": "expo.out"}');
        else
          for (const [from, to] of Object.entries(m.ease)) {
            if (typeof to !== "string" || !/^[a-z]+(\.(in|out|inOut))?(\([\d.,\s]*\))?$/i.test(to) || !/^[a-z]+(\.(in|out|inOut))?(\([\d.,\s]*\))?$/i.test(from)) sub.err(`motion.ease.${from}`, `must be a GSAP ease name like "expo.out", got ${JSON.stringify(to)}`);
            else theme.ease[from] = to;
          }
      }
    }
  }
  if (t.transition !== undefined && t.transition !== null) {
    if (typeof t.transition !== "string" || !(TRANSITIONS as readonly string[]).includes(t.transition)) sub.err("transition", `must be one of ${TRANSITIONS.join(", ")}`);
    else theme.transition = t.transition as Transition;
  }
  let look: Look | undefined;
  if (t.look !== undefined && t.look !== null) {
    if (!isObject(t.look)) sub.err("look", 'must be like {"radius": 12, "shadow": "soft", "motion": "calm"}');
    else {
      look = {};
      const l = t.look;
      if (typeof l.radius === "number" && l.radius >= 0 && l.radius <= 60) look.radius = l.radius;
      else if (l.radius !== undefined) sub.err("look.radius", "must be 0 to 60");
      if (l.shadow === "none" || l.shadow === "soft" || l.shadow === "strong") look.shadow = l.shadow;
      else if (l.shadow !== undefined) sub.err("look.shadow", "must be none, soft or strong");
      if (l.motion === "calm" || l.motion === "normal" || l.motion === "lively") look.motion = l.motion;
      else if (l.motion !== undefined) sub.err("look.motion", "must be calm, normal or lively");
    }
  }
  let fonts: Product["brand"]["fonts"];
  if (t.fonts !== undefined && t.fonts !== null) {
    if (!isObject(t.fonts)) sub.err("fonts", 'must be like {"heading": "fonts/Brand-Bold.woff2"}');
    else {
      fonts = {};
      for (const k of ["heading", "body"] as const) {
        const f = resolveFile(sub, t.fonts[k], `fonts.${k}`, FONT_EXTENSIONS, "font");
        if (f) fonts[k] = f;
      }
      if (!fonts.heading && !fonts.body) fonts = undefined;
    }
  }
  if (t.css !== undefined && t.css !== null) {
    const css = resolveFile(sub, t.css, "css", [".css"], "stylesheet");
    if (css) {
      const text = readFileSync(css.absPath, "utf8");
      if (text.length > 100 * 1024) sub.err("css", `"${css.input}" is over 100 KB`);
      else if (/@import|url\(\s*['"]?https?:/i.test(text)) sub.err("css", `"${css.input}" loads files from the internet (@import or url(http...)); renders are offline. Keep fonts and images next to the theme and use brand.fonts`);
      else theme.css = text;
    }
  }
  for (const e of sub.errors) ctx.err(`${where}.${e.path}`, e.message);
  for (const w of sub.warnings) ctx.warn(`${where}.${w.path}`, w.message);
  if (sub.errors.length) return undefined;
  return { theme, colors, look, fonts };
}

function volumeOf(ctx: Ctx, field: string, v: unknown, def: number): number {
  if (v === undefined || v === null) return def;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 2) {
    ctx.err(field, `must be a number from 0 to 2, got ${JSON.stringify(v)}`);
    return def;
  }
  return v;
}

/** "soundtrack": true / false / "auto" / a mood name / {"mood": "calm", "volume": 0.8}. */
function parseSoundtrack(ctx: Ctx, raw: unknown): Soundtrack | false | undefined {
  if (raw === undefined || raw === null || raw === true || raw === "auto") return undefined;
  if (raw === false || raw === "off") return false;
  const o = typeof raw === "string" ? { mood: raw } : raw;
  if (!isObject(o)) {
    ctx.err("soundtrack", `must be true, false, a mood (${MOODS.join(", ")}) or an object {"mood": "calm", "volume": 0.8}`);
    return undefined;
  }
  for (const key of Object.keys(o)) if (!["mood", "volume"].includes(key)) ctx.warn(`soundtrack.${key}`, "unknown field, ignored");
  const out: Soundtrack = { volume: volumeOf(ctx, "soundtrack.volume", o.volume, 0.8) };
  if (o.mood !== undefined && o.mood !== null && o.mood !== "auto") {
    if (!(MOODS as readonly unknown[]).includes(o.mood)) ctx.err(typeof raw === "string" ? "soundtrack" : "soundtrack.mood", `must be one of ${MOODS.join(", ")}, got ${JSON.stringify(o.mood)}`);
    else out.mood = o.mood as Mood;
  }
  return out;
}

/** "sfx": true / false / {"volume": 0.5}. */
function parseSfx(ctx: Ctx, raw: unknown): Sfx | false | undefined {
  if (raw === undefined || raw === null || raw === true) return undefined;
  if (raw === false) return false;
  if (!isObject(raw)) {
    ctx.err("sfx", `must be true, false or an object {"volume": 0.5}`);
    return undefined;
  }
  for (const key of Object.keys(raw)) if (key !== "volume") ctx.warn(`sfx.${key}`, "unknown field, ignored");
  return { volume: volumeOf(ctx, "sfx.volume", raw.volume, 0.5) };
}

/** "captions": true / false / {"position": "middle", "size": 1.2}. */
function parseCaptions(ctx: Ctx, raw: unknown): Captions | undefined {
  if (raw === undefined || raw === null || raw === false) return undefined;
  if (raw === true) return { position: "bottom", size: 1 };
  if (!isObject(raw)) {
    ctx.err("captions", `must be true, false or an object {"position": "bottom", "size": 1}`);
    return undefined;
  }
  for (const key of Object.keys(raw)) if (!["position", "size"].includes(key)) ctx.warn(`captions.${key}`, "unknown field, ignored");
  const out: Captions = { position: "bottom", size: 1 };
  if (raw.position !== undefined) {
    if (raw.position !== "bottom" && raw.position !== "middle") ctx.err("captions.position", `must be "bottom" or "middle", got ${JSON.stringify(raw.position)}`);
    else out.position = raw.position;
  }
  if (raw.size !== undefined) {
    if (typeof raw.size !== "number" || !(raw.size >= 0.6 && raw.size <= 1.6)) ctx.err("captions.size", `must be a number from 0.6 to 1.6, got ${JSON.stringify(raw.size)}`);
    else out.size = raw.size;
  }
  return out;
}
