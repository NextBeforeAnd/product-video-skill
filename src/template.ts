import { RTL_LANGUAGES, type Music, type Product } from "./schema.ts";
import { SHOTS, type ShotId } from "./shots.ts";
import { readableOn, rgba, inkOn, luminance, mix } from "./color.ts";
import type { Scene } from "./plan.ts";
import { STYLES, styleMotion } from "./styles.ts";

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

function intro(p: Product, a: AssetMap, f: Format, sc: Scene): Built {
  const L = f !== "portrait";
  const html = `
    ${logoBlock(p, a, "brand-logo")}
    ${heroFrame(a, "intro-hero", p.name)}
    <div class="intro-copy">
      ${p.sku ? `<div class="eyebrow">${esc(p.labels.sku)} ${esc(p.sku)}</div>` : ""}
      ${fit("h1", "title", p.name, by(f, 88, 80, 58), 40, 3, 1.12)}
      ${p.tagline ? fit("p", "tagline", p.tagline, by(f, 38, 36, 32), 28, 2, 1.25) : ""}
      <div class="bar"></div>
    </div>`;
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
  ];
  return { html, motion };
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
  // 9:16 and 4:5 have room for the product under the closing text.
  const L = f === "landscape" || f === "square";
  const html = `
    <div class="outro-bg"></div>
    ${L ? "" : `<div class="hero-frame outro-hero"><div class="halo"></div><img class="product-img${onCard(a, a.hero)}" src="${esc(a.hero)}" alt="${esc(p.name)}" /></div>`}
    <div class="outro-copy">
      ${logoBlock(p, a, "outro-logo")}
      ${fit("h2", "outro-name", p.name, by(f, 50, 44, 44), 30, 2, 1.15)}
      ${p.cta ? `<div class="cta">${fit("div", "cta-headline", p.cta.headline, by(f, 40, 36, 36), 28, 2, 1.2)}</div>` : ""}
      ${p.cta?.detail ? fit("div", "cta-detail", p.cta.detail, by(f, 34, 30, 30), 28, 2, 1.25) : ""}
    </div>`;
  const motion = [
    `tl.fromTo(S+" .outro-bg",{scaleY:0},{scaleY:1,duration:0.6,ease:"power3.inOut"},T)`,
    `tl.fromTo(S+" .outro-hero .product-img",{opacity:0,y:100},{opacity:1,y:0,duration:0.9,ease:"power3.out"},T+0.3)`,
    `tl.fromTo(S+" .outro-logo",{opacity:0,scale:0.85},{opacity:1,scale:1,duration:0.7,ease:"back.out(1.6)"},T+0.35)`,
    `tl.fromTo(S+" .outro-name",{opacity:0,y:24},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.5)`,
    `tl.fromTo(S+" .cta",{opacity:0,y:24},{opacity:1,y:0,duration:0.6,ease:"power2.out"},T+0.6)`,
    `tl.fromTo(S+" .cta-detail",{opacity:0},{opacity:1,duration:0.5},T+0.7)`,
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

const BUILDERS: Record<ShotId | "spotlight", (p: Product, a: AssetMap, f: Format, sc: Scene) => Built> = {
  intro,
  gallery,
  detail,
  specs,
  features,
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
      }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: var(--bg); }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: var(--bg);
        color: var(--text); font-family: ${stack}; }
      .scene { position: absolute; inset: 0; overflow: hidden; background: var(--bg); }
      .stage { position: absolute; inset: 0; }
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
`;
}

function squareCss(): string {
  return `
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
`;
}

/** 4:5 starts from the 1:1 layout and uses the extra 270 px of height. */
function feedCss(): string {
  return `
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
`;
}

function portraitCss(): string {
  return `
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
`;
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

/** Mirror horizontal positions for right-to-left text (16:9 and 1:1 only; 9:16 keeps its safe-area layout). */
function mirror(css: string): string {
  return css.replace(/(?<![-\w])(left|right):/g, (_, side: string) => (side === "left" ? "right:" : "left:"));
}

export function buildComposition(input: RenderInput): Composition {
  const { product: p, scenes, format: f, assets: a, fps } = input;
  const { width, height } = FORMATS[f];
  const style = STYLES[p.style];
  const rtl = RTL_LANGUAGES.includes(p.language);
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
    const motion = scene.motion.map((m) => `        ${styleMotion(m, style, rtl).replace(/^tl\.(fromTo|to)\(/, "$1(")};`);
    if (i < scenes.length - 1) {
      motion.push(`        to(S+" .stage",{opacity:0,y:-20,duration:0.35,ease:"power2.in"},T+D-0.38);`);
    }
    const title = sc.shot === "spotlight" ? `Selling-point spotlight ${(sc.index ?? 0) + 1}` : SHOTS[sc.shot].title;
    files[file] = `<!-- ${title}. Times below are relative to the start of this scene. -->
<template id="${id}-template">
  <div data-composition-id="${id}" data-width="${width}" data-height="${height}" data-duration="${d}">
    <div class="scene shot-${sc.shot}">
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
    <style>${input.fonts?.css ?? ""}${baseCss(p, f, families)}${rtl && f !== "portrait" ? mirror(layout) : layout}${style.css}      .scene-mount { position: absolute; left: 0; top: 0; width: ${width}px; height: ${height}px; }
    </style>
  </head>
  <body>
    <div id="root" class="fmt-${f} style-${p.style}" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}" data-fps="${fps}">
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
