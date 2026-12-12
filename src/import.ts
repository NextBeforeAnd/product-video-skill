import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readTable } from "./table.ts";

/** Header names accepted for each product.json field (lower case, spaces and dashes as underscores). */
const SINGLE: Record<string, string[]> = {
  folder: ["folder", "id"],
  name: ["name", "product_name", "product", "title"],
  sku: ["sku", "model", "item_no", "item_number"],
  tagline: ["tagline", "subtitle", "slogan"],
  hero: ["hero", "image", "main_image", "photo"],
  gallery: ["gallery", "gallery_images"],
  features: ["features", "selling_points"],
  cta: ["cta", "cta_headline", "call_to_action"],
  cta_detail: ["cta_detail", "contact"],
  language: ["language", "lang"],
  style: ["style"],
  duration: ["duration", "length", "seconds"],
  music: ["music"],
  brand_name: ["brand", "brand_name"],
  logo: ["logo", "brand_logo"],
  primary: ["primary", "color_primary", "primary_color"],
  accent: ["accent", "color_accent", "accent_color"],
  background: ["background", "color_background", "background_color"],
  text: ["text", "color_text", "text_color"],
};

const LIST_SEP = /\s*[|\n]\s*/;

export interface ImportedProduct {
  row: number;
  folder: string;
  file: string;
  name: string;
  warnings: string[];
}

export interface ImportResult {
  outDir: string;
  products: ImportedProduct[];
  /** Rows that could not become a product (for example without a name). */
  skipped: { row: number; reason: string }[];
  /** Columns that were not recognised. */
  unknownColumns: string[];
}

const norm = (h: string) => h.trim().toLowerCase().replace(/[\s\-]+/g, "_");

function slug(s: string): string {
  const out = s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return out || "product";
}

/**
 * Turn a product table (CSV, TSV or .xlsx; one product per row) into one folder per product with a
 * product.json. Image paths in the table are relative to the table file. Empty cells are left out.
 */
export function importTable(
  tableFile: string,
  opts: { outDir?: string; brandKit?: string; force?: boolean } = {},
): ImportResult {
  const table = path.resolve(tableFile);
  const baseDir = path.dirname(table);
  const outDir = path.resolve(opts.outDir ?? path.join(baseDir, path.basename(table, path.extname(table))));
  const rows = readTable(table);
  if (rows.length < 2) throw new Error(`${table} needs a header row and at least one product row`);
  const header = rows[0]!.map(norm);
  const raw = rows[0]!;

  const known = new Set<number>();
  const col = (field: string) => {
    const i = header.findIndex((h) => SINGLE[field]!.includes(h));
    if (i >= 0) known.add(i);
    return i;
  };
  const cols = Object.fromEntries(Object.keys(SINGLE).map((f) => [f, col(f)])) as Record<string, number>;
  const numbered = (prefix: RegExp) =>
    header
      .map((h, i) => ({ h, i, n: Number(prefix.exec(h)?.[1]) }))
      .filter((x) => Number.isFinite(x.n) && x.n > 0)
      .sort((a, b) => a.n - b.n)
      .map((x) => {
        known.add(x.i);
        return x;
      });
  const featureCols = numbered(/^(?:feature|selling_point)_?(\d+)$/);
  const galleryCols = numbered(/^gallery_?(\d+)$/);
  const detailCols = numbered(/^detail_?(\d+)$/);
  const captionCols = numbered(/^detail_?(\d+)_?caption$/);
  const specCols = header
    .map((h, i) => ({ i, label: /^spec\s*[:：]\s*(.+)$/i.exec(raw[i]!.trim())?.[1]?.trim() }))
    .filter((x): x is { i: number; label: string } => Boolean(x.label));
  specCols.forEach((s) => known.add(s.i));
  const unknownColumns = raw.filter((_, i) => !known.has(i) && raw[i]!.trim() !== "");

  if (cols.name! < 0) throw new Error(`${table}: no "name" column. Columns found: ${raw.join(", ")}`);
  const relPath = (dir: string, p: string) => {
    const abs = path.resolve(baseDir, p);
    return path.relative(dir, abs).split(path.sep).join("/");
  };

  mkdirSync(outDir, { recursive: true });
  const used = new Set<string>();
  const products: ImportedProduct[] = [];
  const skipped: ImportResult["skipped"] = [];
  rows.slice(1).forEach((cells, k) => {
    const rowNo = k + 2;
    const cell = (i: number | undefined) => (i === undefined || i < 0 ? "" : (cells[i] ?? "").trim());
    const name = cell(cols.name);
    if (!name) {
      skipped.push({ row: rowNo, reason: "no name" });
      return;
    }
    let folder = slug(cell(cols.folder) || cell(cols.sku) || name);
    for (let n = 2; used.has(folder); n++) folder = `${folder.replace(/-\d+$/, "")}-${n}`;
    used.add(folder);
    const dir = path.join(outDir, folder);
    const file = path.join(dir, "product.json");
    const warnings: string[] = [];
    if (existsSync(file) && !opts.force) {
      skipped.push({ row: rowNo, reason: `${file} exists (pass --force to overwrite)` });
      return;
    }
    const p: Record<string, unknown> = {};
    if (opts.brandKit) p.brandKit = relPath(dir, path.relative(baseDir, path.resolve(opts.brandKit)));
    p.name = name;
    const set = (key: string, v: string) => {
      if (v) p[key] = v;
    };
    set("sku", cell(cols.sku));
    set("tagline", cell(cols.tagline));
    const brand: Record<string, unknown> = {};
    if (cell(cols.brand_name)) brand.name = cell(cols.brand_name);
    if (cell(cols.logo)) brand.logo = relPath(dir, cell(cols.logo));
    const colors: Record<string, string> = {};
    for (const k2 of ["primary", "accent", "background", "text"]) if (cell(cols[k2])) colors[k2] = cell(cols[k2]);
    if (Object.keys(colors).length) brand.colors = colors;
    if (Object.keys(brand).length) p.brand = brand;

    const images: Record<string, unknown> = {};
    if (cell(cols.hero)) images.hero = relPath(dir, cell(cols.hero));
    const gallery = [...cell(cols.gallery).split(LIST_SEP), ...galleryCols.map((g) => cell(g.i))].filter(Boolean);
    if (gallery.length) images.gallery = gallery.map((g) => relPath(dir, g));
    const details = detailCols
      .map((d) => {
        const src = cell(d.i);
        const caption = cell(captionCols.find((c) => c.n === d.n)?.i);
        if (!src) {
          if (caption) warnings.push(`detail ${d.n} has a caption but no image; left out`);
          return undefined;
        }
        return caption ? { src: relPath(dir, src), caption } : { src: relPath(dir, src) };
      })
      .filter(Boolean);
    if (details.length) images.details = details;
    if (Object.keys(images).length) p.images = images;

    const features = [...cell(cols.features).split(LIST_SEP), ...featureCols.map((f) => cell(f.i))].filter(Boolean);
    if (features.length) p.features = features;
    // Empty spec cells are left out: nothing is filled in for the product.
    const specs = specCols.map((s) => ({ label: s.label, value: cell(s.i) })).filter((s) => s.value);
    if (specs.length) p.specs = specs;
    if (cell(cols.cta)) p.cta = cell(cols.cta_detail) ? { headline: cell(cols.cta), detail: cell(cols.cta_detail) } : { headline: cell(cols.cta) };
    else if (cell(cols.cta_detail)) warnings.push("cta_detail without cta; left out");
    set("language", cell(cols.language));
    set("style", cell(cols.style));
    if (cell(cols.duration)) {
      const n = Number(cell(cols.duration));
      if (Number.isFinite(n)) p.duration = n;
      else warnings.push(`duration "${cell(cols.duration)}" is not a number; left out`);
    }
    if (cell(cols.music)) p.music = relPath(dir, cell(cols.music));

    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(p, null, 2) + "\n");
    products.push({ row: rowNo, folder, file, name, warnings });
  });
  return { outDir, products, skipped, unknownColumns };
}
