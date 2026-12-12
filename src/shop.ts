import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readTable } from "./table.ts";
import { LIMITS, textWidth } from "./schema.ts";
import type { ImportedProduct, ImportResult } from "./import.ts";

/** Product exports this importer understands without renaming columns. */
export type ShopFormat = "shopify" | "woocommerce";

const norm = (h: string) => h.trim().toLowerCase().replace(/\s+/g, " ");

/** Which shop exported this header row, if any. Old and new Shopify column names both count. */
export function detectShop(header: string[]): ShopFormat | undefined {
  const h = new Set(header.map(norm));
  if ((h.has("handle") || h.has("url handle")) && h.has("title") && (h.has("image src") || h.has("product image url"))) return "shopify";
  if (h.has("name") && h.has("type") && h.has("images") && (h.has("sku") || h.has("short description"))) return "woocommerce";
  return undefined;
}

/** Plain text from shop HTML: tags removed, entities decoded, whitespace collapsed. */
export function htmlText(html: string): string {
  return decode(html.replace(/<(br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
    .replace(/[ \t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

function decode(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", deg: "°", times: "×", reg: "®", trade: "™", copy: "©" };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return named[e.toLowerCase()] ?? m;
  });
}

/** List items of shop HTML, in order: the usual place for selling points. */
export function htmlBullets(html: string): string[] {
  return [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => htmlText(m[1]!)).filter(Boolean);
}

/** Shorten to `max` width units at a word or sentence boundary; undefined when nothing sensible fits. */
export function shorten(s: string, max: number): string | undefined {
  const t = s.replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  if (textWidth(t) <= max) return t;
  const sentence = /^(.+?[.!?。！？])(\s|$)/u.exec(t)?.[1];
  if (sentence && textWidth(sentence) <= max) return sentence;
  let out = "";
  for (const ch of t) {
    if (textWidth(out + ch + "…") > max) break;
    out += ch;
  }
  const cut = /\s/.test(t[out.length] ?? " ") ? out : out.replace(/\s+\S*$/, "");
  const r = (cut.length >= out.length * 0.6 ? cut : out).replace(/[\s,;:–—-]+$/, "");
  return r ? r + "…" : undefined;
}

export function slug(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "product"
  );
}

export interface Draft {
  folder: string;
  row: number;
  name: string;
  sku?: string;
  brand?: string;
  tagline?: string;
  features: string[];
  specs: { label: string; value: string }[];
  /** Image URLs or paths, first one is the hero. */
  images: string[];
  variants: { image: string; name: string }[];
  dimensions?: { width?: string; height?: string; depth?: string; weight?: string };
  notes: string[];
}

type Row = Record<string, string>;

function rowsOf(table: string[][]): Row[] {
  const header = table[0]!.map(norm);
  return table.slice(1).map((cells) => Object.fromEntries(header.map((h, i) => [h, (cells[i] ?? "").trim()])));
}

const pick = (r: Row, ...keys: string[]) => {
  for (const k of keys) if (r[k]) return r[k]!;
  return "";
};

export function addSpec(d: Draft, label: string, value: string) {
  const l = shorten(label, LIMITS.specLabel);
  const v = value.trim();
  if (!l || !v) return;
  if (d.specs.length >= LIMITS.specs) return;
  if (textWidth(v) > LIMITS.specValue) {
    d.notes.push(`spec "${label}" left out: "${v.slice(0, 60)}" is too long for the spec card`);
    return;
  }
  if (!d.specs.some((s) => s.label === l)) d.specs.push({ label: l, value: v });
}

/** Name, tagline and selling points from the title and description, shortened only when needed. */
export function texts(d: Draft, title: string, html: string, seo: string) {
  const name = shorten(title, LIMITS.name);
  if (name && name !== title.trim()) d.notes.push(`name shortened to fit on screen: "${name}"`);
  d.name = name ?? title;
  const plain = htmlText(html.replace(/<ul[\s\S]*?<\/ul>|<ol[\s\S]*?<\/ol>/gi, " "));
  const tag = shorten(seo || plain.split("\n")[0] || "", LIMITS.tagline);
  if (tag) {
    d.tagline = tag;
    if (tag.endsWith("…")) d.notes.push("tagline shortened from the description; check it reads well");
  }
  for (const b of htmlBullets(html)) {
    if (d.features.length >= LIMITS.features) break;
    if (textWidth(b) <= LIMITS.feature) {
      d.features.push(b);
      continue;
    }
    // "Heading<br>explanation" or "Heading: explanation" bullets: the heading alone is the selling point.
    const head = b.split("\n")[0]!.trim();
    const lead = head.split(/\s*[:：]\s+|\s+[–—-]\s+/)[0]!.trim();
    const short = [head, lead].find((h) => h && h !== b && textWidth(h) <= LIMITS.feature && !d.features.includes(h));
    if (short) {
      d.features.push(short);
      d.notes.push(`selling point shortened to its first line: "${short}"`);
    } else d.notes.push(`selling point left out (too long for the screen): "${b.slice(0, 60)}…"`);
  }
}

/** Shopify product CSV (old "Handle/Image Src" and current "URL handle/Product image URL" headers). */
function fromShopify(rows: Row[]): Draft[] {
  const byHandle = new Map<string, { first: number; rows: Row[] }>();
  rows.forEach((r, i) => {
    const h = pick(r, "url handle", "handle");
    if (!h) return;
    if (!byHandle.has(h)) byHandle.set(h, { first: i + 2, rows: [] });
    byHandle.get(h)!.rows.push(r);
  });
  const out: Draft[] = [];
  for (const [handle, g] of byHandle) {
    const head = g.rows.find((r) => r.title) ?? g.rows[0]!;
    const d: Draft = { folder: slug(handle), row: g.first, name: "", features: [], specs: [], images: [], variants: [], notes: [] };
    texts(d, head.title ?? "", pick(head, "description", "body (html)"), pick(head, "seo description"));
    const sku = g.rows.map((r) => pick(r, "sku", "variant sku")).find(Boolean);
    if (sku && g.rows.filter((r) => pick(r, "sku", "variant sku")).length === 1) d.sku = shorten(sku, LIMITS.sku);
    if (head.vendor) d.brand = shorten(head.vendor, LIMITS.brandName);
    // Images in their position order; variant images go to the variants shot.
    const imgs = g.rows
      .map((r) => ({ src: pick(r, "product image url", "image src"), pos: Number(pick(r, "image position")) || 999 }))
      .filter((x) => x.src)
      .sort((a, b) => a.pos - b.pos);
    for (const x of imgs) if (!d.images.includes(x.src)) d.images.push(x.src);
    // Options: one with variant images becomes the variants shot, the others are specs.
    for (const n of [1, 2, 3]) {
      const label = pick(head, `option${n} name`);
      if (!label || /^title$/i.test(label)) continue;
      const values: string[] = [];
      const withImage: { image: string; name: string }[] = [];
      for (const r of g.rows) {
        const v = pick(r, `option${n} value`);
        if (!v) continue;
        if (!values.includes(v)) values.push(v);
        const img = pick(r, "variant image url", "variant image");
        if (img && !withImage.some((w) => w.name === v)) withImage.push({ image: img, name: shorten(v, LIMITS.variantName) ?? v });
      }
      if (d.variants.length === 0 && withImage.length >= 2) d.variants = withImage.slice(0, LIMITS.variants);
      else if (values.length) addSpec(d, label, values.join(" / "));
    }
    const grams = Number(pick(head, "weight value (grams)", "variant grams"));
    if (grams > 0) {
      const unit = pick(head, "weight unit for display", "variant weight unit").toLowerCase();
      const w = unit === "kg" ? `${+(grams / 1000).toFixed(2)} kg` : unit === "lb" ? `${+(grams / 453.592).toFixed(2)} lb` : unit === "oz" ? `${+(grams / 28.3495).toFixed(1)} oz` : `${grams} g`;
      addSpec(d, "Weight", w);
    }
    if (!head.title) d.notes.push("no title on the first row of this handle");
    out.push(d);
  }
  return out;
}

/** WooCommerce product CSV export (built-in exporter). Variations become the variants shot. */
function fromWoo(rows: Row[], header: string[]): Draft[] {
  const unit = (key: string) => {
    const h = header.find((x) => norm(x).startsWith(key + " ("));
    return h ? { col: norm(h), unit: /\(([^)]+)\)/.exec(h)![1]!.trim() } : undefined;
  };
  const dims = { weight: unit("weight"), length: unit("length"), width: unit("width"), height: unit("height") };
  const attrs = (r: Row) => {
    const out: { name: string; values: string }[] = [];
    for (let n = 1; n <= 20; n++) {
      const name = r[`attribute ${n} name`];
      if (name === undefined) break;
      const v = r[`attribute ${n} value(s)`] ?? "";
      if (name && v) out.push({ name, values: v });
    }
    return out;
  };
  const products: Draft[] = [];
  const byKey = new Map<string, Draft>();
  rows.forEach((r, i) => {
    const type = (r.type ?? "").toLowerCase();
    if (type.includes("variation")) return;
    if (!r.name) return;
    const d: Draft = { folder: slug(r.sku || r.name), row: i + 2, name: "", features: [], specs: [], images: [], variants: [], notes: [] };
    texts(d, r.name, r.description ?? "", htmlText(r["short description"] ?? ""));
    if (r.sku) d.sku = shorten(r.sku, LIMITS.sku);
    if (r.brands) d.brand = shorten(r.brands.split(",")[0]!, LIMITS.brandName);
    d.images = (r.images ?? "").split(/\s*,\s*(?=https?:|\/|\.)/).map((x) => x.trim()).filter(Boolean);
    for (const a of attrs(r)) if (!type.includes("variable")) addSpec(d, a.name, a.values.split(/\s*,\s*/).join(" / "));
    const val = (k: keyof typeof dims) => {
      const u = dims[k];
      const v = u ? r[u.col] : "";
      return v ? `${v} ${u!.unit}` : undefined;
    };
    const dm = { width: val("width"), height: val("height"), depth: val("length"), weight: val("weight") };
    if (dm.width || dm.height) d.dimensions = Object.fromEntries(Object.entries(dm).filter(([, v]) => v)) as Draft["dimensions"];
    else if (dm.weight) addSpec(d, "Weight", dm.weight);
    products.push(d);
    if (r.id) byKey.set(`id:${r.id}`, d);
    if (r.sku) byKey.set(r.sku, d);
    byKey.set(r.name, d);
  });
  // Variations: "Parent" is id:123, a SKU or a name.
  rows.forEach((r) => {
    if (!(r.type ?? "").toLowerCase().includes("variation")) return;
    const parent = byKey.get(r.parent ?? "");
    const img = (r.images ?? "").split(",")[0]?.trim();
    if (!parent || !img) return;
    const label = attrs(r).map((a) => a.values).join(" / ") || r.name || "";
    if (label && parent.variants.length < LIMITS.variants && !parent.variants.some((v) => v.image === img)) parent.variants.push({ image: img, name: shorten(label, LIMITS.variantName) ?? label });
  });
  for (const d of products) if (d.variants.length === 1) d.variants = [];
  return products;
}

const EXT: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg", "image/webp": ".webp", "image/svg+xml": ".svg" };

/** Download one image into `dir`; returns the file name. */
async function download(url: string, dir: string, base: string): Promise<string> {
  const existing = existsSync(dir) ? readdirSync(dir).find((f) => f.startsWith(base + ".")) : undefined;
  if (existing) return existing;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    const ext = EXT[type] ?? (/\.(png|jpe?g|webp|svg)(\?|$)/i.exec(url)?.[0]?.replace(/\?.*/, "").toLowerCase().replace(".jpeg", ".jpg"));
    if (!ext) throw new Error(`not an image (${type || "no content type"})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 25 * 1024 * 1024) throw new Error("larger than 25 MB");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, base + ext), buf);
    return base + ext;
  } finally {
    clearTimeout(timer);
  }
}


export interface WriteDraftOptions {
  brandKit?: string;
  offline?: boolean;
  /** Write here instead of product.json (sync: when product.json was edited by hand). */
  fileName?: string;
  /** Downloaded image URLs from the last run, by file base name; a changed URL is downloaded again. */
  previousImages?: Record<string, string>;
  /** Fields merged over the shop's data (a product folder's product.edits.json). */
  edits?: Record<string, unknown>;
}

/** Write one draft as a product folder: download (or link) its images, then product.json. */
export async function writeDraft(d: Draft, dir: string, baseDir: string, opts: WriteDraftOptions = {}): Promise<{ file: string; warnings: string[]; images: Record<string, string>; product: Record<string, unknown> } | { skip: string }> {
  const images: Record<string, string> = {};
  const warnings = [...d.notes];
  const local = async (src: string, base: string): Promise<string | undefined> => {
    if (!/^https?:\/\//i.test(src)) {
      const abs = path.resolve(baseDir, src);
      if (!existsSync(abs)) {
        warnings.push(`image not found: ${src}`);
        return undefined;
      }
      return path.relative(dir, abs).split(path.sep).join("/");
    }
    if (opts.offline) return undefined;
    images[base] = src;
    if (opts.previousImages?.[base] && opts.previousImages[base] !== src && existsSync(path.join(dir, "images"))) {
      for (const f of readdirSync(path.join(dir, "images"))) if (f.startsWith(base + ".")) rmSync(path.join(dir, "images", f));
    }
    try {
      return "images/" + (await download(src, path.join(dir, "images"), base));
    } catch (e) {
      warnings.push(`could not download ${src}: ${(e as Error).message}`);
      return undefined;
    }
  };
  const imgs: string[] = [];
  for (const [i, src] of d.images.slice(0, 1 + LIMITS.gallery).entries()) {
    const p = await local(src, i === 0 ? "hero" : `gallery-${i}`);
    if (p) imgs.push(p);
  }
  if (imgs.length === 0) {
    return { skip: opts.offline ? "no local product image (images are URLs; run without --offline to download them)" : `no usable product image${warnings.length ? `: ${warnings.at(-1)}` : ""}` };
  }
  const variants: { image: string; name: string }[] = [];
  for (const [i, v] of d.variants.entries()) {
    const p = await local(v.image, `variant-${i + 1}`);
    if (p) variants.push({ image: p, name: v.name });
  }
  const p: Record<string, unknown> = {};
  if (opts.brandKit) p.brandKit = path.relative(dir, path.resolve(opts.brandKit)).split(path.sep).join("/");
  p.name = d.name;
  if (d.sku) p.sku = d.sku;
  if (d.tagline) p.tagline = d.tagline;
  if (d.brand) p.brand = { name: d.brand };
  const gallery = imgs.length >= 3 ? imgs.slice(1) : [];
  p.images = gallery.length ? { hero: imgs[0], gallery: [imgs[0], ...gallery].slice(0, LIMITS.gallery) } : { hero: imgs[0] };
  if (d.features.length) p.features = d.features;
  if (d.specs.length) p.specs = d.specs;
  if (variants.length >= 2) p.variants = variants;
  if (d.dimensions) p.dimensions = d.dimensions;
  const out = opts.edits ? mergeEdits(p, opts.edits) : p;
  const file = path.join(dir, opts.fileName ?? "product.json");
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  return { file, warnings, images, product: out };
}

/** Objects merge key by key; anything else (text, lists) is replaced by the edit. */
export function mergeEdits(base: Record<string, unknown>, edits: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(edits)) {
    const b = out[k];
    out[k] = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" && !Array.isArray(b) ? mergeEdits(b as Record<string, unknown>, v as Record<string, unknown>) : v;
  }
  return out;
}

export interface ShopImportOptions {
  outDir?: string;
  brandKit?: string;
  force?: boolean;
  /** Leave image URLs alone (no network); products without a local hero are skipped. */
  offline?: boolean;
}

/**
 * Turn a Shopify or WooCommerce product export into one folder per product. Image URLs are
 * downloaded into each product's images/ folder (skipped with offline); local paths are kept.
 */
export async function importShop(tableFile: string, opts: ShopImportOptions = {}): Promise<ImportResult & { shop: ShopFormat }> {
  const table = path.resolve(tableFile);
  const baseDir = path.dirname(table);
  const rows = readTable(table);
  const shop = detectShop(rows[0] ?? []);
  if (!shop) throw new Error(`${table} is not a Shopify or WooCommerce product export`);
  const outDir = path.resolve(opts.outDir ?? path.join(baseDir, path.basename(table, path.extname(table))));
  const drafts = shop === "shopify" ? fromShopify(rowsOf(rows)) : fromWoo(rowsOf(rows), rows[0]!);
  const used = new Set<string>();
  const products: ImportedProduct[] = [];
  const skipped: ImportResult["skipped"] = [];
  for (const d of drafts) {
    let folder = d.folder;
    for (let n = 2; used.has(folder); n++) folder = `${d.folder}-${n}`;
    used.add(folder);
    const dir = path.join(outDir, folder);
    const file = path.join(dir, "product.json");
    if (existsSync(file) && !opts.force) {
      skipped.push({ row: d.row, reason: `${file} exists (pass --force to overwrite)` });
      continue;
    }
    const w = await writeDraft(d, dir, baseDir, opts);
    if ("skip" in w) {
      skipped.push({ row: d.row, reason: w.skip });
      continue;
    }
    const warnings = w.warnings;
    products.push({ row: d.row, folder, file, name: d.name, warnings });
  }
  return { outDir, products, skipped, unknownColumns: [], shop };
}
