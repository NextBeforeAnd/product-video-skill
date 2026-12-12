#!/usr/bin/env node
import { parseArgs } from "node:util";
import { writeFileSync, existsSync, readFileSync, readdirSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct, formatIssues, LANGUAGES, MIN_DURATION, MAX_DURATION, type Product } from "./schema.ts";
import { STYLES, STYLE_IDS } from "./styles.ts";
import { SHOTS, SHOT_IDS, shotAvailability, type ShotId } from "./shots.ts";
import { generateProject, OpmError, HYPERFRAMES_VERSION, type GeneratedProject } from "./project.ts";
import { renderProject, probeVideo, runHyperframes, checkProject, type Quality, type CheckReport } from "./render.ts";
import type { Format } from "./template.ts";
import { measureFit } from "./fit.ts";
import { PRESETS } from "./presets.ts";
import { importTable } from "./import.ts";
import { coverFromProject, coverFromVideo, previewProject, readMeta } from "./preview.ts";

const VERSION: string = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
).version;

const HELP = `Open Product Motion ${VERSION}: product data in, editable video project and MP4 out.

Usage:
  opm validate <product.json>
  opm generate <product.json> [--out DIR] [--format landscape|portrait|square|feed|both|all] [--preset NAME] [--shots a,b,c]
               [--duration 15|30|60] [--style classic|minimal|industrial|premium] [--force]
  opm render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
  opm make <product.json> [generate options] [--quality standard] [--skip-check]
  opm import <products.csv|.xlsx> [--out DIR] [--brand brand.json] [--force]
  opm batch <folder> [--out DIR] [generate options] [--quality standard] [--skip-check] [--generate-only]
  opm check <project-dir> [--json]
  opm preview <project-dir> [--out DIR]
  opm cover <project-dir> [-o FILE.png] [--at SECONDS]
  opm doctor
  opm shots [product.json]
  opm init [product.json]

Commands:
  validate   Check product.json and every image path. Exit code 1 on errors.
  generate   Write editable HyperFrames project folder(s). Several formats write DIR/<format> each.
  render     Render a generated project folder to MP4 (default: <project-dir>.mp4).
  make       validate + generate + check + render in one step.
  import     Turn a product table (one product per row) into a folder per product with a product.json.
  batch      Run make for every <folder>/*/product.json. Keeps going after a failure and writes
             batch-report.json and batch-report.md to the output folder.
  check      Layout, text overflow, safe-area and contrast check of a generated project. Exit code 1 on errors.
  preview    Still frame of every scene plus a contact sheet, in seconds, without rendering.
  cover      Cover image (PNG) from a project without rendering. make and render also write one.
  doctor     Check that Node.js, FFmpeg and Chrome are ready for rendering.
  shots      List the shots, and which ones a product.json can fill.
  init       Write a starter product.json to fill in (default ./product.json).

Shots: ${SHOT_IDS.join(", ")} (longer --duration adds one spotlight scene per feature)
Styles: ${STYLE_IDS.map((id) => `${id} (${STYLES[id].description})`).join("\n        ")}
Languages: ${LANGUAGES.join(", ")}
Formats: landscape (16:9), portrait (9:16), square (1:1), feed (4:5)
Presets: ${Object.entries(PRESETS).map(([k, p]) => `${k} (${p.note})`).join("\n         ")}
--duration: ${MIN_DURATION}-${MAX_DURATION} seconds; shots are dropped or added and stretched to fit.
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

function generateAll(product: Product, productFile: string, values: Record<string, unknown>, outDir?: string): GeneratedProject[] {
  const formats = parseFormats(values.format as string | undefined, values.preset as string | undefined);
  const out = outDir ?? (values.out as string | undefined) ?? defaultOut(productFile);
  const shots = parseShots(values.shots as string | undefined);
  return formats.map((format, i) => {
    const dir = formats.length > 1 ? path.join(out, format) : out;
    const g = generateProject(product, { outDir: dir, format, shots, force: Boolean(values.force) });
    console.log(`✓ ${format} project: ${g.dir}  (${g.width}x${g.height}, ${g.duration}s, ${product.style}, scenes: ${g.scenes.join(", ")})`);
    if (i === 0) for (const n of g.notes) console.log(`  note: ${n}`);
    return g;
  });
}

/** generate + check + render for one product. Throws instead of exiting so batch can go on. */
async function makeOne(product: Product, productFile: string, values: Record<string, unknown>, outDir?: string): Promise<{ projects: GeneratedProject[]; files: string[] }> {
  const projects = generateAll(product, productFile, values, outDir);
  if (!values["skip-check"]) {
    for (const g of projects) {
      if (!(await fullCheck(g.dir))) throw new OpmError(`layout check failed for ${g.dir}; fix the text or pass --skip-check to render anyway`);
    }
  }
  const files: string[] = [];
  if (values["generate-only"]) return { projects, files };
  for (const g of projects) {
    const file = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: parseQuality(values.quality as string | undefined) });
    report(file);
    files.push(file);
    files.push(writeCover(g.dir, file));
  }
  return { projects, files };
}

interface BatchRow {
  folder: string;
  name?: string;
  ok: boolean;
  duration?: number;
  formats: string[];
  files: string[];
  warnings: string[];
  error?: string;
}

async function batch(folder: string, values: Record<string, unknown>): Promise<boolean> {
  const root = path.resolve(folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) fail(`${root} is not a folder`);
  parseFormats(values.format as string | undefined, values.preset as string | undefined);
  parseShots(values.shots as string | undefined);
  parseQuality(values.quality as string | undefined);
  const items = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(root, d.name, "product.json")))
    .map((d) => d.name)
    .sort();
  if (items.length === 0) fail(`no product folders found: expected ${path.join(root, "<name>", "product.json")}`);
  const out = path.resolve((values.out as string | undefined) ?? path.join("opm-out", path.basename(root)));
  mkdirSync(out, { recursive: true });
  console.log(`batch: ${items.length} product(s) in ${root} → ${out}`);
  const rows: BatchRow[] = [];
  for (const [n, name] of items.entries()) {
    const file = path.join(root, name, "product.json");
    console.log(`\n[${n + 1}/${items.length}] ${name}`);
    const row: BatchRow = { folder: name, ok: false, formats: [], files: [], warnings: [] };
    rows.push(row);
    const kit = path.join(root, "brand.json");
    const r = loadProduct(file, overrides(values), { defaultKit: existsSync(kit) ? kit : undefined });
    row.warnings = r.warnings.map((w) => `${w.path}: ${w.message}`);
    if (!r.ok || !r.product) {
      row.error = r.errors.map((e) => `${e.path}: ${e.message}`).join("; ");
      process.stderr.write(`✗ ${name}: ${r.errors.length} error(s)\n${formatIssues(r)}\n`);
      continue;
    }
    row.name = r.product.name;
    try {
      const { projects, files } = await makeOne(r.product, file, values, path.join(out, name));
      row.ok = true;
      row.duration = projects[0]?.duration;
      row.formats = projects.map((g) => g.format);
      row.files = files.map((f) => path.relative(out, f));
      row.warnings.push(...(projects[0]?.notes ?? []));
    } catch (e) {
      row.error = (e as Error).message.split("\n")[0];
      process.stderr.write(`✗ ${name}: ${(e as Error).message}\n`);
    }
  }
  const failed = rows.filter((r) => !r.ok);
  writeFileSync(path.join(out, "batch-report.json"), JSON.stringify({ folder: root, ok: failed.length === 0, products: rows }, null, 2) + "\n");
  const md = [
    `# Batch report`,
    ``,
    `${rows.length - failed.length} of ${rows.length} product(s) done. Source: \`${root}\``,
    ``,
    `| Folder | Product | Result | Length | Files |`,
    `| --- | --- | --- | --- | --- |`,
    ...rows.map((r) => `| ${r.folder} | ${(r.name ?? "").replace(/\|/g, "\\|")} | ${r.ok ? "ok" : `failed: ${(r.error ?? "").replace(/\|/g, "\\|")}`} | ${r.duration ? `${r.duration}s` : ""} | ${r.files.join("<br>")} |`),
    ``,
    ...rows.filter((r) => r.warnings.length).flatMap((r) => [`## ${r.folder}: notes`, ``, ...r.warnings.map((w) => `- ${w}`), ``]),
  ].join("\n");
  writeFileSync(path.join(out, "batch-report.md"), md);
  console.log(`\n${failed.length ? "✗" : "✓"} batch: ${rows.length - failed.length}/${rows.length} done. Report: ${path.join(out, "batch-report.md")}`);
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
      quality: { type: "string", short: "q" },
      force: { type: "boolean" },
      json: { type: "boolean" },
      "skip-check": { type: "boolean" },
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
      const p = loadOrExit(arg, values);
      generateAll(p, arg!, values);
      return;
    }
    case "render": {
      if (!arg) fail("missing <project-dir> argument");
      const out = values.output ?? `${path.resolve(arg).replace(/[\\/]+$/, "")}.mp4`;
      const file = await renderProject(arg, { output: out, quality: parseQuality(values.quality) });
      report(file);
      writeCover(arg, file);
      return;
    }
    case "make": {
      const p = loadOrExit(arg, values);
      await makeOne(p, arg!, values);
      return;
    }
    case "import": {
      if (!arg) fail("missing <table> argument (.csv, .tsv or .xlsx)");
      const r = importTable(arg, { outDir: values.out as string | undefined, brandKit: values.brand as string | undefined, force: Boolean(values.force) });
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
      console.log(`✓ ${r.frames.length} frame(s) in ${r.dir}\n  contact sheet: ${r.sheet}`);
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
    case "init": {
      const file = path.resolve(arg ?? "product.json");
      if (existsSync(file) && !values.force) fail(`${file} exists. Pass --force to overwrite.`);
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
async function fullCheck(dir: string, json = false): Promise<boolean> {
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
  let ok = printCheck(dir, report, json);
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
function writeCover(projectDir: string, video: string): string {
  let at = 2.5;
  try {
    at = readMeta(projectDir).coverAt;
  } catch {
    // projects from older versions have no cover time; use a moment inside the opener
  }
  const out = video.replace(/\.mp4$/i, "") + "-cover.png";
  coverFromVideo(video, at, out);
  console.log(`✓ ${out}  (cover)`);
  return out;
}

function report(file: string) {
  try {
    const v = probeVideo(file);
    console.log(`✓ ${file}  (${v.width}x${v.height}, ${v.duration.toFixed(2)}s, ${v.fps.toFixed(2)} fps, ${v.codec})`);
  } catch {
    console.log(`✓ ${file}`);
  }
}

main(process.argv.slice(2)).catch((e) => {
  if (e instanceof OpmError) fail(e.message);
  fail(e?.stack ?? String(e));
});
