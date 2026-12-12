#!/usr/bin/env node
import { parseArgs } from "node:util";
import { writeFileSync, existsSync, readFileSync, readdirSync, mkdirSync, statSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct, formatIssues, LANGUAGES, MIN_DURATION, MAX_DURATION, type Product } from "./schema.ts";
import { STYLES, STYLE_IDS } from "./styles.ts";
import { SHOTS, SHOT_IDS, shotAvailability, type ShotId } from "./shots.ts";
import { generateProject, OpmError, HYPERFRAMES_VERSION, type GeneratedProject } from "./project.ts";
import { renderProject, probeVideo, runHyperframes, checkProject, type Quality, type CheckReport } from "./render.ts";
import { FORMATS, type Format } from "./template.ts";
import { availableParallelism } from "node:os";
import { exportVideo, EXPORT_FORMATS, type ExportFormat } from "./export.ts";
import { measureFit } from "./fit.ts";
import { PRESETS } from "./presets.ts";
import { importTable } from "./import.ts";
import { detectShop, importShop } from "./shop.ts";
import { readTable } from "./table.ts";
import { serveView, writeView } from "./view.ts";
import { qcLines, qcVideo, type QcResult } from "./quality.ts";
import { fingerprint, readState, writeState } from "./state.ts";
import { coverFromProject, coverFromVideo, previewProject, readMeta } from "./preview.ts";

const VERSION: string = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
).version;

const HELP = `Open Product Motion ${VERSION}: product data in, editable video project and MP4 out.

Usage:
  opm validate <product.json>
  opm generate <product.json> [--out DIR] [--format landscape|portrait|square|feed|both|all] [--preset NAME] [--shots a,b,c]
               [--duration 15|30|60] [--style classic|minimal|industrial|premium] [--force]
               [--lang en,zh-CN|all] [--versions all|main|NAME,NAME] [--fps 30|60]
  opm render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
               [--fps 30|60] [--resolution 1080p|1440p|4k] [--export gif,webm] [--skip-qc]
  opm make <product.json> [generate options] [render options] [--only cover|preview] [--skip-check]
  opm import <products.csv|.xlsx|Shopify or WooCommerce export> [--out DIR] [--brand brand.json] [--offline] [--force]
  opm batch <folder> [--out DIR] [generate and render options] [--jobs N] [--retry-failed] [--changed-only] [--skip-check] [--generate-only]
  opm check <project-dir> [--json]
  opm preview <project-dir> [--out DIR]
  opm cover <project-dir> [-o FILE.png] [--at SECONDS]
  opm doctor
  opm shots [product.json]
  opm init [product.json]
  opm qc <video.mp4>... [--preset NAME] [--json]
  opm view [folder] [--port 4173] [--no-serve]
  opm mcp

Commands:
  validate   Check product.json and every image path. Exit code 1 on errors.
  generate   Write editable HyperFrames project folder(s). Several formats write DIR/<format> each.
  render     Render a generated project folder to MP4 (default: <project-dir>.mp4), with a cover,
             subtitles (.srt, .vtt), post text (-post.txt) and the quality check.
  make       validate + generate + check + render in one step.
  import     Turn a product table (one product per row), or a Shopify or WooCommerce product export,
             into a folder per product with a product.json. Shop photos are downloaded (--offline: not).
  batch      Run make for every <folder>/*/product.json. Keeps going after a failure and writes
             batch-report.json and batch-report.md to the output folder.
  check      Layout, text overflow, safe-area and contrast check of a generated project. Exit code 1 on errors.
  preview    Still frame of every scene plus a contact sheet, in seconds, without rendering.
  cover      Cover image (PNG) from a project without rendering. make and render also write one.
  doctor     Check that Node.js, FFmpeg and Chrome are ready for rendering.
  shots      List the shots, and which ones a product.json can fill.
  init       Write a starter product.json to fill in (default ./product.json).
  qc         Check rendered videos: black or frozen picture, a flat first frame, loudness and peaks,
             and platform length and size limits (--preset). make, render and batch run it after each render.
  view       Read-only page of the videos, covers, scene timelines, preview frames and batch report in a
             folder (default opm-out), with 2-4 videos side by side to compare versions:
             writes opm-view.html there and serves it on 127.0.0.1.
  mcp        Run as an MCP server over stdio, so AI tools can make videos on this machine.

Shots: ${SHOT_IDS.join(", ")}
       (clips: one scene per video clip; longer --duration adds one spotlight scene per feature)
Styles: ${STYLE_IDS.map((id) => `${id} (${STYLES[id].description})`).join("\n        ")}
Languages: ${LANGUAGES.join(", ")}
Formats: landscape (16:9), portrait (9:16), square (1:1), feed (4:5)
Presets: ${Object.entries(PRESETS).map(([k, p]) => `${k} (${p.note})`).join("\n         ")}
--duration: ${MIN_DURATION}-${MAX_DURATION} seconds; shots are dropped or added and stretched to fit.
Render options: --quality draft|standard|high, --resolution 1080p|1440p|4k (4:5: 1440x1800 or 2160x2700), --export gif,webm
--lang: languages from product.json "translations" (all = every one); one project per language.
--versions: versions from product.json "versions" (default all: the product as written, "main", plus each).
batch --changed-only: skip products whose product.json, files and options did not change since the last run.
Renders with hyperframes@${HYPERFRAMES_VERSION} on this machine. No account or API key needed.`;

const STARTER = {
  name: "Product name",
  sku: "SKU-001",
  tagline: "One short line about what the product is for",
  brand: {
    name: "Brand name",
    logo: "assets/logo.png",
    colors: { primary: "#1F3A5F", accent: "#E07A2E", background: "#F5F3EE", text: "#16181D" },
  },
  images: {
    hero: "assets/hero.png",
    details: [{ src: "assets/detail-1.png", caption: "What this close-up shows" }],
  },
  features: ["First selling point", "Second selling point", "Third selling point"],
  specs: [
    { label: "Material", value: "" },
    { label: "Size", value: "" },
  ],
  cta: { headline: "Request a quote", detail: "" },
};

function fail(msg: string): never {
  process.stderr.write(`opm: ${msg}\n`);
  process.exit(1);
}

/** product.json fields that command-line flags override. */
function overrides(values: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  if (values.style !== undefined) o.style = values.style;
  if (values.duration !== undefined) {
    const n = Number(values.duration);
    if (!Number.isFinite(n)) fail(`--duration must be a number of seconds, got "${values.duration}"`);
    o.duration = n;
  }
  return o;
}

interface Loaded {
  lang: string;
  /** Version name from product.json "versions" ("main" is the product as written). */
  version: string;
  product: Product;
}

/**
 * Load a product once per language asked for with --lang ("all": its own language and every
 * translation). Throws with every validation error, so batch can report it and go on.
 */
function loadLangs(file: string, values: Record<string, unknown>, kit?: string): { items: Loaded[]; warnings: string[] } {
  const first = loadProduct(file, overrides(values), { defaultKit: kit });
  const warnings = first.warnings.map((w) => `${w.path}: ${w.message}`);
  if (!first.ok || !first.product) throw new ValidationFailed(first);
  const base = first.product;
  const want = values.lang as string | undefined;
  const langs: string[] = [];
  for (const l of (want ?? base.language).split(",").map((x) => x.trim()).filter(Boolean)) {
    const add = l === "all" ? [base.language, ...(base.translations ?? [])] : [l];
    for (const a of add) if (!langs.includes(a)) langs.push(a);
  }
  for (const l of langs) if (!(LANGUAGES as readonly string[]).includes(l)) fail(`--lang: unknown language "${l}". Use ${LANGUAGES.join(", ")} or all`);
  const versions = pickVersions(values.versions as string | undefined, base.versions ?? []);
  const items: Loaded[] = [];
  for (const version of versions) {
    for (const lang of langs) {
      if (lang === base.language && version === "main") {
        items.push({ lang, version, product: base });
        continue;
      }
      // Overrides from the command line still win over a version's own settings.
      const r = loadProduct(file, overrides(values), { defaultKit: kit, lang: lang === base.language ? undefined : lang, version: version === "main" ? undefined : version });
      if (!r.ok || !r.product) throw new ValidationFailed(r, version === "main" ? lang : `${version} ${lang}`);
      items.push({ lang, version, product: r.product });
    }
  }
  return { items, warnings };
}

/** --versions: "all" (default: the product as written plus every version), "main", or a comma list. */
function pickVersions(v: string | undefined, defined: string[]): string[] {
  if (v === undefined || v === "all") return ["main", ...defined];
  const out: string[] = [];
  for (const x of v.split(",").map((y) => y.trim()).filter(Boolean)) {
    if (x === "all") {
      for (const d of ["main", ...defined]) if (!out.includes(d)) out.push(d);
    } else if (x !== "main" && !defined.includes(x)) {
      fail(`--versions: no version "${x}" in this product (has: main${defined.length ? ", " + defined.join(", ") : ""})`);
    } else if (!out.includes(x)) out.push(x);
  }
  return out.length ? out : ["main"];
}

class ValidationFailed extends Error {
  result: ReturnType<typeof loadProduct>;
  constructor(r: ReturnType<typeof loadProduct>, lang?: string) {
    super(`${lang ? `[${lang}] ` : ""}${r.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
    this.result = r;
  }
}

function loadLangsOrExit(file: string | undefined, values: Record<string, unknown>): Loaded[] {
  if (!file) fail("missing <product.json> argument");
  try {
    const r = loadLangs(file, values);
    if (r.warnings.length) process.stderr.write(`${r.warnings.map((w) => `  warning ${w}`).join("\n")}\n`);
    return r.items;
  } catch (e) {
    if (e instanceof ValidationFailed) {
      process.stderr.write(`✗ ${path.resolve(file)} has ${e.result.errors.length} error(s):\n${formatIssues(e.result)}\n`);
      process.exit(1);
    }
    throw e;
  }
}

function loadOrExit(file: string | undefined, values: Record<string, unknown> = {}): Product {
  if (!file) fail("missing <product.json> argument");
  const r = loadProduct(file, overrides(values));
  if (!r.ok || !r.product) {
    process.stderr.write(`✗ ${path.resolve(file)} has ${r.errors.length} error(s):\n${formatIssues(r)}\n`);
    process.exit(1);
  }
  if (r.warnings.length) process.stderr.write(`${formatIssues(r)}\n`);
  return r.product;
}

function parseFormats(v: string | undefined, preset?: string): Format[] {
  if (preset !== undefined) {
    const names = preset.split(",").map((x) => x.trim()).filter(Boolean);
    const out: Format[] = [];
    for (const name of names) {
      const p = PRESETS[name];
      if (!p) fail(`unknown --preset "${name}". Available: ${Object.keys(PRESETS).join(", ")}`);
      for (const f of p.formats) if (!out.includes(f)) out.push(f);
    }
    if (v) for (const f of parseFormats(v)) if (!out.includes(f)) out.push(f);
    return out;
  }
  const alias: Record<string, Format[]> = {
    both: ["landscape", "portrait"],
    all: ["landscape", "portrait", "square", "feed"],
    landscape: ["landscape"],
    "16:9": ["landscape"],
    portrait: ["portrait"],
    "9:16": ["portrait"],
    square: ["square"],
    "1:1": ["square"],
    feed: ["feed"],
    "4:5": ["feed"],
  };
  const out: Format[] = [];
  for (const part of (v ?? "both").split(",").map((x) => x.trim()).filter(Boolean)) {
    const fs = alias[part];
    if (!fs) fail(`--format must be landscape, portrait, square, feed, both, all, a --preset name or a comma list (got "${part}")`);
    for (const f of fs) if (!out.includes(f)) out.push(f);
  }
  return out;
}

function parseShots(v: string | undefined): ShotId[] | undefined {
  if (!v) return undefined;
  const ids = v.split(",").map((s) => s.trim()).filter(Boolean);
  for (const id of ids) if (!(SHOT_IDS as readonly string[]).includes(id)) fail(`unknown shot "${id}". Available: ${SHOT_IDS.join(", ")}`);
  return ids as ShotId[];
}

function parseQuality(v: string | undefined): Quality {
  const q = v ?? "standard";
  if (q !== "draft" && q !== "standard" && q !== "high") fail(`--quality must be draft, standard or high`);
  return q;
}

function defaultOut(productFile: string): string {
  const dir = path.basename(path.dirname(path.resolve(productFile)));
  return path.join("opm-out", dir);
}

const FPS = [24, 25, 30, 50, 60];

function parseFps(v: unknown): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!FPS.includes(n)) fail(`--fps must be one of ${FPS.join(", ")}`);
  return n;
}

/** --resolution: 1080p (default), 1440p or 4k, as a HyperFrames preset for each format. */
function resolutionFor(v: unknown, f: Format): string | undefined {
  if (v === undefined || v === "1080p") return undefined;
  const scale = v === "4k" ? 2 : v === "1440p" ? 4 / 3 : undefined;
  if (!scale) fail(`--resolution must be 1080p, 1440p or 4k`);
  // HyperFrames has no 4:5 preset above 1080p; render.ts scales the page itself.
  return `${f}-${v}`;
}

function parseExports(v: unknown): ExportFormat[] {
  if (v === undefined) return [];
  const out: ExportFormat[] = [];
  for (const x of String(v).split(",").map((y) => y.trim().toLowerCase()).filter(Boolean)) {
    if (x === "mp4") continue;
    if (!(EXPORT_FORMATS as readonly string[]).includes(x)) fail(`--export must be a comma list of mp4, ${EXPORT_FORMATS.join(", ")}`);
    if (!out.includes(x as ExportFormat)) out.push(x as ExportFormat);
  }
  return out;
}

function parseOnly(v: unknown): "cover" | "preview" | undefined {
  if (v === undefined) return undefined;
  if (v !== "cover" && v !== "preview") fail(`--only must be cover or preview`);
  return v;
}

/** Check every option before any work starts, so a typo does not fail after minutes of rendering. */
function checkOptions(values: Record<string, unknown>) {
  parseFormats(values.format as string | undefined, values.preset as string | undefined);
  parseShots(values.shots as string | undefined);
  parseQuality(values.quality as string | undefined);
  parseFps(values.fps);
  for (const f of parseFormats(values.format as string | undefined, values.preset as string | undefined)) {
    try {
      resolutionFor(values.resolution, f);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  parseExports(values.export);
  parseOnly(values.only);
}

/** Next to a rendered MP4: subtitles and post text from the project, then the check after render. */
function afterRender(projectDir: string, file: string, values: Record<string, unknown>, log: (s: string) => void = console.log): { files: string[]; qc?: QcResult } {
  const files: string[] = [];
  const base = file.replace(/\.mp4$/i, "");
  for (const [from, to] of [["captions.srt", `${base}.srt`], ["captions.vtt", `${base}.vtt`], ["post.txt", `${base}-post.txt`]] as const) {
    if (existsSync(path.join(projectDir, from))) {
      copyFileSync(path.join(projectDir, from), to);
      files.push(to);
    }
  }
  if (files.length) log(`✓ ${base}.srt, .vtt and -post.txt (subtitles and post text)`);
  if (values["skip-qc"]) return { files };
  const platforms = String(values.preset ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const qc = qcVideo(file, platforms);
  for (const l of qcLines(qc)) log(`  ${l}`);
  return { files, qc };
}

function generateAll(items: Loaded[], productFile: string, values: Record<string, unknown>, outDir?: string, log: (s: string) => void = console.log): GeneratedProject[] {
  const formats = parseFormats(values.format as string | undefined, values.preset as string | undefined);
  const out = outDir ?? (values.out as string | undefined) ?? defaultOut(productFile);
  const shots = parseShots(values.shots as string | undefined);
  const fps = parseFps(values.fps);
  const projects: GeneratedProject[] = [];
  const manyVersions = new Set(items.map((x) => x.version)).size > 1;
  const manyLangs = new Set(items.map((x) => x.lang)).size > 1;
  for (const { lang, version, product } of items) {
    let base = manyVersions ? path.join(out, version) : out;
    if (manyLangs) base = path.join(base, lang);
    const tag = [manyVersions ? version : "", manyLangs ? lang : ""].filter(Boolean).join(" ");
    formats.forEach((format, i) => {
      const dir = formats.length > 1 ? path.join(base, format) : base;
      const g = generateProject(product, { outDir: dir, format, shots, fps, force: Boolean(values.force) });
      log(`✓ ${format}${tag ? ` ${tag}` : ""} project: ${g.dir}  (${g.width}x${g.height}, ${g.duration}s, ${product.theme?.name ? `theme ${product.theme.name}` : product.style}, scenes: ${g.scenes.join(", ")})`);
      if (i === 0) for (const n of g.notes) log(`  note: ${n}`);
      projects.push(g);
    });
  }
  return projects;
}

interface MakeOptions {
  outDir?: string;
  kit?: string;
  /** Render without HyperFrames' progress output and with this many workers (batch --jobs). */
  quiet?: boolean;
  workers?: number;
  log?: (s: string) => void;
}

/** validate + generate + check + render (or cover/preview) for one product. Throws so batch can go on. */
async function makeOne(productFile: string, values: Record<string, unknown>, o: MakeOptions = {}): Promise<{ projects: GeneratedProject[]; files: string[]; warnings: string[]; name: string; qc: QcResult[] }> {
  const log = o.log ?? console.log;
  const { items, warnings } = loadLangs(productFile, values, o.kit);
  const projects = generateAll(items, productFile, values, o.outDir, log);
  if (!values["skip-check"]) {
    for (const g of projects) {
      if (!(await fullCheck(g.dir, false, o.quiet))) throw new OpmError(`layout check failed for ${g.dir}; fix the text or pass --skip-check to render anyway`);
    }
  }
  const files: string[] = [];
  const qc: QcResult[] = [];
  const name = items[0]!.product.name;
  if (values["generate-only"]) return { projects, files, warnings, name, qc };
  const only = parseOnly(values.only);
  for (const g of projects) {
    if (only === "cover") {
      const cover = await coverFromProject(g.dir, `${g.dir}-cover.png`);
      log(`✓ ${cover}  (cover, no render)`);
      files.push(cover);
      continue;
    }
    if (only === "preview") {
      const r = await previewProject(g.dir);
      for (const sh of r.sheets) log(`✓ ${sh}  (preview, no render)`);
      files.push(...r.sheets);
      continue;
    }
    const file = await renderProject(g.dir, {
      output: `${g.dir}.mp4`,
      quality: parseQuality(values.quality as string | undefined),
      fps: parseFps(values.fps),
      resolution: resolutionFor(values.resolution, g.format),
      quiet: o.quiet,
      workers: o.workers,
    });
    report(file, log);
    files.push(file);
    files.push(writeCover(g.dir, file, log));
    const after = afterRender(g.dir, file, values, log);
    files.push(...after.files);
    if (after.qc) qc.push(after.qc);
    for (const x of parseExports(values.export)) {
      const e = exportVideo(file, x);
      log(`✓ ${e}`);
      files.push(e);
    }
  }
  return { projects, files, warnings, name, qc };
}

interface BatchRow {
  folder: string;
  name?: string;
  ok: boolean;
  /** Versions made (product.json "versions"), each with its length. */
  versions?: { name: string; duration: number }[];
  /** Quality findings after the render (warnings and errors). */
  quality?: string[];
  /** Skipped because nothing changed since the last run. */
  unchanged?: boolean;
  duration?: number;
  formats: string[];
  files: string[];
  warnings: string[];
  error?: string;
}

async function batch(folder: string, values: Record<string, unknown>): Promise<boolean> {
  const root = path.resolve(folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) fail(`${root} is not a folder`);
  checkOptions(values);
  let items = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(root, d.name, "product.json")))
    .map((d) => d.name)
    .sort();
  if (items.length === 0) fail(`no product folders found: expected ${path.join(root, "<name>", "product.json")}`);
  const out = path.resolve((values.out as string | undefined) ?? path.join("opm-out", path.basename(root)));
  mkdirSync(out, { recursive: true });
  const reportFile = path.join(out, "batch-report.json");
  let previous: BatchRow[] = [];
  if (values["retry-failed"]) {
    if (!existsSync(reportFile)) fail(`--retry-failed: no earlier report at ${reportFile}`);
    previous = (JSON.parse(readFileSync(reportFile, "utf8")) as { products: BatchRow[] }).products;
    const done = new Set(previous.filter((r) => r.ok).map((r) => r.folder));
    items = items.filter((n) => !done.has(n));
    console.log(`batch --retry-failed: ${done.size} product(s) already done, ${items.length} to run`);
    if (items.length === 0) {
      console.log("✓ nothing to retry");
      return previous.every((r) => r.ok);
    }
  }
  const jobs = values.jobs === undefined ? 1 : Number(values.jobs);
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 16) fail("--jobs must be a whole number from 1 to 16");
  const parallel = jobs > 1 && !values["generate-only"];
  // HyperFrames runs one render at a time per user unless told otherwise; split the CPU instead.
  if (parallel) process.env.HYPERFRAMES_RENDER_LOCK = "off";
  const workers = parallel ? Math.max(1, Math.floor(availableParallelism() / jobs)) : undefined;
  const kitFile = path.join(root, "brand.json");
  const kit = existsSync(kitFile) ? kitFile : undefined;
  console.log(`batch: ${items.length} product(s) in ${root} → ${out}${parallel ? ` (${jobs} at a time, ${workers} render worker(s) each)` : ""}`);
  const rows: BatchRow[] = [];
  let finished = 0;
  const started = Date.now();
  const runOne = async (name: string) => {
    const file = path.join(root, name, "product.json");
    const row: BatchRow = { folder: name, ok: false, formats: [], files: [], warnings: [] };
    rows.push(row);
    const lines: string[] = [];
    const log = parallel ? (l: string) => lines.push(l) : console.log;
    if (!parallel) console.log(`\n[${rows.length}/${items.length}] ${name}`);
    try {
      const dest = path.join(out, name);
      let fp: string | undefined;
      if (values["changed-only"]) {
        const { items: loaded } = loadLangs(file, values, kit);
        const opts = Object.fromEntries(Object.entries(values).filter(([k]) => !["jobs", "retry-failed", "changed-only", "out", "force"].includes(k)));
        fp = fingerprint(loaded.map((x) => x.product), opts, VERSION, kit ? [kit, file] : [file]);
        const saved = readState<BatchRow>(dest);
        if (saved?.fingerprint === fp && saved.row.ok && saved.row.files.every((f) => existsSync(path.join(out, f)))) {
          Object.assign(row, saved.row, { unchanged: true });
          log(`= ${name}: unchanged since the last run, skipped`);
          finished++;
          if (parallel) console.log(`[${finished}/${items.length} done] = ${name} (unchanged)`);
          return;
        }
      }
      const r = await makeOne(file, fp ? { ...values, force: true } : values, { outDir: dest, kit, quiet: parallel, workers, log });
      row.ok = true;
      row.name = r.name;
      row.warnings = r.warnings;
      row.duration = r.projects[0]?.duration;
      row.formats = [...new Set(r.projects.map((g) => g.format))];
      row.files = r.files.map((f) => path.relative(out, f));
      row.warnings.push(...(r.projects[0]?.notes ?? []));
      const vs = [...new Map(r.projects.map((g) => [g.version, g.duration])).entries()];
      if (vs.length > 1) row.versions = vs.map(([name, duration]) => ({ name, duration }));
      if (r.qc.length) row.quality = r.qc.flatMap((q) => q.findings.filter((f) => f.level !== "info").map((f) => `${path.relative(out, q.file)}: ${f.message}`));
      if (fp) writeState(dest, { fingerprint: fp, row: { ...row, unchanged: undefined } });
    } catch (e) {
      if (e instanceof ValidationFailed) {
        row.warnings = e.result.warnings.map((w) => `${w.path}: ${w.message}`);
        row.error = e.message;
        process.stderr.write(`✗ ${name}: ${e.result.errors.length} error(s)\n${formatIssues(e.result)}\n`);
      } else {
        row.error = (e as Error).message.split("\n")[0];
        process.stderr.write(`✗ ${name}: ${(e as Error).message}\n`);
      }
    }
    finished++;
    if (parallel) {
      const failedSoFar = rows.filter((r) => !r.ok && r.error).length;
      const secs = Math.round((Date.now() - started) / 1000);
      console.log(`[${finished}/${items.length} done${failedSoFar ? `, ${failedSoFar} failed` : ""}, ${secs}s] ${row.ok ? "✓" : "✗"} ${name}`);
    }
  };
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(parallel ? jobs : 1, queue.length) }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) await runOne(next);
  }));
  // Keep earlier successes when retrying, in folder order.
  const byFolder = new Map(previous.map((r) => [r.folder, r]));
  for (const r of rows) byFolder.set(r.folder, r);
  const all = [...byFolder.values()].sort((a, b) => a.folder.localeCompare(b.folder));
  const failed = all.filter((r) => !r.ok);
  writeFileSync(reportFile, JSON.stringify({ folder: root, ok: failed.length === 0, products: all }, null, 2) + "\n");
  const md = [
    `# Batch report`,
    ``,
    `${all.length - failed.length} of ${all.length} product(s) done. Source: \`${root}\``,
    ``,
    `| Folder | Product | Result | Length | Quality | Files |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...all.map((r) => `| ${r.folder} | ${(r.name ?? "").replace(/\|/g, "\\|")} | ${r.ok ? (r.unchanged ? "ok (unchanged, skipped)" : "ok") : `failed: ${(r.error ?? "").replace(/\|/g, "\\|")}`} | ${r.versions ? r.versions.map((v) => `${v.name} ${v.duration}s`).join("<br>") : r.duration ? `${r.duration}s` : ""} | ${r.quality === undefined ? "" : r.quality.length ? `${r.quality.length} finding(s)` : "ok"} | ${r.files.join("<br>")} |`),
    ``,
    ...(failed.length ? [`Run again for the failed ones only: \`opm batch ${path.relative(process.cwd(), root) || "."} --out ${path.relative(process.cwd(), out) || "."} --retry-failed\` (with the same options).`, ``] : []),
    ...all.filter((r) => r.quality?.length).flatMap((r) => [`## ${r.folder}: quality`, ``, ...r.quality!.map((w) => `- ${w}`), ``]),
    ...all.filter((r) => r.warnings.length).flatMap((r) => [`## ${r.folder}: notes`, ``, ...r.warnings.map((w) => `- ${w}`), ``]),
  ].join("\n");
  writeFileSync(path.join(out, "batch-report.md"), md);
  console.log(`\n${failed.length ? "✗" : "✓"} batch: ${all.length - failed.length}/${all.length} done. Report: ${path.join(out, "batch-report.md")}`);
  if (failed.length) console.log(`  retry the failed ones: opm batch ${folder} --out ${path.relative(process.cwd(), out) || "."} --retry-failed`);
  return failed.length === 0;
}

async function main(argv: string[]) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      output: { type: "string", short: "o" },
      format: { type: "string", short: "f" },
      shots: { type: "string" },
      duration: { type: "string", short: "d" },
      style: { type: "string" },
      "generate-only": { type: "boolean" },
      at: { type: "string" },
      preset: { type: "string", short: "p" },
      brand: { type: "string" },
      lang: { type: "string", short: "l" },
      versions: { type: "string" },
      fps: { type: "string" },
      resolution: { type: "string" },
      export: { type: "string", short: "e" },
      only: { type: "string" },
      jobs: { type: "string", short: "j" },
      "retry-failed": { type: "boolean" },
      "changed-only": { type: "boolean" },
      offline: { type: "boolean" },
      port: { type: "string" },
      "no-serve": { type: "boolean" },
      quality: { type: "string", short: "q" },
      force: { type: "boolean" },
      json: { type: "boolean" },
      "skip-check": { type: "boolean" },
      "skip-qc": { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  const [cmd, arg] = positionals;
  if (values.version) return console.log(VERSION);
  if (!cmd || values.help || cmd === "help") return console.log(HELP);

  switch (cmd) {
    case "validate": {
      const p = loadOrExit(arg, values);
      const avail = shotAvailability(p);
      console.log(`✓ ${path.resolve(arg!)} is valid: "${p.name}"`);
      console.log(`  shots with data: ${avail.filter((a) => a.available).map((a) => a.id).join(", ")}`);
      const skipped = avail.filter((a) => !a.available);
      if (skipped.length) console.log(`  skipped: ${skipped.map((a) => `${a.id} (${a.reason})`).join(", ")}`);
      return;
    }
    case "generate": {
      checkOptions(values);
      generateAll(loadLangsOrExit(arg, values), arg!, values);
      return;
    }
    case "render": {
      if (!arg) fail("missing <project-dir> argument");
      checkOptions(values);
      const out = values.output ?? `${path.resolve(arg).replace(/[\\/]+$/, "")}.mp4`;
      let format: Format = "landscape";
      try {
        format = readMeta(arg).format as Format;
      } catch {
        // older project: no meta.json; --resolution then assumes 16:9
      }
      const file = await renderProject(arg, { output: out, quality: parseQuality(values.quality), fps: parseFps(values.fps), resolution: resolutionFor(values.resolution, format) });
      report(file);
      writeCover(arg, file);
      afterRender(arg, file, values);
      for (const x of parseExports(values.export)) console.log(`✓ ${exportVideo(file, x)}`);
      return;
    }
    case "make": {
      checkOptions(values);
      loadLangsOrExit(arg, values);
      try {
        await makeOne(arg!, values);
      } catch (e) {
        if (e instanceof ValidationFailed) fail(e.message);
        throw e;
      }
      return;
    }
    case "import": {
      if (!arg) fail("missing <table> argument (.csv, .tsv or .xlsx)");
      const shop = detectShop(readTable(path.resolve(arg))[0] ?? []);
      if (shop) console.log(`${shop === "shopify" ? "Shopify" : "WooCommerce"} product export${values.offline ? "" : "; downloading product images"}`);
      const io = { outDir: values.out as string | undefined, brandKit: values.brand as string | undefined, force: Boolean(values.force) };
      const r = shop ? await importShop(arg, { ...io, offline: Boolean(values.offline) }) : importTable(arg, io);
      for (const p of r.products) {
        console.log(`✓ row ${p.row}: ${path.relative(process.cwd(), p.file)}  "${p.name}"`);
        for (const w of p.warnings) console.log(`  note: ${w}`);
      }
      for (const s2 of r.skipped) console.log(`– row ${s2.row} skipped: ${s2.reason}`);
      if (r.unknownColumns.length) console.log(`! columns not used: ${r.unknownColumns.join(", ")}`);
      let bad = 0;
      for (const p of r.products) {
        const v = loadProduct(p.file);
        if (!v.ok) {
          bad++;
          process.stderr.write(`✗ ${path.relative(process.cwd(), p.file)}:\n${formatIssues(v)}\n`);
        }
      }
      console.log(`${bad ? "✗" : "✓"} ${r.products.length - bad}/${r.products.length} product(s) valid in ${r.outDir}`);
      console.log(`  next: opm batch ${path.relative(process.cwd(), r.outDir) || "."}`);
      if (bad || r.products.length === 0) process.exit(1);
      return;
    }
    case "batch": {
      if (!arg) fail("missing <folder> argument");
      if (!(await batch(arg, values))) process.exit(1);
      return;
    }
    case "check": {
      if (!arg) fail("missing <project-dir> argument");
      const ok = await fullCheck(path.resolve(arg), Boolean(values.json));
      if (!ok) process.exit(1);
      return;
    }
    case "preview": {
      if (!arg) fail("missing <project-dir> argument");
      const r = await previewProject(arg, values.out as string | undefined);
      console.log(`✓ ${r.frames.length} frame(s) in ${r.dir}`);
      for (const sh of r.sheets) console.log(`  contact sheet: ${sh}`);
      return;
    }
    case "cover": {
      if (!arg) fail("missing <project-dir> argument");
      const out = values.output ?? `${path.resolve(arg).replace(/[\\/]+$/, "")}-cover.png`;
      const at = values.at === undefined ? undefined : Number(values.at);
      if (at !== undefined && !Number.isFinite(at)) fail(`--at must be a number of seconds`);
      console.log(`✓ ${await coverFromProject(arg, out, at)}`);
      return;
    }
    case "doctor": {
      await runHyperframes(["doctor"], { cwd: process.cwd() });
      return;
    }
    case "shots": {
      const avail = arg ? shotAvailability(loadOrExit(arg, values)) : undefined;
      for (const id of SHOT_IDS) {
        const s = SHOTS[id];
        const a = avail?.find((x) => x.id === id);
        const mark = a ? (a.available ? "✓" : "–") : " ";
        console.log(`${mark} ${id.padEnd(9)} ${String(s.duration).padStart(4)}s  ${s.title.padEnd(20)} needs: ${s.needs}${a && !a.available ? `  (${a.reason})` : ""}`);
      }
      return;
    }
    case "qc": {
      if (!arg) fail("missing <video.mp4> argument");
      const files = positionals.slice(1);
      const platforms = String(values.preset ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      let bad = 0;
      for (const f of files) {
        if (!existsSync(f)) fail(`${f} not found`);
        const r = qcVideo(path.resolve(f), platforms);
        if (values.json) console.log(JSON.stringify(r, null, 2));
        else {
          console.log(path.resolve(f));
          for (const l of qcLines(r)) console.log(`  ${l}`);
        }
        if (!r.ok) bad++;
      }
      if (bad) process.exit(1);
      return;
    }
    case "view": {
      const folder = arg ?? values.out ?? "opm-out";
      const { file, data } = writeView(folder);
      console.log(`✓ ${file}  (${data.items.filter((i) => i.video).length} video(s), ${data.items.filter((i) => i.project).length} project(s))`);
      if (values["no-serve"]) return;
      const want = values.port === undefined ? 4173 : Number(values.port);
      if (!Number.isInteger(want) || want < 0 || want > 65535) fail(`--port must be a port number, got "${values.port}"`);
      let s;
      try {
        s = await serveView(folder, want);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE" || values.port !== undefined) throw e;
        s = await serveView(folder, 0);
      }
      console.log(`  open ${s.url} (read-only, this computer only). Ctrl+C to stop.`);
      await new Promise<void>((resolve) => process.once("SIGINT", () => { s.server.close(); resolve(); }));
      return;
    }
    case "mcp": {
      const { startServer } = await import("./mcp.ts");
      await startServer();
      return;
    }
    case "init": {
      const file = path.resolve(arg ?? "product.json");
      if (existsSync(file) && !values.force) fail(`${file} exists. Pass --force to overwrite.`);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(STARTER, null, 2) + "\n");
      console.log(`✓ wrote ${file}. Fill it in, put images next to it, then run: opm validate ${path.relative(process.cwd(), file)}`);
      return;
    }
    default:
      fail(`unknown command "${cmd}". Run "opm --help".`);
  }
}

const GATED = ["lint", "runtime", "layout", "contrast"] as const;

/** Print a short summary of a HyperFrames check. Errors in lint/runtime/layout/contrast fail it. */
function printCheck(dir: string, r: CheckReport, quiet = false): boolean {
  let ok = true;
  const lines: string[] = [];
  for (const name of [...GATED, "craft"] as const) {
    const s = r[name];
    if (!s) continue;
    const gated = (GATED as readonly string[]).includes(name);
    if (gated && s.errorCount > 0) ok = false;
    lines.push(`  ${s.errorCount > 0 && gated ? "✗" : s.warningCount > 0 ? "!" : "✓"} ${name.padEnd(9)} ${s.errorCount} error(s), ${s.warningCount} warning(s)`);
    for (const f of s.findings.filter((x) => x.severity === "error" || (gated && x.severity === "warning")).slice(0, 5)) {
      const where = [f.selector, f.text ? `"${String(f.text).slice(0, 60)}"` : ""].filter(Boolean).join(" ");
      lines.push(`      ${f.severity} ${f.code ?? ""}: ${f.message ?? ""}${where ? ` (${where})` : ""}`);
    }
  }
  if (!quiet) process.stderr.write(`check ${dir}\n${lines.join("\n")}\n`);
  return ok;
}

/** HyperFrames' check plus a text-fit measurement in Chrome. */
async function fullCheck(dir: string, json = false, quiet = false): Promise<boolean> {
  const report = await checkProject(dir);
  let fit: Awaited<ReturnType<typeof measureFit>> = [];
  let fitError: string | undefined;
  try {
    fit = await measureFit(dir);
  } catch (e) {
    fitError = (e as Error).message;
  }
  const bad = fit.filter((f) => !f.ok);
  if (json) console.log(JSON.stringify({ ...report, textFit: { ok: bad.length === 0 && !fitError, overflow: bad, error: fitError } }, null, 2));
  let ok = printCheck(dir, report, json || quiet);
  if (bad.length) ok = false;
  if (quiet) {
    if (!ok) process.stderr.write(`✗ check failed: ${dir} (run opm check ${dir} for details)\n`);
    return ok;
  }
  if (!json) {
    if (fitError) process.stderr.write(`  ! text fit  not measured: ${fitError}\n`);
    else process.stderr.write(`  ${bad.length ? "✗" : "✓"} text fit  ${fit.length - bad.length}/${fit.length} text boxes fit\n`);
    for (const b of bad) process.stderr.write(`      ${b.scene}: "${b.text.slice(0, 70)}" does not fit even at ${b.size}px; shorten it\n`);
  }
  if (bad.length) ok = false;
  if (!json) process.stderr.write(ok ? "✓ check passed\n" : "✗ check failed\n");
  return ok;
}

/** Cover PNG next to the MP4, taken from the rendered video at the project's cover moment. */
function writeCover(projectDir: string, video: string, log: (s: string) => void = console.log): string {
  let at = 2.5;
  try {
    at = readMeta(projectDir).coverAt;
  } catch {
    // projects from older versions have no cover time; use a moment inside the opener
  }
  const out = video.replace(/\.mp4$/i, "") + "-cover.png";
  coverFromVideo(video, at, out);
  log(`✓ ${out}  (cover)`);
  return out;
}

function report(file: string, log: (s: string) => void = console.log) {
  try {
    const v = probeVideo(file);
    log(`✓ ${file}  (${v.width}x${v.height}, ${v.duration.toFixed(2)}s, ${v.fps.toFixed(2)} fps, ${v.codec})`);
  } catch {
    log(`✓ ${file}`);
  }
}

main(process.argv.slice(2)).catch((e) => {
  if (e instanceof OpmError) fail(e.message);
  fail(e?.stack ?? String(e));
});
