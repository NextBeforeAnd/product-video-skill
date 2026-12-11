#!/usr/bin/env node
import { parseArgs } from "node:util";
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct, formatIssues, type Product } from "./schema.ts";
import { SHOTS, SHOT_IDS, shotAvailability, type ShotId } from "./shots.ts";
import { generateProject, OpmError, HYPERFRAMES_VERSION, type GeneratedProject } from "./project.ts";
import { renderProject, probeVideo, runHyperframes, checkProject, type Quality, type CheckReport } from "./render.ts";
import type { Format } from "./template.ts";
import { measureFit } from "./fit.ts";

const VERSION: string = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
).version;

const HELP = `Open Product Motion ${VERSION}: product data in, editable video project and MP4 out.

Usage:
  opm validate <product.json>
  opm generate <product.json> [--out DIR] [--format landscape|portrait|square|both|all] [--shots a,b,c] [--force]
  opm render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
  opm make <product.json> [--out DIR] [--format both] [--shots a,b,c] [--quality standard] [--force] [--skip-check]
  opm check <project-dir> [--json]
  opm doctor
  opm shots [product.json]
  opm init [product.json]

Commands:
  validate   Check product.json and every image path. Exit code 1 on errors.
  generate   Write editable HyperFrames project folder(s). Several formats write DIR/<format> each.
  render     Render a generated project folder to MP4 (default: <project-dir>.mp4).
  make       validate + generate + check + render in one step.
  check      Layout, text overflow, safe-area and contrast check of a generated project. Exit code 1 on errors.
  doctor     Check that Node.js, FFmpeg and Chrome are ready for rendering.
  shots      List the shots, and which ones a product.json can fill.
  init       Write a starter product.json to fill in (default ./product.json).

Shots: ${SHOT_IDS.join(", ")}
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

function loadOrExit(file: string | undefined): Product {
  if (!file) fail("missing <product.json> argument");
  const r = loadProduct(file);
  if (!r.ok || !r.product) {
    process.stderr.write(`✗ ${path.resolve(file)} has ${r.errors.length} error(s):\n${formatIssues(r)}\n`);
    process.exit(1);
  }
  if (r.warnings.length) process.stderr.write(`${formatIssues(r)}\n`);
  return r.product;
}

function parseFormats(v: string | undefined): Format[] {
  const alias: Record<string, Format[]> = {
    both: ["landscape", "portrait"],
    all: ["landscape", "portrait", "square"],
    landscape: ["landscape"],
    "16:9": ["landscape"],
    portrait: ["portrait"],
    "9:16": ["portrait"],
    square: ["square"],
    "1:1": ["square"],
  };
  const out: Format[] = [];
  for (const part of (v ?? "both").split(",").map((x) => x.trim()).filter(Boolean)) {
    const fs = alias[part];
    if (!fs) fail(`--format must be landscape, portrait, square, both, all or a comma list (got "${part}")`);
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

function generateAll(product: Product, productFile: string, values: Record<string, unknown>): GeneratedProject[] {
  const formats = parseFormats(values.format as string | undefined);
  const out = (values.out as string | undefined) ?? defaultOut(productFile);
  const shots = parseShots(values.shots as string | undefined);
  return formats.map((format) => {
    const dir = formats.length > 1 ? path.join(out, format) : out;
    const g = generateProject(product, { outDir: dir, format, shots, force: Boolean(values.force) });
    console.log(`✓ ${format} project: ${g.dir}  (${g.width}x${g.height}, ${g.duration}s, shots: ${g.shots.join(", ")})`);
    return g;
  });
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
      const p = loadOrExit(arg);
      const avail = shotAvailability(p);
      console.log(`✓ ${path.resolve(arg!)} is valid: "${p.name}"`);
      console.log(`  shots with data: ${avail.filter((a) => a.available).map((a) => a.id).join(", ")}`);
      const skipped = avail.filter((a) => !a.available);
      if (skipped.length) console.log(`  skipped: ${skipped.map((a) => `${a.id} (${a.reason})`).join(", ")}`);
      return;
    }
    case "generate": {
      const p = loadOrExit(arg);
      generateAll(p, arg!, values);
      return;
    }
    case "render": {
      if (!arg) fail("missing <project-dir> argument");
      const out = values.output ?? `${path.resolve(arg).replace(/[\\/]+$/, "")}.mp4`;
      const file = await renderProject(arg, { output: out, quality: parseQuality(values.quality) });
      report(file);
      return;
    }
    case "make": {
      const p = loadOrExit(arg);
      const projects = generateAll(p, arg!, values);
      if (!values["skip-check"]) {
        for (const g of projects) {
          if (!(await fullCheck(g.dir))) fail(`layout check failed for ${g.dir}; fix the text or pass --skip-check to render anyway`);
        }
      }
      for (const g of projects) {
        const file = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: parseQuality(values.quality) });
        report(file);
      }
      return;
    }
    case "check": {
      if (!arg) fail("missing <project-dir> argument");
      const ok = await fullCheck(path.resolve(arg), Boolean(values.json));
      if (!ok) process.exit(1);
      return;
    }
    case "doctor": {
      await runHyperframes(["doctor"], { cwd: process.cwd() });
      return;
    }
    case "shots": {
      const avail = arg ? shotAvailability(loadOrExit(arg)) : undefined;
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
