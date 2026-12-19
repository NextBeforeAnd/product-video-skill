import { RTL_LANGUAGES, type Music, type Product } from "./schema.ts";
import { SHOTS, type ShotId } from "./shots.ts";
import { readableOn, rgba, inkOn, luminance, mix } from "./color.ts";
import type { Scene } from "./plan.ts";
import { STYLES, styleMotion } from "./styles.ts";
import { positionKeys, type FramePoint } from "./framing.ts";

export type Format = "landscape" | "portrait" | "square" | "feed";
export const FORMATS: Record<Format, { width: number; height: number; label: string }> = {
  landscape: { width: 1920, height: 1080, label: "16:9" },
  portrait: { width: 1080, height: 1920, label: "9:16" },
  square: { width: 1080, height: 1080, label: "1:1" },
  feed: { width: 1080, height: 1350, label: "4:5" },
};

/** Pick a value per format: [16:9, 9:16, 1:1]. 4:5 uses the 1:1 value (same width, more height). */
function by<T>(f: Format, landscape: T, portrait: T, square: T): T {
  return f === "landscape" ? landscape : f === "portrait" ? portrait : square;
}

/** Asset file names inside the generated project, relative to its root. */
export interface AssetMap {
  hero: string;
  logo?: string;
  details: string[];
  gallery: string[];
  /** Background color of photos shot on a plain background, by asset path; they are framed on a card. */
  photoBg?: Record<string, string>;
  /** Footage, already trimmed and converted to H.264. */
  clips?: { src: string; sound: boolean; size?: { width: number; height: number }; path?: FramePoint[]; cutaways?: Cutaway[]; voices?: Voice[] }[];
  variants?: string[];
  steps?: string[];
  box?: string;
  /** Size-drawing photo, with its pixel aspect and the product's box inside it (fractions). */
  dims?: { src: string; aspect: number; content: { x: number; y: number; w: number; h: number } };
  /** QR code SVG for cta.url. */
  qr?: string;
  /** Brand font files copied into fonts/. */
  fonts?: { heading?: string; body?: string };
  /** Certification marks, by cert index (undefined: no image, the name is shown in a seal). */
  certs?: (string | undefined)[];
  beforeAfter?: { before: string; after: string; aspect: number };
  /** Brand bumpers, already converted (video) or copied (image). */
  bumpers?: { open?: { src: string; kind: "video" | "image"; sound: boolean }; close?: { src: string; kind: "video" | "image"; sound: boolean } };
  /** The user's own scenes: processed HTML and motion lines, by custom scene id. */
  custom?: Record<string, { html: string; motion: string[] }>;
}

/** Who speaks when in a clip scene (seconds into the scene; who from 1), for name bars that follow the speaker. */
export interface Voice {
  who: number;
  start: number;
  end: number;
}

/** A product photo shown over a clip for a moment while its sound goes on (seconds into the scene). */
export interface Cutaway {
  src: string;
  at: number;
  duration: number;
}

/** Class and style that put an opaque photo on a card of its own background color. */
function onCard(a: AssetMap, src: string): string {
  const bg = a.photoBg?.[src];
  return bg ? ` on-card" style="--photo-bg:${bg}` : "";
}

export interface RenderInput {
  product: Product;
  scenes: Scene[];
  format: Format;
  assets: AssetMap;
  fps: number;
  /** @font-face rules and the families they define, from prepareFonts(). */
  fonts?: { css: string; families: string[] };
  /** Background music, already copied (and looped if needed) into the project. */
  music?: Pick<Music, "volume" | "start" | "fadeIn" | "fadeOut"> & { src: string };
  /** Voiceover track, as long as the video, already placed and mixed. */
  voice?: { src: string; volume: number };
  /** Sound effects track (whooshes at the scene changes), as long as the video. */
  sfx?: { src: string; volume: number };
  /** Word-by-word captions: their composition file and CSS (captions.ts). */
  captions?: { html: string; css: string };
}

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * A text box that shrinks its font (from max to min px) until the text fits in `lines` lines.
 * The box height is fixed at lines × lineHeight × max, so a smaller font fits more lines.
 */
/** Line-height multiplier for the current build: Arabic script needs taller lines than Latin. */
let lineScale = 1;

function fit(tag: string, cls: string, text: string, max: number, min: number, lines: number, lhBase = 1.1): string {
  const lh = +(lhBase * lineScale).toFixed(3);
  const h = Math.ceil(lines * lh * max + 0.12 * max);
  return `<${tag} class="fit ${cls}" data-fit-max="${max}" data-fit-min="${min}" style="font-size:${max}px;line-height:${lh};max-height:${h}px">${esc(text)}</${tag}>`;
}

interface Built {
  html: string;
  /** GSAP calls; `T` is the scene start in seconds, `D` its duration, `S` its CSS id selector. */
  motion: string[];
}

const pad2 = (n: number) => String(n + 1).padStart(2, "0");

function logoBlock(p: Product, a: AssetMap, cls: string): string {
  if (a.logo) return `<div class="${cls}"><img src="${esc(a.logo)}" alt="${esc(p.brand.name ?? "Logo")}" /></div>`;
  if (p.brand.name) return `<div class="${cls} logo-text" data-layout-allow-safe-zone>${esc(p.brand.name)}</div>`;
  return "";
}

function heroFrame(a: AssetMap, cls: string, alt: string): string {
  return `<div class="hero-frame ${cls}"><div class="halo"></div><div class="floor"></div><img class="product-img${onCard(a, a.hero)}" src="${esc(a.hero)}" alt="${esc(alt)}" /></div>`;
}

// ---------------------------------------------------------------- shots

/** The hero picture full frame under a dark gradient, for "layout": "footage". */
function bleed(a: AssetMap, alt: string): string {
  return `<div class="bleed"><img class="bleed-img" src="${esc(a.hero)}" alt="${esc(alt)}" /></div><div class="bleed-shade"></div>`;
}

/** Opener for "layout": "footage": the picture full frame, a large title over it. */
function introFull(p: Product, a: AssetMap, f: Format): Built {
  const html = `
    ${bleed(a, p.name)}
    ${logoBlock(p, a, "brand-logo bleed-logo")}
    <div class="bleed-copy">
      <div class="bar"></div>
      ${fit("h1", "bleed-title", p.name, by(f, 132, 92, 104), 48, 3, 1.05)}
      ${p.tagline ? fit("p", "bleed-tagline", p.tagline, by(f, 46, 42, 38), 28, 2, 1.25) : ""}
      ${p.promo ? promoBadge(p.promo, "promo-inline") : ""}
    </div>`;
  const motion = [
    `tl.fromTo(S+" .bleed-img",{scale:1.12},{scale:1,duration:D,ease:"none"},T) /*keep-time*/`,
    `tl.fromTo(S+" .bleed-shade",{opacity:0.6},{opacity:1,duration:0.8,ease:"power2.out"},T)`,
    `tl.fromTo(S+" .bleed-copy .bar",{scaleX:0},{scaleX:1,duration:0.7,ease:"power3.inOut"},T+0.2)`,
    `tl.fromTo(S+" .bleed-title",{opacity:0,y:60},{opacity:1,y:0,duration:0.9,ease:"power3.out"},T+0.3)`,
    `tl.fromTo(S+" .bleed-tagline",{opacity:0,y:30},{opacity:1,y:0,duration:0.7,ease:"power2.out"},T+0.7)`,
    `tl.fromTo(S+" .bleed-logo",{opacity:0},{opacity:1,duration:0.6},T+0.5)`,
    `tl.fromTo(S+" .promo",{opacity:0,scale:0.7},{opacity:1,scale:1,duration:0.5,ease:"back.out(2)"},T+1)`,
  ];
  return { html, motion };
}

/** Closer for "layout": "footage": the picture full frame, name and call to action over it. */
function outroFull(p: Product, a: AssetMap, f: Format): Built {
  const qr = a.qr;
  const html = `
    ${bleed(a, p.name)}
    <div class="bleed-copy bleed-close${qr ? " has-qr" : ""}">
      ${logoBlock(p, a, "outro-logo bleed-logo-close")}
      ${fit("h2", "bleed-title", p.name, by(f, 104, 92, 84), 44, 2, 1.08)}
      ${p.cta ? `<div class="cta">${fit("div", "cta-headline", p.cta.headline, by(f, 40, 38, 36), 28, 2, 1.2)}</div>` : ""}
      ${p.cta?.detail ? fit("div", "bleed-tagline", p.cta.detail, by(f, 36, 34, 32), 26, 2, 1.25) : ""}
      ${qr ? `<div class="bleed-qr"><div class="qr-tile"><img class="qr-img" src="${esc(qr)}" alt="QR code" />${p.cta?.qrLogo && a.logo ? `<div class="qr-logo"><img src="${esc(a.logo)}" alt="" /></div>` : ""}</div>${fit("div", "bleed-scan", p.labels.scan, 28, 22, 2, 1.2)}</div>` : ""}
    </div>`;
  const motion = [
    `tl.fromTo(S+" .bleed-img",{scale:1},{scale:1.1,duration:D,ease:"none"},T) /*keep-time*/`,
    `tl.fromTo(S+" .bleed-shade",{opacity:0.4},{opacity:1,duration:0.8,ease:"power2.out"},T)`,
    `tl.fromTo(S+" .bleed-close > *",{opacity:0,y:40},{opacity:1,y:0,duration:0.7,stagger:0.15,ease:"power3.out"},T+0.3)`,
  ];
  return { html, motion };
}

function intro(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  if (p.layout === "footage") return introFull(p, a, f);
  const L = f !== "portrait";
  // The promo badge sits on the photo; in 9:16 it stays with the text, inside the safe area.
  const promo = p.promo ? promoBadge(p.promo, f === "portrait" ? "promo-inline" : "promo-sticker") : "";
  const html = `
    ${logoBlock(p, a, "brand-logo")}
    ${heroFrame(a, "intro-hero", p.name)}
    <div class="intro-copy">
      ${p.sku ? `<div class="eyebrow">${esc(p.labels.sku)} ${esc(p.sku)}</div>` : ""}
      ${fit("h1", "title", p.name, by(f, 88, 80, 58), 40, 3, 1.12)}
      ${p.tagline ? fit("p", "tagline", p.tagline, by(f, 38, 36, 32), 28, 2, 1.25) : ""}
      <div class="bar"></div>
      ${f === "portrait" ? promo : ""}
    </div>
    ${f === "portrait" ? "" : promo}`;
  const motion = [
    `tl.fromTo(S+" .halo",{opacity:0.5,scale:0.8},{opacity:1,scale:1,duration:1.2,ease:"power3.out"},T)`,
    `tl.fromTo(S+" .floor",{opacity:0,scaleX:0.4},{opacity:1,scaleX:1,duration:1,ease:"power3.out"},T+0.3)`,
    `tl.fromTo(S+" .intro-hero .product-img",{opacity:1,y:${L ? 50 : 70},scale:0.95},{opacity:1,y:0,scale:1,duration:1.1,ease:"power3.out"},T)`,
    `tl.to(S+" .intro-hero .product-img",{scale:1.035,duration:D-1.6,ease:"none"},T+1.6)`,
    `tl.fromTo(S+" .brand-logo",{opacity:0,y:-16},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.25)`,
    `tl.fromTo(S+" .eyebrow",{opacity:0,y:18},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.4)`,
    `tl.fromTo(S+" .title",{opacity:0.45,y:24},{opacity:1,y:0,duration:0.8,ease:"power3.out"},T)`,
    `tl.fromTo(S+" .tagline",{opacity:0,y:24},{opacity:1,y:0,duration:0.7,ease:"power2.out"},T+0.6)`,
    `tl.fromTo(S+" .bar",{scaleX:0},{scaleX:1,duration:0.7,ease:"power3.inOut"},T+0.75)`,
    `tl.fromTo(S+" .promo",{opacity:0,scale:0.6},{opacity:1,scale:1,duration:0.6,ease:"back.out(2)"},T+1)`,
  ];
  return { html, motion };
}

function promoBadge(pr: NonNullable<Product["promo"]>, cls: string): string {
  return `<div class="promo ${cls}">${fit("div", "promo-text", pr.text, cls === "promo-sticker" ? 54 : 44, 28, 1, 1.05)}${pr.detail ? fit("div", "promo-detail", pr.detail, cls === "promo-sticker" ? 26 : 28, 22, cls === "promo-sticker" ? 3 : 2, 1.15) : ""}</div>`;
}

function detail(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const L = f !== "portrait";
  const n = Math.min(a.details.length, 2);
  const caption = (i: number, max: number, lines: number) => {
    const min = Math.min(30, max);
    const c = p.details[i]?.caption;
    return c ? `<figcaption><span class="num">${pad2(i)}</span>${fit("span", "caption", c, max, Math.max(28, min - 2), lines, 1.2)}</figcaption>` : "";
  };
  const card = (src: string, i: number) =>
    `<div class="detail-card${onCard(a, src)}"><img class="product-img" src="${esc(src)}" alt="${esc(p.details[i]?.caption ?? p.name + " detail")}" /></div>`;
  const srcs = a.details.slice(0, 2);
  // 16:9 puts each caption beside/below its card. 9:16 keeps all text in the upper safe area,
  // so captions form a numbered list above the cards.
  const body = L
    ? `<div class="detail-grid count-${n}">${srcs
        .map((src, i) => `<figure class="detail-item">${card(src, i)}${caption(i, n === 1 ? by(f, 46, 38, 34) : by(f, 38, 38, 30), n === 1 ? by(f, 4, 2, 2) : by(f, 2, 2, 3))}</figure>`)
        .join("")}</div>`
    : `<div class="detail-body"><div class="detail-captions">${srcs.map((_, i) => caption(i, 38, 2)).join("")}</div>
    <div class="detail-grid count-${n}">${srcs.map((src, i) => card(src, i)).join("")}</div></div>`;
  const html = `
    <header class="scene-head">
      <div class="eyebrow">${esc(p.labels.closeUp)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>
    ${body}`;
  const motion = [
    `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
    `tl.fromTo(S+" .detail-card",{opacity:0,y:60},{opacity:1,y:0,duration:0.9,stagger:0.25,ease:"power3.out"},T+0.25)`,
    `tl.fromTo(S+" .detail-card .product-img",{scale:1.06},{scale:1,duration:1.4,stagger:0.25,ease:"power2.out"},T+0.25)`,
    `tl.to(S+" .detail-grid",{scale:1.025,duration:D-1.2,ease:"none"},T+1.1)`,
    `tl.fromTo(S+" figcaption",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.25,ease:"power2.out"},T+0.6)`,
  ];
  return { html, motion };
}

function specs(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const L = f !== "portrait";
  const rows = p.specs
    .map(
      (s) => `<div class="spec-row"><div class="rule"></div>${fit("div", "spec-label", s.label, 28, 28, 2, 1.2)}${fit("div", "spec-value", s.value, by(f, 38, 36, 32), 28, by(f, 2, 2, 3), 1.18)}</div>`,
    )
    .join("");
  const html = `
    ${heroFrame(a, "specs-hero", p.name)}
    <div class="specs-panel">
      <div class="eyebrow">${esc(p.labels.specs)}</div>
      ${fit("h2", "head-name", p.name, by(f, 52, 48, 38), 30, by(f, 2, 2, 3), 1.14)}
      <div class="spec-list rows-${p.specs.length}">${rows}</div>
    </div>`;
  const motion = [
    `tl.fromTo(S+" .halo",{opacity:0,scale:0.7},{opacity:1,scale:1,duration:1,ease:"power3.out"},T)`,
    `tl.fromTo(S+" .floor",{opacity:0},{opacity:1,duration:0.8},T+0.2)`,
    `tl.fromTo(S+" .specs-hero .product-img",{opacity:0,${L ? "x:-70" : "y:60"}},{opacity:1,${L ? "x:0" : "y:0"},duration:1,ease:"power3.out"},T+0.1)`,
    `tl.fromTo(S+" .specs-panel .eyebrow, "+S+" .specs-panel .head-name",{opacity:0,y:24},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.3)`,
    `tl.fromTo(S+" .spec-row .rule",{scaleX:0},{scaleX:1,duration:0.6,stagger:0.12,ease:"power2.inOut"},T+0.6)`,
    `tl.fromTo(S+" .spec-label, "+S+" .spec-value",{opacity:0,y:16},{opacity:1,y:0,duration:0.5,stagger:0.06,ease:"power2.out"},T+0.7)`,
    `tl.to(S+" .specs-hero .product-img",{scale:1.04,duration:D-1.6,ease:"none"},T+1.6)`,
  ];
  return { html, motion };
}

function features(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const L = f !== "portrait";
  const n = p.features.length;
  const max = by(f, n <= 2 ? 48 : 42, n <= 2 ? 42 : n === 3 ? 36 : 32, n <= 2 ? 40 : 34);
  const cards = p.features
    .map(
      (t, i) => `<div class="feature-card"><div class="badge">${pad2(i)}</div>${fit("p", "feature-text", t, max, by(f, 30, 28, 28), 3, 1.18)}</div>`,
    )
    .join("");
  const html = `
    <header class="scene-head">
      <div class="eyebrow">${esc(p.labels.features)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>
    <div class="feature-grid count-${n}">${cards}</div>
    ${L ? "" : heroFrame(a, "features-hero", p.name)}`;
  const motion = [
    `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
    `tl.fromTo(S+" .feature-card",{opacity:0,${L ? "y:50" : "x:-60"},scale:0.97},{opacity:1,${L ? "y:0" : "x:0"},scale:1,duration:0.8,stagger:0.22,ease:"power3.out"},T+0.35)`,
    `tl.fromTo(S+" .features-hero .product-img",{opacity:0,y:80},{opacity:1,y:0,duration:1,ease:"power3.out"},T+0.2)`,
    `tl.fromTo(S+" .badge",{opacity:0,scale:0.7},{opacity:1,scale:1,duration:0.5,stagger:0.22,ease:"back.out(2)"},T+0.5)`,
    `tl.to(S+" .feature-grid",{scale:1.015,duration:D-2,ease:"none"},T+2)`,
    `tl.to(S+" .features-hero .product-img",{scale:1.04,duration:D-1.6,ease:"none"},T+1.6)`,
  ];
  return { html, motion };
}

function outro(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  if (p.layout === "footage") return outroFull(p, a, f);
  // 9:16 and 4:5 have room for the product (or the QR code) under the closing text.
  const L = f === "landscape" || f === "square";
  const qr = a.qr;
  // In 9:16 and 4:5 the scan hint stays with the text above the code, inside the safe area.
  const scan = qr ? fit("div", "qr-label", p.labels.scan, by(f, 30, 28, 26), 22, 2, 1.2) : "";
  const lower = qr
    ? `<div class="outro-qr"><div class="qr-tile"><img class="qr-img" src="${esc(qr)}" alt="QR code" />${p.cta?.qrLogo && a.logo ? `<div class="qr-logo"><img src="${esc(a.logo)}" alt="" /></div>` : ""}</div>${L ? scan : ""}</div>`
    : L
      ? ""
      : `<div class="hero-frame outro-hero"><div class="halo"></div><img class="product-img${onCard(a, a.hero)}" src="${esc(a.hero)}" alt="${esc(p.name)}" /></div>`;
  const html = `
    <div class="outro-bg"></div>
    ${lower}
    <div class="outro-copy${qr ? " has-qr" : ""}">
      ${logoBlock(p, a, "outro-logo")}
      ${fit("h2", "outro-name", p.name, by(f, 50, 44, 44), 30, 2, 1.15)}
      ${p.promo && f !== "portrait" ? promoBadge(p.promo, "promo-inline") : ""}
      ${p.cta ? `<div class="cta">${fit("div", "cta-headline", p.cta.headline, by(f, 40, 36, 36), 28, 2, 1.2)}</div>` : ""}
      ${p.cta?.detail ? fit("div", "cta-detail", p.cta.detail, by(f, 34, 30, 30), 28, 2, 1.25) : ""}
      ${qr && !L ? scan : ""}
    </div>`;
  const motion = [
    `tl.fromTo(S+" .outro-bg",{scaleY:0},{scaleY:1,duration:0.6,ease:"power3.inOut"},T)`,
    `tl.fromTo(S+" .outro-hero .product-img",{opacity:0,y:100},{opacity:1,y:0,duration:0.9,ease:"power3.out"},T+0.3)`,
    `tl.fromTo(S+" .outro-logo",{opacity:0,scale:0.85},{opacity:1,scale:1,duration:0.7,ease:"back.out(1.6)"},T+0.35)`,
    `tl.fromTo(S+" .outro-name",{opacity:0,y:24},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.5)`,
    `tl.fromTo(S+" .cta",{opacity:0,y:24},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.6)`,
    `tl.fromTo(S+" .cta-detail",{opacity:0},{opacity:1,duration:0.5},T+0.7)`,
    `tl.fromTo(S+" .promo",{opacity:0,scale:0.8},{opacity:1,scale:1,duration:0.5,ease:"back.out(2)"},T+0.55)`,
    `tl.fromTo(S+" .outro-qr",{opacity:0,y:40},{opacity:1,y:0,duration:0.7,ease:"power3.out"},T+0.5)`,
    `tl.fromTo(S+" .qr-label",{opacity:0},{opacity:1,duration:0.5},T+0.8)`,
    `tl.to(S+" .outro-copy",{scale:1.02,duration:D-1.6,ease:"none"},T+1.6)`,
  ];
  return { html, motion };
}

function gallery(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const imgs = a.gallery.slice(0, 4);
  const n = imgs.length;
  const D = sc.duration;
  const seg = (D - 0.5) / n;
  const html = `
    <header class="scene-head">
      <div class="eyebrow">${esc(p.labels.gallery)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>
    <div class="gallery-frame">
      <div class="halo"></div><div class="floor"></div>
      ${imgs.map((src, i) => `<img class="product-img gallery-img g${i + 1}${onCard(a, src)}" src="${esc(src)}" alt="${esc(p.name)} view ${i + 1}" />`).join("\n      ")}
    </div>
    <div class="gallery-dots">${imgs.map((_, i) => `<span class="dot d${i + 1}"></span>`).join("")}</div>`;
  const motion = [
    `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
    `tl.fromTo(S+" .gallery-frame .halo",{opacity:0,scale:0.7},{opacity:1,scale:1,duration:1,ease:"power3.out"},T)`,
    `tl.set(S+" .gallery-img",{opacity:0},T)`,
  ];
  imgs.forEach((_, i) => {
    const at = 0.15 + i * seg;
    motion.push(`tl.fromTo(S+" .g${i + 1}",{opacity:0,x:${f === "portrait" ? 0 : 90},y:${f === "portrait" ? 60 : 0},scale:0.96},{opacity:1,x:0,y:0,scale:1,duration:0.6,ease:"power3.out"},T+${at.toFixed(3)}) /*keep-time*/`);
    motion.push(`tl.fromTo(S+" .d${i + 1}",{scale:1,opacity:0.35},{scale:1.4,opacity:1,duration:0.3},T+${at.toFixed(3)}) /*keep-time*/`);
    if (i < n - 1) {
      motion.push(`tl.to(S+" .g${i + 1}",{opacity:0,x:${f === "portrait" ? 0 : -90},y:${f === "portrait" ? -60 : 0},duration:0.4,ease:"power2.in"},T+${(at + seg - 0.35).toFixed(3)}) /*keep-time*/`);
      motion.push(`tl.to(S+" .d${i + 1}",{scale:1,opacity:0.35,duration:0.3},T+${(at + seg - 0.35).toFixed(3)}) /*keep-time*/`);
    }
  });
  return { html, motion };
}

/** One selling point at a time, large, beside the product. Added for longer videos. */
function spotlight(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const i = sc.index ?? 0;
  const n = p.features.length;
  const html = `
    ${heroFrame(a, "spot-hero", p.name)}
    <div class="spot-copy">
      <div class="eyebrow">${esc(p.labels.features)}</div>
      <div class="spot-num">${pad2(i)}<span class="spot-of"> / ${pad2(n - 1)}</span></div>
      ${fit("p", "spot-text", p.features[i] ?? "", by(f, 64, 58, 50), 32, by(f, 4, 4, 3), 1.16)}
    </div>`;
  const motion = [
    `tl.fromTo(S+" .halo",{opacity:0,scale:0.75},{opacity:1,scale:1,duration:1,ease:"power3.out"},T)`,
    `tl.fromTo(S+" .floor",{opacity:0},{opacity:1,duration:0.8},T+0.2)`,
    `tl.fromTo(S+" .spot-hero .product-img",{opacity:0,${f === "portrait" ? "y:70" : "x:80"},scale:0.95},{opacity:1,${f === "portrait" ? "y:0" : "x:0"},scale:1,duration:1,ease:"power3.out"},T)`,
    `tl.to(S+" .spot-hero .product-img",{scale:1.04,duration:D-1.6,ease:"none"},T+1.6)`,
    `tl.fromTo(S+" .spot-copy .eyebrow",{opacity:0,y:18},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.15)`,
    `tl.fromTo(S+" .spot-num",{opacity:0,y:30},{opacity:1,y:0,duration:0.7,ease:"back.out(1.6)"},T+0.3)`,
    `tl.fromTo(S+" .spot-text",{opacity:0,y:30},{opacity:1,y:0,duration:0.8,ease:"power3.out"},T+0.5)`,
  ];
  return { html, motion };
}

/** Who speaks in a clip: their name (and title) in a bar low on the left. */
function speakerBar(sp: Product["clips"][number]["speaker"], f: Format, cls = ""): string {
  if (!sp) return "";
  const name = fit("div", "clip-speaker-name", sp.name, by(f, 42, 42, 36), 30, 1, 1.15);
  const title = sp.title ? fit("div", "clip-speaker-title", sp.title, by(f, 30, 30, 28), 28, 2, 1.2) : "";
  return `<div class="clip-speaker${cls}"${cls ? " data-layout-allow-overlap" : ""}>${name}${title}</div>`;
}

/**
 * Runs of one speaker: lines by the same person (and the gaps between them) joined, so the bar
 * changes only when someone else starts talking. Only people the clip names.
 */
export function speakerRuns(voices: Voice[], named: number, duration: number): Voice[] {
  const runs: Voice[] = [];
  for (const v of [...voices].sort((a, b) => a.start - b.start)) {
    if (v.who < 1 || v.who > named || v.start >= duration) continue;
    const last = runs[runs.length - 1];
    if (last && last.who === v.who) last.end = Math.min(duration, v.end);
    else {
      if (last) last.end = Math.max(last.end, v.start);
      runs.push({ who: v.who, start: Math.max(0, v.start), end: Math.min(duration, v.end) });
    }
  }
  return runs;
}

/** The logo (or, without one, the brand name) small in a corner of the footage, on every clip scene. */
function watermark(p: Product, a: AssetMap, f: Format): string {
  if (p.brand.watermark === false) return "";
  const corner = p.brand.watermark ?? "top-right";
  if (a.logo) return `<div class="clip-mark clip-mark-${corner}"><img src="${esc(a.logo)}" alt="${esc(p.brand.name ?? "Logo")}" /></div>`;
  if (p.brand.name) return `<div class="clip-mark clip-mark-${corner} clip-mark-text">${fit("div", "clip-mark-name", p.brand.name, by(f, 34, 30, 28), 28, 2, 1.1)}</div>`;
  return "";
}

/** The user's own footage, full frame, cropped to the format, with an optional caption. */
function clip(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const i = sc.index ?? 0;
  const c = a.clips?.[i];
  const caption = p.clips[i]?.caption;
  const sound = c?.sound ? `data-has-audio="true" data-volume="1"` : "muted";
  const mark = watermark(p, a, f);
  const cuts = (c?.cutaways ?? []).filter((x) => x.at >= 0 && x.at + x.duration <= sc.duration);
  // Several people named and told apart: the bar of whoever is talking, changing when the speaker does.
  const runs = p.clips[i]?.speakers?.length && c?.voices?.length ? speakerRuns(c.voices, p.clips[i]!.speakers!.length, sc.duration) : [];
  const html = `
    <div class="clip-wrap"><video id="${sc.id}-video" class="clip-video" src="${esc(c?.src ?? "")}" data-start="0" data-duration="${sc.duration}" data-media-start="0" ${sound} playsinline data-layout-allow-occlusion></video></div>
    ${cuts.map((x, k) => `<div class="cutaway cw${k + 1}" data-layout-allow-occlusion><img class="cutaway-img" src="${esc(x.src)}" alt="" /></div>`).join("")}
    ${caption ? `<div class="clip-caption${(p.clips[i]?.speech || p.clips[i]?.transcript) && f !== "portrait" ? " clip-caption-top" : ""}${f === "portrait" && mark ? " clip-caption-under-mark" : ""}">${fit("p", "clip-text", caption, by(f, 46, 42, 38), 28, 2, 1.18)}</div>` : ""}
    ${runs.length ? (p.clips[i]?.speakers ?? []).map((sp, k) => speakerBar(sp, f, ` sp${k + 1}`)).join("") : speakerBar(p.clips[i]?.speaker, f)}${mark}`;
  const motion = [
    `tl.fromTo(S+" .clip-wrap",{scale:1.06},{scale:1,duration:D,ease:"none"},T) /*keep-time*/`,
    `tl.fromTo(S+" .clip-caption",{opacity:0,y:30},{opacity:1,y:0,duration:0.6,ease:"power3.out"},T+0.3)`,
  ];
  if (runs.length) {
    motion.push(`tl.set(S+" .clip-speaker",{opacity:0},T)`);
    runs.forEach((r, k) => {
      const s = `S+" .sp${r.who}"`;
      motion.push(`tl.fromTo(${s},{opacity:0,x:-30},{opacity:1,x:0,duration:0.4,ease:"power3.out"},T+${Math.max(0.2, r.start).toFixed(3)}) /*keep-time*/`);
      if (k < runs.length - 1) motion.push(`tl.to(${s},{opacity:0,duration:0.25,ease:"power2.in"},T+${Math.max(0.2, runs[k + 1]!.start - 0.25).toFixed(3)}) /*keep-time*/`);
    });
  } else if (p.clips[i]?.speaker) motion.push(`tl.fromTo(S+" .clip-speaker",{opacity:0,x:-40},{opacity:1,x:0,duration:0.6,ease:"power3.out"},T+0.5)`);
  // Cutaways: the product for a moment while the speaker goes on talking, a quick fade in and out.
  cuts.forEach((x, k) => {
    const s = `S+" .cw${k + 1}"`;
    motion.push(`tl.set(${s},{opacity:0},T)`);
    motion.push(`tl.fromTo(${s},{opacity:0},{opacity:1,duration:0.2,ease:"power1.out"},T+${x.at.toFixed(3)}) /*keep-time*/`);
    motion.push(`tl.fromTo(${s}+" .cutaway-img",{scale:1},{scale:1.06,duration:${x.duration.toFixed(3)},ease:"none"},T+${x.at.toFixed(3)}) /*keep-time*/`);
    motion.push(`tl.to(${s},{opacity:0,duration:0.2,ease:"power1.in"},T+${(x.at + x.duration - 0.2).toFixed(3)}) /*keep-time*/`);
  });
  // Crop to follow the product: object-position keyframes along the tracked path (no re-encode).
  if (c?.path?.length && c.size) {
    const F = FORMATS[f];
    const keys = positionKeys(c.path, c.size.width, c.size.height, F.width, F.height, sc.duration);
    const pos = (k: (typeof keys)[number]) => `"${k.pos[0]}% ${k.pos[1]}%"`;
    keys.forEach((k, j) => {
      const prev = keys[j - 1];
      if (!prev) motion.push(`tl.set(S+" .clip-video",{objectPosition:${pos(k)}},T)`);
      else motion.push(`tl.to(S+" .clip-video",{objectPosition:${pos(k)},duration:${Math.round((k.t - prev.t) * 100) / 100},ease:"none"},T+${prev.t}) /*keep-time*/`);
    });
  }
  return { html, motion };
}

/** Colors or models side by side (9:16: one at a time, so names stay in the safe area). */
function variants(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const vs = p.variants.slice(0, 4);
  const srcs = a.variants ?? [];
  const n = vs.length;
  const head = `
    <header class="scene-head">
      <div class="eyebrow">${esc(p.labels.variants)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>`;
  if (f === "portrait") {
    const seg = (sc.duration - 0.5) / n;
    const html = `${head}
    <div class="variant-names">${vs.map((v, i) => `<div class="variant-name-item v${i + 1}" data-layout-allow-overlap>${fit("div", "variant-name", v.name, 56, 34, 1, 1.1)}${v.note ? fit("div", "variant-note", v.note, 32, 26, 1, 1.2) : ""}</div>`).join("")}</div>
    <div class="gallery-frame variant-frame"><div class="halo"></div><div class="floor"></div>
      ${srcs.map((src, i) => `<img class="product-img variant-img vi${i + 1}${onCard(a, src)}" src="${esc(src)}" alt="${esc(vs[i]?.name ?? "")}" />`).join("")}
    </div>
    <div class="gallery-dots variant-dots">${vs.map((_, i) => `<span class="dot d${i + 1}"></span>`).join("")}</div>`;
    const motion = [
      `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
      `tl.set(S+" .variant-img, "+S+" .variant-name-item",{opacity:0},T)`,
    ];
    vs.forEach((_, i) => {
      const at = 0.15 + i * seg;
      motion.push(`tl.fromTo(S+" .vi${i + 1}",{opacity:0,y:60,scale:0.96},{opacity:1,y:0,scale:1,duration:0.6,ease:"power3.out"},T+${at.toFixed(3)}) /*keep-time*/`);
      motion.push(`tl.fromTo(S+" .v${i + 1}",{opacity:0,y:20},{opacity:1,y:0,duration:0.5,ease:"power2.out"},T+${(at + 0.1).toFixed(3)}) /*keep-time*/`);
      motion.push(`tl.fromTo(S+" .d${i + 1}",{scale:1,opacity:0.35},{scale:1.4,opacity:1,duration:0.3},T+${at.toFixed(3)}) /*keep-time*/`);
      if (i < n - 1) {
        const out = (at + seg - 0.35).toFixed(3);
        motion.push(`tl.to(S+" .vi${i + 1}, "+S+" .v${i + 1}",{opacity:0,duration:0.35,ease:"power2.in"},T+${out}) /*keep-time*/`);
        motion.push(`tl.to(S+" .d${i + 1}",{scale:1,opacity:0.35,duration:0.3},T+${out}) /*keep-time*/`);
      }
    });
    return { html, motion };
  }
  const cards = vs
    .map(
      (v, i) => `<figure class="variant-card"><div class="variant-photo${onCard(a, srcs[i] ?? "")}"><img class="product-img" src="${esc(srcs[i] ?? "")}" alt="${esc(v.name)}" /></div>
        <figcaption class="variant-copy">${fit("div", "variant-name", v.name, by(f, 40, 40, n > 2 ? 30 : 36), 24, 2, 1.15)}${v.note ? fit("div", "variant-note", v.note, by(f, 28, 28, 24), 22, 2, 1.2) : ""}</figcaption></figure>`,
    )
    .join("");
  const html = `${head}
    <div class="variant-grid count-${n}">${cards}</div>`;
  const motion = [
    `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
    `tl.fromTo(S+" .variant-card",{opacity:0,y:60,scale:0.96},{opacity:1,y:0,scale:1,duration:0.8,stagger:0.18,ease:"power3.out"},T+0.3)`,
    `tl.fromTo(S+" .variant-copy",{opacity:0,y:16},{opacity:1,y:0,duration:0.5,stagger:0.18,ease:"power2.out"},T+0.7)`,
    `tl.to(S+" .variant-grid",{scale:1.02,duration:D-1.8,ease:"none"},T+1.8)`,
  ];
  return { html, motion };
}

/** Numbered steps. 16:9 with step photos: one column per step; otherwise a list beside or above a photo. */
function steps(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const st = p.steps.slice(0, 4);
  const n = st.length;
  const imgs = a.steps ?? [];
  const head = `
    <header class="scene-head">
      <div class="eyebrow">${esc(p.labels.steps)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>`;
  if (f === "landscape" && imgs.length === n) {
    const html = `${head}
    <div class="step-grid count-${n}">${st
      .map(
        (s2, i) => `<figure class="step-card"><div class="step-photo${onCard(a, imgs[i]!)}"><img class="product-img" src="${esc(imgs[i]!)}" alt="${esc(s2.text)}" /></div>
        <figcaption class="step-copy"><div class="step-num">${pad2(i)}</div>${fit("div", "step-text", s2.text, n > 3 ? 30 : 34, 24, 3, 1.2)}</figcaption></figure>`,
      )
      .join("")}</div>`;
    const motion = [
      `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
      `tl.fromTo(S+" .step-card",{opacity:0,y:50},{opacity:1,y:0,duration:0.7,stagger:${Math.min(0.6, (sc.duration - 2) / n).toFixed(2)},ease:"power3.out"},T+0.3) /*keep-time*/`,
    ];
    return { html, motion };
  }
  // A list of steps; with step photos the photo changes as each step lights up.
  const seg = (sc.duration - 0.6) / n;
  const photos = imgs.length === n ? imgs : [a.hero];
  const html = `${head}
    <ol class="step-list count-${n}">${st.map((s2, i) => `<li class="step-row s${i + 1}"><div class="step-num">${pad2(i)}</div>${fit("div", "step-text", s2.text, by(f, 38, 34, 32), 26, 2, 1.2)}</li>`).join("")}</ol>
    <div class="hero-frame step-hero"><div class="halo"></div><div class="floor"></div>${photos.map((src, i) => `<img class="product-img step-img si${i + 1}${onCard(a, src)}" src="${esc(src)}" alt="${esc(p.name)}" />`).join("")}</div>`;
  const motion = [
    `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
    `tl.fromTo(S+" .step-row",{opacity:0,x:-40},{opacity:1,x:0,duration:0.5,stagger:0.08,ease:"power2.out"},T+0.2)`,
    `tl.fromTo(S+" .halo",{opacity:0,scale:0.8},{opacity:1,scale:1,duration:1,ease:"power3.out"},T)`,
  ];
  if (photos.length > 1) motion.push(`tl.set(S+" .step-img",{opacity:0},T)`);
  else motion.push(`tl.fromTo(S+" .si1",{opacity:0,y:50},{opacity:1,y:0,duration:0.9,ease:"power3.out"},T+0.2)`);
  st.forEach((_, i) => {
    const at = 0.5 + i * seg;
    motion.push(`tl.fromTo(S+" .s${i + 1} .step-num",{scale:1},{scale:1.15,duration:0.3,yoyo:true,repeat:1},T+${at.toFixed(3)}) /*keep-time*/`);
    if (photos.length > 1) {
      motion.push(`tl.fromTo(S+" .si${i + 1}",{opacity:0,scale:0.97},{opacity:1,scale:1,duration:0.45,ease:"power2.out"},T+${at.toFixed(3)}) /*keep-time*/`);
      if (i < n - 1) motion.push(`tl.to(S+" .si${i + 1}",{opacity:0,duration:0.3},T+${(at + seg - 0.2).toFixed(3)}) /*keep-time*/`);
    }
  });
  return { html, motion };
}

/** What comes in the box: a checklist beside (or above) a photo. */
function box(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const items = p.box?.items ?? [];
  const n = items.length;
  const src = a.box ?? a.hero;
  const max = by(f, n > 5 ? 34 : 38, n > 5 ? 30 : 34, n > 5 ? 28 : 30);
  const html = `
    <div class="hero-frame box-hero"><div class="halo"></div><div class="floor"></div><img class="product-img${onCard(a, src)}" src="${esc(src)}" alt="${esc(p.name)}" /></div>
    <div class="box-panel">
      <div class="eyebrow">${esc(p.labels.box)}</div>
      ${fit("h2", "head-name", p.name, by(f, 44, 40, 34), 28, 2, 1.14)}
      <ul class="box-list count-${n}">${items.map((it) => `<li class="box-item"><span class="tick"></span>${fit("span", "box-text", it, max, 24, 1, 1.2)}</li>`).join("")}</ul>
    </div>`;
  const motion = [
    `tl.fromTo(S+" .halo",{opacity:0,scale:0.75},{opacity:1,scale:1,duration:1,ease:"power3.out"},T)`,
    `tl.fromTo(S+" .box-hero .product-img",{opacity:0,${f === "landscape" ? "x:-60" : "y:60"}},{opacity:1,${f === "landscape" ? "x:0" : "y:0"},duration:0.9,ease:"power3.out"},T+0.1)`,
    `tl.fromTo(S+" .box-panel .eyebrow, "+S+" .box-panel .head-name",{opacity:0,y:24},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.25)`,
    `tl.fromTo(S+" .box-item",{opacity:0,x:-30},{opacity:1,x:0,duration:0.45,stagger:${Math.min(0.25, 2 / Math.max(1, n)).toFixed(2)},ease:"power2.out"},T+0.6)`,
    `tl.fromTo(S+" .tick",{scale:0},{scale:1,duration:0.35,stagger:${Math.min(0.25, 2 / Math.max(1, n)).toFixed(2)},ease:"back.out(2)"},T+0.7)`,
    `tl.to(S+" .box-hero .product-img",{scale:1.04,duration:D-1.6,ease:"none"},T+1.6)`,
  ];
  return { html, motion };
}

/** Frame of the size drawing per format: where the photo and its measure lines may go (px). */
const DIM_FRAME: Record<Format, { x: number; y: number; w: number; h: number; labels: boolean }> = {
  landscape: { x: 120, y: 180, w: 1000, h: 840, labels: true },
  portrait: { x: 140, y: 960, w: 800, h: 820, labels: false },
  square: { x: 90, y: 310, w: 900, h: 730, labels: true },
  feed: { x: 90, y: 400, w: 900, h: 880, labels: true },
};

/** The product with measure lines along its width and height, and the values in a list. */
function dimensions(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const d = p.dimensions ?? {};
  const g = a.dims ?? { src: a.hero, aspect: 1, content: { x: 0, y: 0, w: 1, h: 1 } };
  const F = DIM_FRAME[f];
  // Room for the lines and labels below and beside the photo.
  const gapB = F.labels && d.width ? 110 : 50;
  const gapR = F.labels && d.height ? 230 : 50;
  const aw = F.w - gapR;
  const ah = F.h - gapB;
  // Scale so the product itself (not the empty margin of its photo) fills the area, centered.
  const c = g.content;
  const scale = Math.min(aw / (c.w * g.aspect), ah / c.h);
  const iw = scale * g.aspect;
  const ih = scale;
  const ix = (aw - c.w * iw) / 2 - c.x * iw;
  const iy = (ah - c.h * ih) / 2 - c.y * ih;
  const cx0 = ix + g.content.x * iw;
  const cx1 = ix + (g.content.x + g.content.w) * iw;
  const cy0 = iy + g.content.y * ih;
  const cy1 = iy + (g.content.y + g.content.h) * ih;
  const px = (n: number) => `${Math.round(n)}px`;
  const lines: string[] = [];
  if (d.width) {
    const y = cy1 + 34;
    lines.push(`<div class="dim-line dim-w" style="left:${px(cx0)};top:${px(y)};width:${px(cx1 - cx0)}"></div>`);
    if (F.labels) lines.push(`<div class="dim-label dim-label-w" style="left:${px(cx0)};top:${px(y + 18)};width:${px(Math.max(cx1 - cx0, 220))}">${fit("span", "dim-value", d.width, 36, 24, 1, 1.1)}</div>`);
  }
  if (d.height) {
    const x = cx1 + 34;
    lines.push(`<div class="dim-line dim-h" style="left:${px(x)};top:${px(cy0)};height:${px(cy1 - cy0)}"></div>`);
    if (F.labels) lines.push(`<div class="dim-label dim-label-h" style="left:${px(x + 24)};top:${px((cy0 + cy1) / 2 - 30)};width:200px">${fit("span", "dim-value", d.height, 36, 24, 1, 1.1)}</div>`);
  }
  // Values not drawn on the photo go in the list (9:16: all of them, since text must stay up top).
  const rows = (["width", "height", "depth", "weight"] as const)
    .filter((k) => d[k] && (!F.labels || k === "depth" || k === "weight"))
    .map((k) => `<li class="dim-row"><span class="dim-icon icon-${k}"></span>${fit("span", "dim-row-value", d[k]!, by(f, 40, 38, 34), 26, 1, 1.1)}</li>`)
    .join("");
  const html = `
    <header class="scene-head dims-head">
      <div class="eyebrow">${esc(p.labels.dimensions)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
      ${rows ? `<ul class="dim-list">${rows}</ul>` : ""}
    </header>
    <div class="dim-frame" style="${RTL_LANGUAGES.includes(p.language) && f !== "portrait" ? "right" : "left"}:${F.x}px;top:${F.y}px;width:${F.w}px;height:${F.h}px">
      <img class="product-img dim-img${onCard(a, g.src)}" data-layout-ignore src="${esc(g.src)}" alt="${esc(p.name)}" style="position:absolute;left:${px(ix)};top:${px(iy)};width:${px(iw)};height:${px(ih)}" />
      ${lines.join("\n      ")}
    </div>`;
  const motion = [
    `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`,
    `tl.fromTo(S+" .dim-img",{opacity:0,scale:0.96},{opacity:1,scale:1,duration:0.9,ease:"power3.out"},T+0.1)`,
    `tl.fromTo(S+" .dim-w",{scaleX:0},{scaleX:1,duration:0.7,ease:"power3.inOut"},T+0.8)`,
    `tl.fromTo(S+" .dim-h",{scaleY:0},{scaleY:1,duration:0.7,ease:"power3.inOut"},T+1)`,
    `tl.fromTo(S+" .dim-label, "+S+" .dim-row",{opacity:0,y:12},{opacity:1,y:0,duration:0.5,stagger:0.12,ease:"power2.out"},T+1.2)`,
  ];
  return { html, motion };
}


/** Short scene header used by the newer scenes: label pill and product name. */
function head(p: Product, f: Format, label: string): string {
  return `
    <header class="scene-head">
      <div class="eyebrow">${esc(label)}</div>
      ${fit("h2", "head-name", p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>`;
}

const HEAD_MOTION = `tl.fromTo(S+" .scene-head > *",{opacity:0,y:20},{opacity:1,y:0,duration:0.6,stagger:0.1,ease:"power2.out"},T+0.1)`;

/** Stars drawn with CSS (no font needed); halves are filled half way. */
function stars(rating: number): string {
  let out = "";
  for (let i = 1; i <= 5; i++) {
    const fill = rating >= i ? 100 : rating >= i - 0.5 ? 50 : 0;
    out += `<span class="star" style="--fill:${fill}%"></span>`;
  }
  return `<div class="stars" role="img" aria-label="${rating} of 5">${out}</div>`;
}

/** Real customer quotes, as written by the user. */
function reviews(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const n = p.reviews.length;
  const max = by(f, n === 1 ? 54 : n === 2 ? 40 : 34, n === 1 ? 44 : n === 2 ? 34 : 30, n === 1 ? 46 : 34);
  const lines = by(f, n === 1 ? 4 : 5, n === 1 ? 6 : 4, n === 1 ? 5 : n === 2 ? 4 : 3);
  const cards = p.reviews
    .map((r) => {
      const who = [r.author, r.source].filter(Boolean).join(" · ");
      return `<figure class="review-card">${r.rating ? stars(r.rating) : ""}${fit("blockquote", "review-text", r.text, max, by(f, 26, 22, 22), lines, 1.24)}${who ? fit("figcaption", "review-who", who, by(f, 28, 26, 24), 20, 1, 1.2) : ""}</figure>`;
    })
    .join("");
  const html = `${head(p, f, p.labels.reviews)}
    <div class="review-grid count-${n}">${cards}</div>
    ${f === "portrait" ? heroFrame(a, "reviews-hero", p.name) : ""}`;
  const motion = [
    HEAD_MOTION,
    `tl.fromTo(S+" .review-card",{opacity:0,y:40},{opacity:1,y:0,duration:0.8,stagger:0.3,ease:"power3.out"},T+0.35)`,
    `tl.fromTo(S+" .star",{opacity:0,scale:0.4},{opacity:1,scale:1,duration:0.35,stagger:0.05,ease:"back.out(2)"},T+0.7)`,
    `tl.fromTo(S+" .reviews-hero .product-img",{opacity:0,y:80},{opacity:1,y:0,duration:1,ease:"power3.out"},T+0.2)`,
    `tl.to(S+" .review-grid",{scale:1.015,duration:D-2,ease:"none"},T+2)`,
  ];
  return { html, motion };
}

/** Certification marks and standards the product meets. */
function certs(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const n = p.certs.length;
  const tiles = p.certs
    .map((c, i) => {
      const img = a.certs?.[i];
      const mark = img ? `<div class="cert-mark"><img src="${esc(img)}" alt="${esc(c.name)}" /></div>` : `<div class="cert-mark"><div class="cert-seal"><span class="cert-check"></span></div></div>`;
      return `<div class="cert-tile">${mark}${fit("div", "cert-name", c.name, by(f, 32, 28, 28), 20, 2, 1.15)}${c.note ? fit("div", "cert-note", c.note, by(f, 24, 22, 22), 18, 2, 1.2) : ""}</div>`;
    })
    .join("");
  const html = `${head(p, f, p.labels.certs)}
    <div class="cert-grid count-${n}">${tiles}</div>
    ${f === "portrait" && n <= 4 ? heroFrame(a, "certs-hero", p.name) : ""}`;
  const motion = [
    HEAD_MOTION,
    `tl.fromTo(S+" .cert-tile",{opacity:0,y:30,scale:0.92},{opacity:1,y:0,scale:1,duration:0.6,stagger:${Math.min(0.2, 1.4 / n).toFixed(2)},ease:"back.out(1.6)"},T+0.35)`,
    `tl.fromTo(S+" .certs-hero .product-img",{opacity:0,y:80},{opacity:1,y:0,duration:1,ease:"power3.out"},T+0.2)`,
    `tl.to(S+" .cert-grid",{scale:1.015,duration:D-2,ease:"none"},T+2)`,
  ];
  return { html, motion };
}

/** The user's own models side by side, row by row. */
function compare(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const c = p.compare!;
  const cols = c.columns.length;
  const hi = c.highlight;
  const cell = (t: string, cls: string, j: number) => `<div class="cmp-cell ${cls}${j === hi ? " cmp-hi" : ""}">${fit("span", "cmp-text", t, by(f, 34, 28, 28), 20, 2, 1.15)}</div>`;
  const header = `<div class="cmp-row cmp-head"><div class="cmp-cell cmp-label"></div>${c.columns.map((t, j) => cell(t, "cmp-col", j)).join("")}</div>`;
  const rows = c.rows
    .map((r) => `<div class="cmp-row"><div class="rule"></div><div class="cmp-cell cmp-label">${fit("span", "cmp-label-text", r.label, by(f, 28, 24, 24), 18, 2, 1.15)}</div>${r.values.map((v, j) => cell(v, "cmp-val", j)).join("")}</div>`)
    .join("");
  const html = `${head(p, f, p.labels.compare)}
    <div class="cmp-table cols-${cols} rows-${c.rows.length}">${header}${rows}</div>
    ${f === "portrait" ? heroFrame(a, "compare-hero", p.name) : ""}`;
  const motion = [
    HEAD_MOTION,
    `tl.fromTo(S+" .cmp-head .cmp-cell",{opacity:0,y:-20},{opacity:1,y:0,duration:0.5,stagger:0.1,ease:"power2.out"},T+0.3)`,
    `tl.fromTo(S+" .cmp-row .rule",{scaleX:0},{scaleX:1,duration:0.5,stagger:0.1,ease:"power2.inOut"},T+0.5)`,
    `tl.fromTo(S+" .cmp-row:not(.cmp-head)",{opacity:0,y:24},{opacity:1,y:0,duration:0.5,stagger:0.12,ease:"power2.out"},T+0.6)`,
    `tl.fromTo(S+" .compare-hero .product-img",{opacity:0,y:80},{opacity:1,y:0,duration:1,ease:"power3.out"},T+0.2)`,
  ];
  return { html, motion };
}

const BA_AREA: Record<Format, { x: number; y: number; w: number; h: number }> = {
  landscape: { x: 120, y: 290, w: 1680, h: 700 },
  square: { x: 70, y: 250, w: 940, h: 770 },
  feed: { x: 70, y: 270, w: 940, h: 1010 },
  portrait: { x: 90, y: 560, w: 900, h: 1260 },
};

/** Before and after: the after photo wipes in over the before photo and stops at the middle. */
function beforeafter(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const ba = a.beforeAfter!;
  const cap = p.beforeAfter?.caption;
  // The frame takes the photos' shape, as large as the area allows, so nothing is cropped.
  const area = BA_AREA[f];
  const w = Math.min(area.w, area.h * ba.aspect);
  const h = w / ba.aspect;
  const box = `left:${Math.round(area.x + (area.w - w) / 2)}px;top:${Math.round(area.y + (area.h - h) / 2)}px;width:${Math.round(w)}px;height:${Math.round(h)}px`;
  const html = `
    <header class="scene-head">
      <div class="eyebrow">${esc(p.labels.before)} / ${esc(p.labels.after)}</div>
      ${fit("h2", "head-name", cap ?? p.name, by(f, 40, 40, 34), 28, 2, 1.15)}
    </header>
    <div class="ba-frame" style="${box}">
      <img class="ba-img ba-before" src="${esc(ba.before)}" alt="${esc(p.labels.before)}" />
      <img class="ba-img ba-after" src="${esc(ba.after)}" alt="${esc(p.labels.after)}" />
      <div class="ba-line"><span class="ba-knob"></span></div>
      <div class="ba-tag ba-tag-before">${fit("span", "ba-tag-text", p.labels.before, 28, 18, 1, 1.1)}</div>
      <div class="ba-tag ba-tag-after">${fit("span", "ba-tag-text", p.labels.after, 28, 18, 1, 1.1)}</div>
    </div>`;
  const motion = [
    HEAD_MOTION,
    `tl.fromTo(S+" .ba-frame",{opacity:0,scale:0.97},{opacity:1,scale:1,duration:0.7,ease:"power3.out"},T)`,
    `tl.fromTo(S+" .ba-tag-before",{opacity:0,y:-12},{opacity:1,y:0,duration:0.4,ease:"power2.out"},T+0.5)`,
    `tl.fromTo(S+" .ba-after",{clipPath:"inset(0% 0% 0% 100%)"},{clipPath:"inset(0% 0% 0% 50%)",duration:1.4,ease:"power2.inOut"},T+1) /*keep-time*/`,
    `tl.fromTo(S+" .ba-line",{left:"100%"},{left:"50%",duration:1.4,ease:"power2.inOut"},T+1) /*keep-time*/`,
    `tl.fromTo(S+" .ba-tag-after",{opacity:0,y:-12},{opacity:1,y:0,duration:0.4,ease:"power2.out"},T+1.9) /*keep-time*/`,
  ];
  return { html, motion };
}

/** The brand's own sting before the opener or after the closer. */
function bumper(which: "open" | "close") {
  return (p: Product, a: AssetMap, f: Format, sc: Scene): Built => {
    const b = a.bumpers?.[which];
    const fitCls = p.bumpers[which]?.fit ?? "contain";
    if (!b) return { html: "", motion: [] };
    const sound = b.sound ? `data-has-audio="true" data-volume="1"` : "muted";
    const media =
      b.kind === "video"
        ? `<video id="${sc.id}-video" class="bumper-media fit-${fitCls}" src="${esc(b.src)}" data-start="0" data-duration="${sc.duration}" data-media-start="0" ${sound} playsinline data-layout-allow-occlusion></video>`
        : `<img class="bumper-media bumper-img fit-${fitCls}" src="${esc(b.src)}" alt="${esc(p.brand.name ?? "")}" />`;
    const html = `<div class="bumper bumper-${which}">${media}</div>`;
    const motion =
      b.kind === "image"
        ? [`tl.fromTo(S+" .bumper-img",{opacity:0,scale:0.92},{opacity:1,scale:1,duration:0.7,ease:"power3.out"},T+0.1)`, `tl.to(S+" .bumper-img",{scale:1.03,duration:D-0.8,ease:"none"},T+0.8)`]
        : [];
    return { html, motion };
  };
}

/** One of the user's own scenes, prepared by generateProject(). */
function custom(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const c = p.customScenes[sc.index ?? 0];
  const done = c ? a.custom?.[c.id] : undefined;
  if (!c || !done) return { html: "", motion: [] };
  return { html: `<div class="custom-scene custom-${c.id}">${done.html}</div>`, motion: done.motion };
}

const BUILDERS: Record<ShotId | "spotlight", (p: Product, a: AssetMap, f: Format, sc: Scene) => Built> = {
  "brand-in": bumper("open"),
  "brand-out": bumper("close"),
  reviews,
  certs,
  compare,
  beforeafter,
  custom,
  intro,
  clips: clip,
  gallery,
  variants,
  detail,
  dimensions,
  specs,
  features,
  steps,
  box,
  spotlight,
  outro,
};

// ---------------------------------------------------------------- styles

function baseCss(p: Product, f: Format, families: string[]): string {
  const c = p.brand.colors;
  const { width, height } = FORMATS[f];
  const dark = luminance(c.background) < 0.2;
  const shadow = dark ? "#000000" : c.text;
  const stack = [...families.map((x) => `"${x}"`), '"Helvetica Neue"', "Arial", "sans-serif"].join(", ");
  return `
      /* Brand palette: edit these to restyle the whole video. */
      :root {
        --primary: ${c.primary};
        --accent: ${c.accent};
        --bg: ${c.background};
        --text: ${c.text};
        --on-primary: ${readableOn(c.primary)};
        --on-accent: ${readableOn(c.accent)};
        --accent-ink: ${inkOn(c.accent, c.text, c.background)};
        --muted: ${rgba(c.text, 0.62)};
        --line: ${rgba(c.text, 0.14)};
        --halo: ${rgba(dark ? c.accent : c.primary, dark ? 0.12 : 0.1)};
        --glow: ${rgba(c.accent, 0.3)};
        --card: ${dark ? mix(c.background, "#FFFFFF", 0.07) : "#FFFFFF"};
        --hi-bg: ${rgba(c.accent, dark ? 0.2 : 0.12)};
        --font-stack: ${stack};
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: var(--bg); }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: var(--bg);
        color: var(--text); font-family: ${stack}; }
      .scene { position: absolute; inset: 0; overflow: hidden; background: var(--bg); }
      .stage { position: absolute; inset: 0; }
      .drift { position: absolute; inset: -10% -30%; pointer-events: none; background: radial-gradient(32% 55% at 50% 50%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 72%); }
      .fit { overflow: hidden; overflow-wrap: break-word; flex: none; padding-bottom: 0.1em; text-wrap: pretty; }
      .product-img { display: block; width: 100%; height: 100%; object-fit: contain; object-position: center; }
      .hero-frame, .gallery-frame { position: absolute; container-type: size; }
      .hero-frame .product-img { position: relative; }
      .halo { position: absolute; left: 50%; top: 50%; width: min(84cqw, 84cqh); height: min(84cqw, 84cqh);
        margin-left: calc(min(84cqw, 84cqh) / -2); margin-top: calc(min(84cqw, 84cqh) / -2); border-radius: 50%; background: var(--halo); }
      .floor { position: absolute; left: 22%; right: 22%; bottom: 3%; height: 6%; border-radius: 50%;
        background: radial-gradient(closest-side, ${rgba(shadow, dark ? 0.5 : 0.22)}, ${rgba(shadow, 0)}); }
      .eyebrow { display: inline-block; align-self: flex-start; padding: 10px 20px; border-radius: 999px; background: var(--accent);
        color: var(--on-accent); font-size: 28px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
      .title, .head-name, .outro-name { font-weight: 800; letter-spacing: -0.02em; }
      .tagline { color: var(--muted); font-weight: 400; }
      .bar { width: 120px; height: 8px; border-radius: 4px; background: var(--accent); transform-origin: left center; }
      .brand-logo { position: absolute; display: flex; align-items: center; }
      .brand-logo img { max-height: 72px; max-width: 300px; object-fit: contain; }
      .logo-text { font-weight: 800; font-size: 34px; letter-spacing: -0.01em; color: ${inkOn(c.primary, c.text, c.background)}; }
      .scene-head { position: absolute; display: flex; flex-direction: column; gap: 18px; }
      .detail-card { background: var(--card); border-radius: 28px; overflow: hidden; box-shadow: 0 30px 60px ${rgba(shadow, dark ? 0.4 : 0.1)}; }
      .detail-card .product-img { padding: 36px; }
      figcaption { display: flex; gap: 20px; align-items: baseline; }
      .num { color: var(--accent-ink); font-weight: 800; font-size: 30px; flex: none; }
      .caption { font-weight: 600; display: block; flex: 1 1 0; min-width: 0; }
      .specs-panel { position: absolute; display: flex; flex-direction: column; gap: 22px; }
      .spec-list { display: flex; flex-direction: column; margin-top: 18px; }
      .spec-row { position: relative; display: grid; gap: 24px; align-items: center; padding: 22px 0; }
      .spec-row .rule { position: absolute; left: 0; right: 0; top: 0; height: 2px; background: var(--line); transform-origin: left center; }
      .spec-label { color: var(--muted); font-weight: 600; letter-spacing: 0.01em; }
      .spec-value { font-weight: 600; }
      .feature-grid { position: absolute; display: grid; gap: 36px; }
      .feature-card { position: relative; background: var(--card); border-radius: 26px; padding-block: 44px; padding-inline: 140px 48px;
        display: flex; align-items: center; box-shadow: 0 24px 50px ${rgba(shadow, dark ? 0.35 : 0.08)}; border-inline-start: 10px solid var(--primary); }
      .badge { position: absolute; inset-inline-start: 40px; top: 50%; margin-top: -36px; width: 72px; height: 72px; border-radius: 50%;
        background: var(--accent); color: var(--on-accent); font-weight: 800; font-size: 28px; display: flex; align-items: center; justify-content: center; }
      .feature-text { font-weight: 600; flex: 1 1 0; min-width: 0; }
      .bleed { position: absolute; inset: 0; overflow: hidden; background: var(--primary); }
      .bleed-img { width: 100%; height: 100%; object-fit: cover; transform-origin: center center; }
      .bleed-shade { position: absolute; inset: 0; background: linear-gradient(to top, rgba(0, 0, 0, 0.82) 0%, rgba(0, 0, 0, 0.55) 38%, rgba(0, 0, 0, 0.12) 72%, rgba(0, 0, 0, 0.3) 100%); }
      .bleed-copy { position: absolute; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 26px; color: #FFFFFF; }
      .bleed-title { font-weight: 800; letter-spacing: -0.01em; color: #FFFFFF; text-shadow: 0 4px 30px rgba(0, 0, 0, 0.35); }
      .bleed-tagline { font-weight: 500; color: rgba(255, 255, 255, 0.86); }
      .bleed-copy .bar { transform-origin: left center; }
      .bleed-logo { position: absolute; height: auto; background: #FFFFFF; border-radius: 16px; padding: 14px 24px; display: flex; align-items: center; }
      .bleed-logo img { max-height: 56px; max-width: 280px; object-fit: contain; display: block; }
      .bleed-logo.logo-text { background: none; padding: 0; color: #FFFFFF; }
      .bleed-logo.logo-text, .bleed-logo-close.logo-text { color: #FFFFFF; }
      .bleed-qr { display: flex; align-items: center; gap: 24px; }
      .bleed-qr .qr-tile { position: relative; width: 200px; height: 200px; }
      .bleed-scan { color: rgba(255, 255, 255, 0.86); max-width: 360px; }
      .outro-bg { position: absolute; inset: 0; background: var(--primary); transform-origin: center bottom; }
      .outro-copy { position: absolute; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 34px; color: var(--on-primary); }
      .outro-logo { background: #FFFFFF; border-radius: 24px; padding: 28px 44px; display: flex; align-items: center; justify-content: center; }
      .outro-logo img { max-height: 110px; max-width: 440px; object-fit: contain; display: block; }
      .outro-logo.logo-text { font-size: 48px; color: ${inkOn(c.primary, "#111111", "#FFFFFF")}; }
      .cta { background: var(--accent); color: var(--on-accent); border-radius: 999px; padding: 18px 44px; max-width: 100%; }
      .cta-headline { font-weight: 800; }
      .cta-detail { opacity: 0.86; font-weight: 400; }
      .gallery-frame .gallery-img { position: absolute; inset: 0; }
      .gallery-dots { position: absolute; display: flex; gap: 18px; }
      .gallery-dots .dot { width: 14px; height: 14px; border-radius: 50%; background: var(--primary); opacity: 0.35; }
      /* Photos shot on a plain background sit on a card of that color instead of floating. */
      .product-img.on-card { background: var(--photo-bg); border-radius: var(--photo-radius, 28px); box-shadow: 0 30px 60px ${rgba(shadow, dark ? 0.45 : 0.12)}; }
      .hero-frame:has(.on-card) .halo, .hero-frame:has(.on-card) .floor, .gallery-frame:has(.on-card) .halo, .gallery-frame:has(.on-card) .floor { display: none; }
      .detail-card.on-card { background: var(--photo-bg); }
      /* Footage */
      .clip-wrap { position: absolute; inset: 0; }
      .clip-video { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
      .cutaway { position: absolute; inset: 0; background: var(--bg); display: flex; align-items: center; justify-content: center; opacity: 0; overflow: hidden; }
      .cutaway-img { width: 82%; height: 72%; object-fit: contain; }
      .clip-caption.clip-caption-top { bottom: auto; top: 80px; }
      .clip-caption { position: absolute; background: var(--bg); color: var(--text); border-radius: 20px; padding: 22px 34px; border-inline-start: 8px solid var(--accent); box-shadow: 0 20px 50px ${rgba("#000000", 0.25)}; }
      .clip-text { font-weight: 700; }
      .clip-speaker { position: absolute; display: flex; flex-direction: column; gap: 4px; max-width: 70%; background: var(--bg); color: var(--text); padding: 16px 28px 18px; border-radius: 14px; border-inline-start: 8px solid var(--accent); box-shadow: 0 16px 40px ${rgba("#000000", 0.25)}; }
      .clip-speaker-name { font-weight: 800; white-space: nowrap; overflow: hidden; }
      .clip-speaker-title { color: var(--muted); font-weight: 600; }
      .clip-mark { position: absolute; opacity: 0.9; }
      .clip-mark img { display: block; height: 100%; width: auto; max-width: 100%; object-fit: contain; filter: drop-shadow(0 2px 8px ${rgba("#000000", 0.45)}); }
      .clip-mark-text { color: #FFFFFF; font-weight: 800; letter-spacing: 0.02em; text-shadow: 0 2px 10px ${rgba("#000000", 0.6)}; height: auto !important; max-width: none !important; line-height: normal !important; }
      .clip-mark-text[class*="-right"] { text-align: right; }
      /* Colors and models */
      .variant-grid { position: absolute; display: grid; gap: 36px; }
      .variant-card { display: flex; flex-direction: column; background: var(--card); border-radius: 28px; overflow: hidden; box-shadow: 0 24px 50px ${rgba(shadow, dark ? 0.35 : 0.08)}; min-height: 0; }
      .variant-photo { flex: 1 1 0; min-height: 0; }
      .variant-photo.on-card { background: var(--photo-bg); }
      .variant-photo .product-img { padding: 28px; }
      .variant-copy { display: flex; flex-direction: column; gap: 6px; padding: 18px 28px 24px; flex: none; }
      .variant-name { font-weight: 700; }
      .variant-note { color: var(--muted); }
      .variant-names { position: absolute; }
      .variant-name-item { position: absolute; left: 0; top: 0; width: 100%; display: flex; flex-direction: column; gap: 8px; }
      .variant-frame .variant-img { position: absolute; inset: 0; }
      /* Steps */
      .step-grid { position: absolute; display: grid; gap: 36px; }
      .step-card { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
      .step-photo { height: 420px; background: var(--card); border-radius: 24px; overflow: hidden; }
      .step-photo.on-card { background: var(--photo-bg); }
      .step-photo .product-img { padding: 24px; }
      .step-copy { display: flex; gap: 18px; align-items: flex-start; }
      .step-list { position: absolute; list-style: none; display: flex; flex-direction: column; gap: 22px; }
      .step-row { display: flex; gap: 24px; align-items: center; }
      .step-num { flex: none; width: 60px; height: 60px; border-radius: 50%; background: var(--accent); color: var(--on-accent); font-weight: 800; font-size: 26px; display: flex; align-items: center; justify-content: center; }
      .step-text { flex: 1 1 0; min-width: 0; font-weight: 600; }
      .step-hero .step-img { position: absolute; inset: 0; }
      /* In the box */
      .box-panel { position: absolute; display: flex; flex-direction: column; gap: 22px; }
      .box-list { list-style: none; display: grid; gap: 16px 40px; margin-top: 12px; }
      .box-list.two-col { grid-template-columns: 1fr 1fr; }
      .box-item { display: flex; align-items: center; gap: 18px; min-width: 0; }
      .tick { flex: none; width: 34px; height: 34px; border-radius: 50%; background: var(--accent); position: relative; }
      .tick::after { content: ""; position: absolute; left: 12px; top: 6px; width: 8px; height: 15px; border: solid var(--on-accent); border-width: 0 4px 4px 0; transform: rotate(45deg); }
      .box-text { flex: 1 1 0; min-width: 0; font-weight: 600; display: block; }
      /* Size drawing */
      .dim-frame { position: absolute; }
      .dim-line { position: absolute; background: var(--text); }
      .dim-w { height: 3px; transform-origin: center center; }
      .dim-w::before, .dim-w::after { content: ""; position: absolute; top: -12px; width: 3px; height: 27px; background: var(--text); }
      .dim-w::before { left: 0; } .dim-w::after { right: 0; }
      .dim-h { width: 3px; transform-origin: center center; }
      .dim-h::before, .dim-h::after { content: ""; position: absolute; left: -12px; height: 3px; width: 27px; background: var(--text); }
      .dim-h::before { top: 0; } .dim-h::after { bottom: 0; }
      .dim-label { position: absolute; display: flex; }
      .dim-label-w { justify-content: center; }
      .dim-value { font-weight: 700; display: block; width: 100%; }
      .dim-label-w .dim-value { text-align: center; }
      .dim-list { list-style: none; display: flex; flex-direction: column; gap: 18px; margin-top: 10px; }
      .dim-row { display: flex; align-items: center; gap: 18px; }
      .dim-row-value { flex: 1 1 0; min-width: 0; font-weight: 700; display: block; }
      .dim-icon { flex: none; width: 46px; height: 30px; position: relative; }
      .icon-width, .icon-height, .icon-depth { background: linear-gradient(var(--accent-ink), var(--accent-ink)) center / 100% 4px no-repeat; border-inline: 4px solid var(--accent-ink); }
      .icon-height { transform: rotate(90deg); }
      .icon-depth { transform: rotate(-35deg); }
      .icon-weight { background: var(--accent-ink); clip-path: polygon(28% 0, 72% 0, 100% 100%, 0 100%); }
      /* Promo badge */
      .promo { background: var(--accent); color: var(--on-accent); display: flex; flex-direction: column; gap: 4px; }
      .promo-text { font-weight: 900; letter-spacing: -0.01em; }
      .promo-sticker { position: absolute; width: 290px; border-radius: 24px; padding: 22px 26px; align-items: center; justify-content: center; text-align: center; box-shadow: 0 20px 40px ${rgba(shadow, dark ? 0.45 : 0.18)}; }
      .promo-sticker .fit { width: 100%; }
      .promo-inline { align-self: flex-start; border-radius: 14px; padding: 12px 26px; max-width: 100%; }
      .outro-copy .promo-inline { align-self: center; }
      /* QR code */
      .outro-qr { position: absolute; display: flex; flex-direction: column; align-items: center; gap: 20px; }
      .qr-tile { background: #FFFFFF; padding: 22px; border-radius: 18px; width: 100%; aspect-ratio: 1; }
      .qr-img { display: block; width: 100%; height: 100%; }
      .qr-label { color: var(--on-primary); font-weight: 600; width: 100%; text-align: center; }
      /* Customer reviews */
      .review-grid { position: absolute; display: grid; gap: 32px; }
      .review-card { background: var(--card); border-radius: 26px; padding: 40px 44px 36px; display: flex; flex-direction: column; justify-content: center; gap: 18px; min-width: 0; box-shadow: 0 24px 50px ${rgba(shadow, dark ? 0.35 : 0.08)}; border-inline-start: 8px solid var(--accent); }
      .review-text { font-weight: 600; display: block; }
      .review-who { color: var(--muted); font-weight: 600; display: block; }
      .stars { display: flex; gap: 6px; }
      .star { width: 34px; height: 34px; clip-path: polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%); background: linear-gradient(90deg, var(--accent) var(--fill), var(--line) var(--fill)); }
      /* Cert marks */
      .cert-grid { position: absolute; display: grid; gap: 28px; }
      .cert-tile { background: var(--card); border-radius: 24px; padding: 28px 24px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; min-width: 0; box-shadow: 0 24px 50px ${rgba(shadow, dark ? 0.35 : 0.08)}; }
      .cert-mark { height: 140px; width: 100%; display: flex; align-items: center; justify-content: center; flex: none; }
      .cert-mark img { max-height: 100%; max-width: 80%; object-fit: contain; display: block; }
      .cert-seal { position: relative; height: 100%; aspect-ratio: 1; border-radius: 50%; border: 6px solid var(--accent); background: var(--hi-bg); }
      .cert-check { position: absolute; left: 34%; top: 18%; width: 30%; height: 50%; border: solid var(--accent-ink); border-width: 0 10px 10px 0; transform: rotate(45deg); }
      .cert-name, .cert-note { display: block; width: 100%; text-align: center; }
      .cert-name { font-weight: 700; }
      .cert-note { color: var(--muted); }
      /* Model comparison */
      .cmp-table { position: absolute; display: flex; flex-direction: column; }
      .cmp-row { position: relative; display: grid; align-items: stretch; }
      .cmp-table.cols-2 .cmp-row { grid-template-columns: var(--cmp-label) 1fr 1fr; }
      .cmp-table.cols-3 .cmp-row { grid-template-columns: var(--cmp-label) 1fr 1fr 1fr; }
      .cmp-row .rule { position: absolute; left: 0; right: 0; top: 0; height: 2px; background: var(--line); transform-origin: left center; }
      .cmp-cell { padding: 18px 20px; min-width: 0; display: flex; align-items: center; }
      .cmp-head .cmp-col { font-weight: 800; }
      .cmp-head .cmp-cell.cmp-hi { background: var(--accent); color: var(--on-accent); border-radius: 18px 18px 0 0; }
      .cmp-val.cmp-hi { background: var(--hi-bg); }
      .cmp-table .cmp-row:last-child .cmp-hi { border-radius: 0 0 18px 18px; }
      .cmp-label-text { color: var(--muted); font-weight: 600; display: block; width: 100%; }
      .cmp-text { font-weight: 600; display: block; width: 100%; }
      .cmp-col .cmp-text { font-weight: 800; }
      /* Before and after */
      .ba-frame { position: absolute; overflow: hidden; border-radius: var(--photo-radius, 28px); background: var(--card); }
      .ba-img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; }
      .ba-after { clip-path: inset(0% 0% 0% 50%); }
      .ba-line { position: absolute; top: 0; bottom: 0; left: 50%; width: 6px; margin-left: -3px; background: #FFFFFF; box-shadow: 0 0 24px rgba(0, 0, 0, 0.35); }
      .ba-knob { position: absolute; top: 50%; left: 50%; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3); }
      .ba-tag { position: absolute; top: 28px; padding: 10px 22px; border-radius: 999px; background: rgba(0, 0, 0, 0.62); color: #FFFFFF; max-width: 40%; }
      .ba-tag-before { left: 28px; }
      .ba-tag-after { right: 28px; background: var(--accent); color: var(--on-accent); }
      .ba-tag-text { display: block; font-weight: 700; }
      /* Brand bumpers */
      .bumper { position: absolute; inset: 0; background: var(--bg); }
      .bumper-media { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
      .bumper-media.fit-contain { object-fit: contain; }
      .bumper-media.fit-cover { object-fit: cover; }
      .bumper-img.fit-contain { left: 15%; top: 15%; width: 70%; height: 70%; }
      /* Your own scenes */
      .custom-scene { position: absolute; inset: 0; }
      /* QR code with the logo in the middle (error correction H keeps it readable) */
      .qr-tile { position: relative; }
      .qr-logo { position: absolute; left: 50%; top: 50%; width: 24%; height: 24%; transform: translate(-50%, -50%); background: #FFFFFF; border-radius: 14%; padding: 3%; display: flex; }
      .qr-logo img { width: 100%; height: 100%; object-fit: contain; display: block; }
      .spot-copy { position: absolute; display: flex; flex-direction: column; gap: 26px; }
      .spot-num { font-size: 96px; line-height: 1; font-weight: 800; color: var(--accent-ink); letter-spacing: -0.02em; }
      .spot-of { font-size: 40px; font-weight: 600; color: var(--muted); letter-spacing: 0; }
      .spot-text { font-weight: 600; }
${dark ? `      .brand-logo:not(.logo-text) { background: #FFFFFF; padding: 10px 18px; border-radius: 10px; }\n` : ""}      [dir="rtl"] .bar, [dir="rtl"] .spec-row .rule { transform-origin: right center; }
      :lang(ar) .scene * { letter-spacing: 0 !important; }
      :lang(zh) .eyebrow, :lang(zh) .spec-label { letter-spacing: 0.02em; }
      :lang(zh) .fit { line-break: strict; word-break: keep-all; overflow-wrap: anywhere; }
      :lang(ja) .eyebrow, :lang(ja) .spec-label, :lang(ko) .eyebrow, :lang(ko) .spec-label { letter-spacing: 0.02em; }
      :lang(ja) .fit { line-break: strict; word-break: normal; overflow-wrap: anywhere; }
      :lang(ko) .fit { word-break: keep-all; overflow-wrap: anywhere; }
`;
}

function landscapeCss(): string {
  return `
      /* 16:9 layout */
      .bleed-copy { left: 120px; bottom: 110px; width: 1300px; height: 760px; }
      .brand-logo { left: 120px; top: 90px; height: 80px; }
      .intro-hero { left: 900px; top: 70px; width: 940px; height: 940px; }
      .intro-copy { position: absolute; left: 120px; top: 230px; width: 740px; height: 720px; display: flex; flex-direction: column; justify-content: center; gap: 30px; }
      .scene-head { left: 120px; top: 90px; width: 1680px; }
      .detail-grid { position: absolute; left: 120px; top: 300px; width: 1680px; height: 690px; display: grid; gap: 60px; transform-origin: center center; }
      .detail-grid.count-1 { grid-template-columns: 1080px 1fr; }
      .detail-grid.count-1 .detail-item { display: contents; }
      .detail-grid.count-1 .detail-card { height: 690px; }
      .detail-grid.count-1 figcaption { flex-direction: column; justify-content: center; gap: 16px; height: 690px; }
      .detail-grid.count-1 .caption { max-width: 540px; }
      .detail-grid.count-2 { grid-template-columns: 1fr 1fr; }
      .detail-grid.count-2 .detail-item { display: flex; flex-direction: column; gap: 28px; }
      .detail-grid.count-2 .detail-card { height: 540px; }
      .specs-hero { left: 80px; top: 120px; width: 800px; height: 840px; }
      .specs-panel { left: 940px; top: 0; height: 1080px; width: 860px; justify-content: center; }
      .spec-row { grid-template-columns: 300px 1fr; padding: 20px 0; }
      .feature-grid { left: 120px; top: 300px; width: 1680px; height: 680px; align-content: center; }
      .feature-grid.count-1 { grid-template-columns: 1fr; }
      .feature-grid.count-2 { grid-template-columns: 1fr 1fr; }
      .feature-grid.count-3, .feature-grid.count-4 { grid-template-columns: 1fr 1fr; }
      .feature-grid.count-3 .feature-card:last-child { grid-column: 1 / span 2; }
      .feature-card { min-height: 220px; }
      .outro-copy { left: 160px; top: 0; width: 1600px; height: 1080px; justify-content: center; }
      .gallery-frame { left: 360px; top: 250px; width: 1200px; height: 730px; }
      .gallery-dots { left: 120px; bottom: 90px; }
      .spot-hero { left: 1000px; top: 100px; width: 840px; height: 880px; }
      .spot-copy { left: 120px; top: 0; width: 820px; height: 1080px; justify-content: center; }
      .clip-caption { left: 120px; bottom: 90px; width: 1040px; }
      .clip-speaker { left: 120px; bottom: 260px; }
      .clip-mark { height: 72px; max-width: 280px; }
      .clip-mark-text { width: 480px; }
      .clip-mark-top-right { right: 80px; top: 64px; } .clip-mark-top-left { left: 80px; top: 64px; }
      .clip-mark-bottom-right { right: 80px; bottom: 64px; } .clip-mark-bottom-left { left: 80px; bottom: 64px; }
      .variant-grid { left: 120px; top: 300px; width: 1680px; height: 690px; }
      .variant-grid.count-2 { grid-template-columns: repeat(2, 1fr); padding: 0 180px; }
      .variant-grid.count-3 { grid-template-columns: repeat(3, 1fr); }
      .variant-grid.count-4 { grid-template-columns: repeat(4, 1fr); gap: 28px; }
      .step-grid { left: 120px; top: 300px; width: 1680px; height: 700px; }
      .step-grid.count-2 { grid-template-columns: repeat(2, 1fr); }
      .step-grid.count-3 { grid-template-columns: repeat(3, 1fr); }
      .step-grid.count-4 { grid-template-columns: repeat(4, 1fr); gap: 28px; }
      .step-grid.count-4 .step-photo { height: 380px; }
      .step-list { left: 120px; top: 300px; width: 820px; height: 700px; justify-content: center; }
      .step-hero { left: 1000px; top: 120px; width: 840px; height: 880px; }
      .box-hero { left: 80px; top: 120px; width: 800px; height: 840px; }
      .box-panel { left: 940px; top: 0; height: 1080px; width: 860px; justify-content: center; }
      .dims-head { left: 1200px; top: 0; height: 1080px; width: 600px; justify-content: center; }
      .promo-sticker { left: 1520px; top: 110px; }
      .review-grid { left: 120px; top: 300px; width: 1680px; height: 690px; align-content: center; }
      .review-grid.count-1 { grid-template-columns: 1fr; padding: 0 160px; }
      .review-grid.count-2 { grid-template-columns: 1fr 1fr; }
      .review-grid.count-3 { grid-template-columns: repeat(3, 1fr); }
      .cert-grid { left: 120px; top: 300px; width: 1680px; height: 690px; align-content: center; justify-content: center; grid-template-columns: repeat(3, 400px); }
      .cert-grid.count-1 { grid-template-columns: 440px; }
      .cert-grid.count-2 { grid-template-columns: repeat(2, 440px); }
      .cert-grid.count-4 { grid-template-columns: repeat(4, 380px); }
      .cmp-table { left: 120px; top: 290px; width: 1680px; --cmp-label: 420px; }
      .outro-copy.has-qr { left: 120px; width: 1180px; }
      .outro-qr { left: 1420px; top: 300px; width: 360px; }
`;
}

function squareCss(): string {
  return `
      .bleed-copy { left: 70px; bottom: 80px; width: 940px; height: 820px; }
      /* 1:1 layout */
      .brand-logo { left: 70px; top: 60px; height: 70px; }
      .brand-logo img { max-height: 60px; max-width: 260px; }
      .intro-copy { position: absolute; left: 70px; top: 150px; width: 940px; height: 400px; display: flex; flex-direction: column; justify-content: flex-start; gap: 18px; }
      .intro-hero { left: 190px; top: 470px; width: 700px; height: 590px; }
      .scene-head { left: 70px; top: 60px; width: 940px; gap: 14px; }
      .detail-grid { position: absolute; left: 70px; top: 250px; width: 940px; height: 770px; display: grid; gap: 30px; transform-origin: center center; }
      .detail-grid.count-1 { grid-template-columns: 1fr; }
      .detail-grid .detail-item { display: flex; flex-direction: column; gap: 22px; }
      .detail-grid.count-1 .detail-card { height: 600px; }
      .detail-grid.count-2 { grid-template-columns: 1fr 1fr; }
      .detail-grid.count-2 .detail-card { height: 560px; }
      .detail-grid.count-2 .detail-card .product-img { padding: 24px; }
      .specs-hero { left: 10px; top: 240px; width: 400px; height: 660px; }
      .specs-panel { left: 420px; top: 0; height: 1080px; width: 610px; justify-content: center; gap: 16px; }
      .spec-row { grid-template-columns: 220px 1fr; padding: 14px 0; gap: 18px; }
      .feature-grid { left: 70px; top: 250px; width: 940px; height: 770px; align-content: center; gap: 20px; grid-template-columns: 1fr; }
      .feature-card { min-height: 130px; padding-block: 26px; padding-inline: 104px 28px; border-inline-start-width: 8px; }
      .badge { inset-inline-start: 22px; width: 64px; height: 64px; margin-top: -32px; }
      .outro-copy { left: 80px; top: 0; width: 920px; height: 1080px; justify-content: center; gap: 28px; }
      .outro-logo img { max-height: 90px; max-width: 420px; }
      .gallery-frame { left: 90px; top: 250px; width: 900px; height: 720px; }
      .gallery-dots { left: 70px; bottom: 50px; }
      .spot-copy { left: 70px; top: 70px; width: 940px; height: 440px; justify-content: center; gap: 18px; }
      .spot-num { font-size: 80px; }
      .spot-hero { left: 220px; top: 500px; width: 640px; height: 560px; }
      .clip-caption { left: 70px; bottom: 70px; width: 940px; }
      .clip-speaker { left: 70px; bottom: 250px; }
      .clip-mark { height: 56px; max-width: 220px; }
      .clip-mark-text { width: 400px; }
      .clip-mark-top-right { right: 56px; top: 50px; } .clip-mark-top-left { left: 56px; top: 50px; }
      .clip-mark-bottom-right { right: 56px; bottom: 50px; } .clip-mark-bottom-left { left: 56px; bottom: 50px; }
      .variant-grid { left: 70px; top: 250px; width: 940px; height: 770px; gap: 24px; grid-template-columns: 1fr 1fr; }
      .variant-grid.count-3, .variant-grid.count-4 { grid-template-rows: 1fr 1fr; }
      .variant-copy { padding: 12px 20px 16px; }
      .step-list { left: 70px; top: 250px; width: 560px; height: 770px; justify-content: center; gap: 18px; }
      .step-num { width: 52px; height: 52px; font-size: 22px; }
      .step-row { gap: 18px; }
      .step-hero { left: 650px; top: 280px; width: 400px; height: 720px; }
      .box-hero { left: 10px; top: 240px; width: 400px; height: 660px; }
      .box-panel { left: 420px; top: 0; height: 1080px; width: 610px; justify-content: center; gap: 16px; }
      .box-list { gap: 12px; }
      .dims-head { left: 70px; top: 60px; width: 940px; }
      .dims-head .dim-list { flex-direction: row; flex-wrap: wrap; gap: 12px 40px; margin-top: 0; }
      .dims-head .dim-row { width: 320px; }
      .promo-sticker { left: 770px; top: 600px; width: 260px; padding: 18px 20px; }
      .review-grid { left: 70px; top: 250px; width: 940px; height: 770px; align-content: center; grid-template-columns: 1fr; gap: 22px; }
      .review-card { padding: 28px 34px; gap: 12px; }
      .cert-grid { left: 70px; top: 250px; width: 940px; height: 770px; align-content: center; grid-template-columns: repeat(3, 1fr); gap: 22px; }
      .cert-grid.count-1 { grid-template-columns: 420px; justify-content: center; }
      .cert-grid.count-2, .cert-grid.count-4 { grid-template-columns: repeat(2, 1fr); }
      .cert-mark { height: 110px; }
      .cmp-table { left: 70px; top: 250px; width: 940px; --cmp-label: 250px; }
      .cmp-cell { padding: 14px 14px; }
      .outro-copy.has-qr { left: 60px; width: 620px; }
      .outro-qr { left: 720px; top: 330px; width: 300px; }
`;
}

/** 4:5 starts from the 1:1 layout and uses the extra 270 px of height. */
function feedCss(): string {
  return `
      .bleed-copy { left: 70px; bottom: 110px; width: 940px; height: 1000px; }
      /* 4:5 layout */
      .brand-logo { top: 70px; }
      .intro-copy { top: 170px; height: 440px; }
      .intro-hero { left: 150px; top: 600px; width: 780px; height: 700px; }
      .scene-head { top: 70px; }
      .detail-grid { top: 270px; height: 1010px; }
      .detail-grid.count-1 .detail-card { height: 800px; }
      .detail-grid.count-2 .detail-card { height: 760px; }
      .specs-panel { left: 70px; top: 70px; width: 940px; height: auto; justify-content: flex-start; }
      .specs-hero { left: 240px; top: 800px; width: 600px; height: 500px; }
      .spec-row { grid-template-columns: 260px 1fr; }
      .feature-grid { top: 270px; height: 1010px; gap: 28px; }
      .feature-card { min-height: 160px; }
      .outro-copy { top: 90px; height: 600px; }
      .outro-hero { left: 210px; top: 680px; width: 660px; height: 600px; }
      .outro-hero .halo { background: rgba(255, 255, 255, 0.1); }
      .gallery-frame { left: 90px; top: 270px; width: 900px; height: 980px; }
      .spot-copy { top: 90px; height: 500px; }
      .spot-hero { left: 190px; top: 610px; width: 700px; height: 680px; }
      .clip-caption { bottom: 90px; }
      .clip-speaker { bottom: 280px; }
      .variant-grid { top: 270px; height: 1000px; }
      .step-list { left: 70px; top: 270px; width: 940px; height: auto; justify-content: flex-start; }
      .step-hero { left: 190px; top: 690px; width: 700px; height: 610px; }
      .box-panel { left: 70px; top: 70px; width: 940px; height: auto; justify-content: flex-start; }
      .box-list { gap: 10px; }
      .box-hero { left: 240px; top: 760px; width: 600px; height: 540px; }
      .dims-head { top: 70px; }
      .promo-sticker { left: 760px; top: 600px; width: 270px; }
      .review-grid, .cert-grid { top: 270px; height: 1010px; }
      .cmp-table { top: 270px; }
      .outro-copy.has-qr { left: 80px; width: 920px; top: 90px; height: 600px; }
      .outro-qr { left: 370px; top: 760px; width: 340px; }
`;
}

function portraitCss(): string {
  return `
      .bleed-copy { left: 120px; top: 300px; width: 660px; height: 948px; }
      /* 9:16 layout. All text stays inside the area that TikTok, Reels and Shorts leave clear
         (x 120-888 above y=840, x 120-780 down to y=1248); product images use the rest. */
      .brand-logo { left: 120px; top: 150px; height: 80px; }
      .intro-copy { position: absolute; left: 120px; top: 300px; width: 768px; height: 530px; display: flex; flex-direction: column; justify-content: flex-start; gap: 24px; }
      .intro-hero { left: 90px; top: 830px; width: 900px; height: 960px; }
      .scene-head { left: 120px; top: 300px; width: 768px; gap: 14px; }
      .detail-body { position: absolute; left: 90px; top: 480px; width: 900px; height: 1340px; display: flex; flex-direction: column; gap: 36px; }
      .detail-captions { margin-left: 30px; width: 660px; display: flex; flex-direction: column; gap: 18px; flex: none; }
      .detail-grid { position: relative; flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 30px; transform-origin: center center; }
      .detail-grid .detail-card { flex: 1 1 0; min-height: 0; }
      .detail-grid.count-2 .detail-card .product-img { padding: 28px; }
      .specs-hero { left: 190px; top: 1250px; width: 700px; height: 580px; }
      .specs-panel { left: 120px; top: 300px; width: 768px; }
      .specs-panel .spec-list { width: 660px; margin-top: 8px; }
      .spec-row { grid-template-columns: 250px 1fr; padding: 16px 0; gap: 20px; }
      .feature-grid { left: 120px; top: 490px; width: 660px; grid-template-columns: 1fr; gap: 16px; }
      .feature-card { min-height: 130px; padding-block: 22px; padding-inline: 108px 26px; border-inline-start-width: 8px; }
      .badge { inset-inline-start: 24px; width: 66px; height: 66px; margin-top: -33px; font-size: 28px; }
      .features-hero { left: 240px; top: 1270px; width: 700px; height: 580px; }
      .features-hero .halo, .features-hero .floor { display: none; }
      .outro-hero .halo { background: rgba(255, 255, 255, 0.1); }
      .outro-hero { left: 140px; top: 960px; width: 800px; height: 860px; }
      .outro-copy { left: 192px; top: 288px; width: 696px; height: 552px; justify-content: center; gap: 22px; }
      .outro-logo { padding: 22px 36px; }
      .outro-logo img { max-height: 90px; max-width: 520px; }
      .gallery-frame { left: 90px; top: 560px; width: 900px; height: 1200px; }
      .gallery-dots { left: 120px; top: 500px; }
      [dir="rtl"] .detail-captions { margin-right: auto; }
      .spot-copy { left: 120px; top: 300px; width: 768px; height: 540px; justify-content: flex-start; }
      .spot-hero { left: 140px; top: 900px; width: 800px; height: 900px; }
      .clip-caption { left: 120px; top: 300px; width: 768px; }
      .clip-speaker { left: 120px; bottom: 880px; max-width: 768px; }
      .clip-mark { height: 60px; max-width: 240px; }
      .clip-mark-text { width: 420px; }
      /* 9:16: the platforms' buttons cover the corners, so the mark stays at the top of the safe area, on its side */
      .clip-mark-top-right, .clip-mark-bottom-right { right: 192px; top: 300px; } .clip-mark-top-left, .clip-mark-bottom-left { left: 120px; top: 300px; }
      .clip-caption.clip-caption-under-mark { top: 412px; }
      .variant-names { left: 120px; top: 520px; width: 768px; height: 160px; }
      .variant-frame { left: 90px; top: 760px; width: 900px; height: 1060px; }
      .variant-dots { left: 120px; top: 700px; }
      .step-list { left: 120px; top: 490px; width: 660px; gap: 18px; }
      .step-hero { left: 140px; top: 1260px; width: 800px; height: 580px; }
      .box-panel { left: 120px; top: 300px; width: 768px; gap: 16px; }
      .box-panel .box-list { width: 660px; gap: 10px; }
      .box-hero { left: 190px; top: 1250px; width: 700px; height: 580px; }
      .dims-head { width: 660px; }
      .review-grid { left: 120px; top: 490px; width: 660px; height: 750px; align-content: start; grid-template-columns: 1fr; gap: 18px; }
      .review-card { padding: 24px 28px; gap: 10px; }
      .star { width: 28px; height: 28px; }
      .reviews-hero, .certs-hero, .compare-hero { left: 240px; top: 1270px; width: 700px; height: 580px; }
      .reviews-hero .halo, .reviews-hero .floor, .certs-hero .halo, .certs-hero .floor, .compare-hero .halo, .compare-hero .floor { display: none; }
      .cert-grid { left: 120px; top: 490px; width: 660px; grid-template-columns: 1fr 1fr; gap: 18px; }
      .cert-grid.count-1 { grid-template-columns: 1fr; }
      .cert-tile { padding: 20px 18px; gap: 8px; }
      .cert-mark { height: 100px; }
      .cmp-table { left: 120px; top: 490px; width: 660px; --cmp-label: 190px; }
      .cmp-cell { padding: 12px 10px; }
      .ba-tag-before { left: 40px; }
      .ba-tag-after { right: 130px; }
      .outro-copy.has-qr { left: 192px; top: 288px; width: 696px; height: 552px; }
      .outro-qr { left: 330px; top: 980px; width: 420px; }
`;
}

/** @font-face rules for the brand's own font files. */
function brandFontCss(a: AssetMap): string {
  const fmt = (f: string) => ({ ".woff2": "woff2", ".woff": "woff", ".ttf": "truetype", ".otf": "opentype" })[f.slice(f.lastIndexOf(".")).toLowerCase()] ?? "truetype";
  const rules: string[] = [];
  if (a.fonts?.heading) rules.push(`      @font-face { font-family: "Brand Heading"; src: url("${a.fonts.heading}") format("${fmt(a.fonts.heading)}"); font-display: block; }`);
  if (a.fonts?.body) rules.push(`      @font-face { font-family: "Brand Body"; src: url("${a.fonts.body}") format("${fmt(a.fonts.body)}"); font-display: block; }`);
  return rules.length ? `\n      /* Brand fonts (supplied by you; check that their license allows video use). */\n${rules.join("\n")}\n` : "";
}

/** Brand fonts and look adjustments, after the style so they win. */
function lookCss(p: Product, a: AssetMap): string {
  const out: string[] = [];
  if (a.fonts?.body) out.push(`      #root { font-family: "Brand Body", var(--font-stack); }`);
  if (a.fonts?.heading) out.push(`      #root :is(.title, .head-name, .outro-name, .spot-num, .logo-text, .variant-name, .promo-text, .cta-headline, .step-num, .badge) { font-family: "Brand Heading", var(--font-stack); }`);
  const l = p.brand.look;
  if (l?.radius !== undefined) {
    const r = l.radius;
    out.push(`      :root { --photo-radius: ${r}px; }`);
    out.push(`      .detail-card, .feature-card, .variant-card, .step-photo, .clip-caption { border-radius: ${r}px; }`);
  }
  if (l?.shadow === "none") out.push(`      .detail-card, .feature-card, .variant-card, .product-img.on-card, .promo-sticker { box-shadow: none; }`);
  if (l?.shadow === "strong") out.push(`      .detail-card, .feature-card, .variant-card, .product-img.on-card { box-shadow: 0 40px 80px rgba(0, 0, 0, 0.28); }`);
  return out.length ? `      /* Brand look */\n${out.join("\n")}\n` : "";
}

// ---------------------------------------------------------------- document

/** Shrinks each .fit box's font inside one scene until its text fits; records results for checks. */
function fitScript(id: string): string {
  return `
        function opmFit() {
          var report = [];
          root.querySelectorAll(".fit").forEach(function (el) {
            var max = +el.dataset.fitMax, min = +el.dataset.fitMin, size = max;
            el.style.fontSize = size + "px";
            while (size > min && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) {
              size -= 1;
              el.style.fontSize = size + "px";
            }
            var ok = !(el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
            el.dataset.fitResult = ok ? "ok" : "overflow";
            report.push({ text: el.textContent, size: size, ok: ok });
          });
          window.__opmFit = window.__opmFit || {};
          window.__opmFit[${JSON.stringify(id)}] = report;
        }
        opmFit();
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(opmFit);`;
}

export interface Composition {
  /** Project-relative path → file contents. */
  files: Record<string, string>;
  duration: number;
}

/** How each scene leaves before the next one starts (theme "transition"). */
const EXITS: Record<string, string | undefined> = {
  lift: `{opacity:0,y:-20,duration:0.35,ease:"power2.in"}`,
  fade: `{opacity:0,duration:0.35,ease:"power1.in"}`,
  slide: `{opacity:0,x:-120,duration:0.35,ease:"power2.in"}`,
  zoom: `{opacity:0,scale:1.08,duration:0.35,ease:"power2.in"}`,
  cut: undefined,
};

/** Mirror horizontal positions for right-to-left text (16:9 and 1:1 only; 9:16 keeps its safe-area layout). */
function mirror(css: string): string {
  return css.replace(/(?<![-\w])(left|right):/g, (_, side: string) => (side === "left" ? "right:" : "left:"));
}

export function buildComposition(input: RenderInput): Composition {
  const { product: p, scenes, format: f, assets: a, fps } = input;
  const { width, height } = FORMATS[f];
  const look = p.brand.look;
  const pace = look?.motion === "calm" ? 1.25 : look?.motion === "lively" ? 0.8 : 1;
  const base = STYLES[p.style];
  const th = p.theme;
  const style = {
    ...base,
    speed: base.speed * pace * (th?.speed ?? 1),
    distance: base.distance * (th?.distance ?? 1),
    ease: { ...base.ease, ...(th?.ease ?? {}) },
    css: base.css + (th?.css ? `\n      /* theme: ${(th.name ?? "custom").replace(/\*\//g, "")} */\n${th.css}\n` : ""),
  };

  const rtl = RTL_LANGUAGES.includes(p.language);
  // In 9:16 the text sits at the edge of the platforms' safe area, so a scene that slides out would
  // pass over it: there it fades out in place.
  const exit = f === "portrait" && th?.transition === "slide" ? EXITS.fade : EXITS[th?.transition ?? "lift"]?.replace("x:-120", rtl ? "x:120" : "x:-120");
  lineScale = p.language === "ar" ? 1.22 : 1;
  const files: Record<string, string> = {};
  const mounts: string[] = [];
  let t = 0;
  scenes.forEach((sc, i) => {
    const id = sc.id;
    const d = sc.duration;
    const scene = BUILDERS[sc.shot](p, a, f, sc);
    const file = `compositions/${pad2(i)}-${id}.html`;
    const S = `[data-composition-id="${id}"]`;
    // Tweens go through fromTo()/to() below, which skip targets this product does not have.
    // The slow push-in grows with the scene, so a long scene (a voiceover can lengthen one) keeps moving.
    const motion = scene.motion.map((m) => `        ${styleMotion(m, style, rtl).replace(/^tl\.(fromTo|to)\(/, "$1(").replace(/\{scale:1\.(\d+),duration:D-/, (_x, f: string) => `{scale:1+0.${f}*Math.max(1,D/6),duration:D-`)};`);
    // A scene longer than any built-in length (a voiceover lengthened it): a soft glow of the accent
    // color drifts across the background, so the picture does not stand still while the voice speaks.
    // Text and photos stay where they are (safe areas and type sizes are unchanged).
    const drift = d > 8 && sc.shot !== "clips";
    if (drift) motion.push(`        fromTo(S+" .drift",{xPercent:-22},{xPercent:22,duration:D-0.8,ease:"sine.inOut"},T+0.4);`);
    if (i < scenes.length - 1 && exit) {
      motion.push(`        to(S+" .stage",${exit},T+D-0.38);`);
    }
    const title = sc.shot === "spotlight" ? `Selling-point spotlight ${(sc.index ?? 0) + 1}` : SHOTS[sc.shot].title;
    files[file] = `<!-- ${title}. Times below are relative to the start of this scene. -->
<template id="${id}-template">
  <div data-composition-id="${id}" data-width="${width}" data-height="${height}" data-duration="${d}">
    <div class="scene shot-${sc.shot} fmt-${f}${th ? " has-theme" : ""}">${drift ? `\n      <div class="drift" aria-hidden="true"></div>` : ""}
      <div class="stage">${scene.html}
      </div>
    </div>
    <script>
      (function () {
        var S = ${JSON.stringify(S)}, T = 0, D = ${d};
        var root = document.querySelector(S);
${fitScript(id)}
        var tl = gsap.timeline({ paused: true });
        function fromTo(t, a, b, at) { if (document.querySelector(t)) tl.fromTo(t, a, b, at); }
        function to(t, b, at) { if (document.querySelector(t)) tl.to(t, b, at); }
${motion.join("\n")}
        window.__timelines = window.__timelines || {};
        window.__timelines[${JSON.stringify(id)}] = tl;
      })();
    </script>
  </div>
</template>
`;
    mounts.push(
      `      <div id="scene-${i + 1}" class="scene-mount" data-composition-id="${id}" data-composition-src="${file}" data-start="${+t.toFixed(3)}" data-duration="${d}" data-track-index="0" data-width="${width}" data-height="${height}"></div>`,
    );
    t += d;
  });
  const duration = Math.round(t * 1000) / 1000;
  const m = input.music;
  if (m) {
    mounts.push(
      `      <audio id="music" src="${esc(m.src)}" data-start="0" data-duration="${duration}" data-media-start="${m.start}" data-volume="${m.volume}" data-fade-in="${Math.min(m.fadeIn, duration / 2)}" data-fade-out="${Math.min(m.fadeOut, duration / 2)}" data-track-index="1"></audio>`,
    );
  }
  if (input.voice) {
    mounts.push(`      <audio id="voice" src="${esc(input.voice.src)}" data-start="0" data-duration="${duration}" data-media-start="0" data-volume="${input.voice.volume}" data-track-index="2"></audio>`);
  }
  if (input.captions) {
    files["compositions/captions.html"] = input.captions.html;
    mounts.push(`      <div id="captions" class="scene-mount captions-mount" data-track-kind="captions" data-composition-id="captions" data-composition-src="compositions/captions.html" data-start="0" data-duration="${duration}" data-track-index="4" data-width="${width}" data-height="${height}"></div>`);
  }
  if (input.sfx) {
    mounts.push(`      <audio id="sfx" src="${esc(input.sfx.src)}" data-start="0" data-duration="${duration}" data-media-start="0" data-volume="${input.sfx.volume}" data-track-index="3"></audio>`);
  }
  const families = input.fonts?.families ?? [];
  const layout = f === "feed" ? squareCss() + feedCss() : by(f, landscapeCss(), portraitCss(), squareCss());
  files["index.html"] = `<!doctype html>
<!-- Generated by Open Product Motion. Edit freely: colors live in :root below, each scene is a file in compositions/. -->
<html lang="${p.language}" dir="${rtl ? "rtl" : "ltr"}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <title>${esc(p.name)} (${FORMATS[f].label})</title>
    <script src="vendor/gsap.min.js"></script>
    <style>${input.fonts?.css ?? ""}${brandFontCss(a)}${baseCss(p, f, families)}${rtl && f !== "portrait" ? mirror(layout) : layout}${style.css}${lookCss(p, a)}${input.captions?.css ?? ""}      .scene-mount { position: absolute; left: 0; top: 0; width: ${width}px; height: ${height}px; }
    </style>
  </head>
  <body>
    <div id="root" class="fmt-${f} style-${p.style}${th ? " has-theme" : ""}" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}" data-fps="${fps}">
${mounts.join("\n")}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`;
  return { files, duration };
}
