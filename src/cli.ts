#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readJson } from "./json.ts";
import { writeFileSync, existsSync, readFileSync, readdirSync, mkdirSync, statSync, copyFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct, validateProduct, formatIssues, LANGUAGES, MIN_DURATION, MAX_DURATION, type Language, type Product } from "./schema.ts";
import { STYLES, STYLE_IDS } from "./styles.ts";
import { SHOTS, SHOT_IDS, shotAvailability, type ShotId } from "./shots.ts";
import { MOODS } from "./soundtrack.ts";
import { generateProject, OpmError, HYPERFRAMES_VERSION, type GeneratedProject } from "./project.ts";
import { renderProject, probeVideo, runHyperframes, checkProject, ensureFfmpeg, type Quality, type CheckReport } from "./render.ts";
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
import { buildPack, PACK_PLATFORMS, PACK_PLATFORM_IDS } from "./pack.ts";
import { parseEvery, pullShop, readShopConfig, type PullResult } from "./shopapi.ts";
import { changedTables, clearTableProducts, readWatchState, recordTable, sameSnapshot, scanProducts, snapshot, writeWatchState } from "./watch.ts";
import { addTemplate, checkFiles, listTemplates, newTemplate, readManifest, removeTemplate, templateItems, updateTemplates, MANIFEST } from "./templates.ts";

const VERSION: string = JSON.parse(
  readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
).version;

const HELP = `Open Product Motion ${VERSION}: product data in, editable video project and MP4 out.

Usage:
  opm validate <product.json>
  opm generate <product.json> [--out DIR] [--format landscape|portrait|square|feed|both|all] [--preset NAME] [--shots a,b,c]
               [--duration 15|30|60] [--style classic|minimal|industrial|premium] [--force]
               [--lang en,zh-CN|all] [--versions all|main|shorts|NAME,NAME] [--fps 30|60]
               [--voiceover on|off] [--voice NAME] [--cutout]
  opm render <project-dir> [-o FILE.mp4] [--quality draft|standard|high]
               [--fps 30|60] [--resolution 1080p|1440p|4k] [--export gif,webm] [--skip-qc]
  opm make <product.json> [generate options] [render options] [--only cover|preview] [--skip-check]
  opm import <products.csv|.xlsx|Shopify or WooCommerce export> [--out DIR] [--brand brand.json] [--offline] [--force]
  opm batch <folder> [--out DIR] [generate and render options] [--jobs N] [--retry-failed] [--changed-only] [--skip-check] [--generate-only]
  opm watch <folder> [--out DIR] [batch options] [--interval 3] [--settle 5] [--once] [--pack PLATFORMS]
  opm shop pull <shop.json> [--offline]
  opm shop sync <shop.json> [--every 15m] [batch options] [--pack PLATFORMS]
  opm pack <output-folder> [--platforms tiktok,reels,shorts,...] [--out DIR] [--zip]
  opm template add <git URL|.zip|folder> [--global] [--ref TAG] [--force]
  opm template list | update [NAME] | remove NAME | check <folder> | new <folder> [--name NAME] [--from product.json]
  opm check <project-dir> [--json]
  opm preview <project-dir> [--out DIR]
  opm cover <project-dir> [-o FILE.png] [--at SECONDS]
  opm doctor [--fix]
  opm setup [list] | ffmpeg [--from FOLDER] | chrome | voice [kokoro|piper-de|...] | speech [sensevoice|whisper-base|...] | cutout [--model isnet|birefnet|u2netp] [--from FILE] | face [--from FILE] | speakers
  opm speech --write product.json [--force]   (what the clips with "speech" say, into their "transcript")
  opm speech <video>... [--lang zh-CN] [--model sensevoice|whisper-tiny|whisper-base|whisper-small] [--out DIR]
  opm voice list [--lang L] | test "text" [--lang L] [--voice NAME] [--engine E] [-o FILE.wav]
  opm cutout <photo>... [--out DIR] [--model NAME]
  opm footage <folder> [--product product.json] [--write] [--layout mix|lead] [--theme "..."] [--prompts FILE] [--max 6] [--engine anthropic|openai|doubao|grok|gemini|qwen|none] [--local] [--model NAME] [--url URL] [--out DIR]
  opm models [--engine NAME] [--model NAME] [--url URL]
  opm fetch <link|links.txt>... --out footage/
  opm quotes <video>... --theme "one sentence" [--count 3] [--lang zh-CN] [--product product.json [--shorts]] [--engine ...] [--local] [--model NAME] [--url URL]
  opm reactions <video>... [--count 3] [--lead 6] [--product product.json [--shorts]]
  opm shotlist --theme "one sentence" | --product product.json [--count 6] [--lang zh-CN] [--out DIR] [--engine ...] [--local]
  opm recap <folder> --theme "one sentence" [--lang zh-CN] [--product FILE] [--force] [--speech] [--to en,es] [--brand brand.json] [--each] [--no-teaser] [--voiceover on] [--max 6] [--engine ...] [--local] [--model NAME] [--url URL]
  opm translate <product.json> --to zh-CN,ja [--model NAME] [--engine anthropic|openai|doubao|grok|gemini|qwen] [--url URL] [--force] [--dry-run]
  opm shots [product.json]
  opm init [product.json]
  opm qc <video.mp4>... [--preset NAME] [--json]
  opm view [folder] [--port 4173] [--no-serve]
  opm studio [product.json] [--format landscape|portrait|square|feed] [--port 4180]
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
  watch      Watch a folder: when a product folder (or a product spreadsheet) is added or changed,
             make its videos (batch --changed-only) once its files stop changing. Ctrl+C to stop.
  shop       pull: products straight from a Shopify or WooCommerce store into product folders, kept
             in step with the store. sync: pull, then make videos for the products that changed;
             with --every, again at that interval. Credentials come from environment variables.
  pack       Distribution pack: the videos of an output folder sorted per platform, with a cover at
             the platform's size, a caption and title cut to its limits, subtitles where it takes
             them, and an upload sheet (uploads.csv) per platform. --pack on make, batch, watch and
             shop sync does this after rendering.
  template   Team templates: themes, custom scenes, bumpers, music and a brand kit in one folder or
             repository, used in product.json as "@name/item". add installs one into ./opm-templates
             (or ~/.opm/templates with --global) and records it in templates.lock.json.
  check      Layout, text overflow, safe-area and contrast check of a generated project. Exit code 1 on errors.
  preview    Still frame of every scene plus a contact sheet, in seconds, without rendering.
  cover      Cover image (PNG) from a project without rendering. make and render also write one.
  doctor     Check that Node.js, FFmpeg and Chrome are ready for rendering, and list the add-ons.
             --fix installs FFmpeg and Chrome when they are missing.
  setup      Install into ~/.opm (OPM_HOME): ffmpeg (a static FFmpeg and FFprobe; the first render
             also does this when FFmpeg is missing, unless OPM_AUTO_INSTALL=0), chrome (the Chrome
             build used for rendering), or an optional local AI add-on: voice (a voice runtime and
             voice models: Kokoro for English and Mandarin, Piper voices for other languages) or
             cutout (background removal). Everything else works without the AI add-ons.
  voice      List the voices this computer has, or say a line to try one.
  cutout     Cut the product out of photos (transparent PNG next to each, or in --out).
  footage    Look through a folder of footage (for example clips from an AI video generator): split it
             into shots, check each picture (soft, dark, washed out, still, sudden jumps), have a vision
             model look at three frames per shot (what it shows, which selling point it fits, flaws such
             as warped hands or garbled text, the part to keep), and choose up to --max shots. Writes
             footage-report.md/.json and a contact sheet to <folder>/opm-footage. --write puts the chosen
             shots into product.json "clips" (start and length set); --layout lead also makes the video
             opener, footage, closer. Only still frames are sent to the model; --engine none (or --local)
             sends nothing. Shaky shots are set aside, or only their steady part is kept. --theme tells
             the model what the video is about, so it checks each shot shows that subject.
  recap      A folder of footage and one sentence (--theme) in, product.json out: the footage review
             with the theme, the best shots as clips, a still of the best one as the opener's picture,
             full-frame opener and closer, and (with a model) a drafted title, line, captions and
             closing line, from the theme and what the shots show. --speech adds subtitles of what is
             said in the clips; --to en,es also translates the text (one video per language with
             opm make --lang all). Then: opm make product.json. A brand.json in the folder or the one
             above (or --brand) adds the logo, colors, fonts and bumpers. --each: one product.json per
             sub-folder (themes from themes.csv "folder,theme", or --theme with {folder}), then
             opm batch <folder>.
  models     Which model engines have a key here, and a one-picture test of each (the key works, the
             model exists and takes images). Run it before a long footage review or recap.
  fetch      Download footage from links into a folder (--out, default ./footage): direct file links
             and Google Drive or Dropbox share links ("anyone with the link"); a .txt file holds one
             link a line. Drives that need a sign-in (Baidu Netdisk, Aliyun, Quark...) cannot be fetched.
  quotes     The best things said in long footage (a talk, panel, interview or live stream): written
             down on this computer (opm setup speech), cut into passages of whole sentences, and the
             ones that say most about --theme picked by the model (--local: by length and whole
             sentences). Passages the audience answered with applause, cheering or laughter count
             for more. --product adds them to product.json as clips with their transcript;
             --shorts also makes each one a short video of its own (versions short-1, short-2...).
  reactions  Applause, cheering and laughter in long footage, found by sound alone (no model, no key):
             the strongest moments, each with the --lead seconds before it (default 6, the line that
             got the reaction). --product adds them to product.json as clips with their sound
             (--shorts: and a short video of each).
  shotlist   The shots to film or generate with an AI video tool (Jimeng, Kling, Runway...) for a
             theme or product: shotlist.md and prompts.csv (file name and prompt per clip). Name the
             clips as listed and keep prompts.csv with them; footage and recap then check each clip
             shows what its prompt asked for (--prompts FILE for another prompts file).
  speech     Write what is said in videos as subtitles (<name>.speech.srt), read on this computer.
  translate  Translate the product's text with a language model into product.json "translations",
             marked "machineTranslated" until a person has checked it. Claude by default
             (ant auth login or ANTHROPIC_API_KEY), or any OpenAI-compatible endpoint (--url,
             key in OPM_LLM_API_KEY or OPENAI_API_KEY). Numbers are checked against the original.
Model engines (translate, footage, recap): anthropic (Claude, default), openai (--url and --model for any
             OpenAI-compatible endpoint), doubao (ARK_API_KEY), grok (XAI_API_KEY), gemini
             (GEMINI_API_KEY), qwen (DASHSCOPE_API_KEY); --model picks another model of the provider.
  shots      List the shots, and which ones a product.json can fill.
  init       Write a starter product.json to fill in (default ./product.json).
  qc         Check rendered videos: black or frozen picture, a flat first frame, loudness and peaks,
             and platform length and size limits (--preset). make, render and batch run it after each render.
  view       Read-only page of the videos, covers, scene timelines, preview frames and batch report in a
             folder (default opm-out), with 2-4 videos side by side to compare versions:
             writes opm-view.html there and serves it on 127.0.0.1.
  studio     Edit product.json in the browser: text, photos, scene order, with the video playing
             beside it. Changes are previewed as you type; Save writes product.json (the first save
             keeps product.json.studio-backup); Render makes the MP4. 127.0.0.1 only.
  mcp        Run as an MCP server over stdio, so AI tools can make videos on this machine.

Shots: ${SHOT_IDS.join(", ")}
       (clips: one scene per video clip; longer --duration adds one spotlight scene per feature)
Styles: ${STYLE_IDS.map((id) => `${id} (${STYLES[id].description})`).join("\n        ")}
Languages: ${LANGUAGES.join(", ")}
Formats: landscape (16:9), portrait (9:16), square (1:1), feed (4:5)
Presets: ${Object.entries(PRESETS).map(([k, p]) => `${k} (${p.note})`).join("\n         ")}
--duration: ${MIN_DURATION}-${MAX_DURATION} seconds; shots are dropped or added and stretched to fit.
Render options: --quality draft|standard|high, --resolution 1080p|1440p|4k (4:5: 1440x1800 or 2160x2700), --export gif,webm
Voiceover: "voiceover": true in product.json, or --voiceover on|off and --voice NAME. A local voice model
           (opm setup voice) or the system voice (macOS, Windows; espeak-ng on Linux) reads the copy;
           subtitles follow the voice and the music is turned down under it.
Speech subtitles: "speech": true on a clip; what is said in it is read on this computer (opm setup speech),
           shown as captions and put in the .srt/.vtt. Check the text: crowd noise can be misheard.
Cut-outs: "cutout": true (photos without a plain background) or "all", or --cutout (opm setup cutout).
Face framing: with opm setup face, clips with sound cropped to another shape follow the speaker's face.
Punch-in: tightened clips are 8% closer on every other part after a cut; "punchIn": false on a clip keeps them as shot.
Denoise: clips of someone talking get the background noise taken down; "denoise": false on a clip keeps the sound as recorded.
Speakers: with opm setup speakers, clips with speech know who talks when; "speakers": ["Dana", "Li"] on a clip (or
           several rows for one file in people.csv) makes the name bar, and a vertical crop, follow whoever is talking.
--lang: languages from product.json "translations" (all = every one); one project per language.
--versions: versions from product.json "versions" (default all: the product as written, "main", plus each; shorts: every short-N).
batch --changed-only: skip products whose product.json, files and options did not change since the last run.
Pack platforms: ${PACK_PLATFORM_IDS.map((id) => `${id} (${PACK_PLATFORMS[id]!.label})`).join(", ")}
Shop credentials: SHOPIFY_ACCESS_TOKEN (or SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET);
                  WOOCOMMERCE_CONSUMER_KEY and WOOCOMMERCE_CONSUMER_SECRET. Read access is enough.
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
  if (values.voiceover !== undefined) {
    if (values.voiceover !== "on" && values.voiceover !== "off") fail(`--voiceover must be on or off`);
    o.voiceover = values.voiceover === "on";
  }
  if (values.soundtrack !== undefined) {
    const v = String(values.soundtrack);
    if (v !== "on" && v !== "off" && v !== "auto" && !(MOODS as readonly string[]).includes(v)) fail(`--soundtrack must be on, off or a mood (${MOODS.join(", ")})`);
    o.soundtrack = v === "off" ? false : v === "on" || v === "auto" ? true : v;
  }
  if (values.sfx !== undefined) {
    if (values.sfx !== "on" && values.sfx !== "off") fail(`--sfx must be on or off`);
    o.sfx = values.sfx === "on";
  }
  if (values.captions) o.captions = true;
  if (values.cutout) o.cutout = true;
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
  const voice = values.voice as string | undefined;
  const first = loadProduct(file, overrides(values), { defaultKit: kit, ...(voice ? { voice } : {}) });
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
      const r = loadProduct(file, overrides(values), { defaultKit: kit, ...(voice ? { voice } : {}), lang: lang === base.language ? undefined : lang, version: version === "main" ? undefined : version });
      if (!r.ok || !r.product) throw new ValidationFailed(r, version === "main" ? lang : `${version} ${lang}`);
      items.push({ lang, version, product: r.product });
    }
  }
  return { items, warnings };
}

/** --versions: "all" (default: the product as written plus every version), "main", "shorts" (every short-N), or a comma list. */
function pickVersions(v: string | undefined, defined: string[]): string[] {
  if (v === undefined || v === "all") return ["main", ...defined];
  const out: string[] = [];
  for (const x of v.split(",").map((y) => y.trim()).filter(Boolean)) {
    if (x === "all") {
      for (const d of ["main", ...defined]) if (!out.includes(d)) out.push(d);
    } else if (x === "shorts") {
      const shorts = defined.filter((d) => /^short-\d+$/.test(d));
      if (!shorts.length) fail('--versions shorts: this product has no short-N versions (opm quotes or opm reactions with --shorts makes them)');
      for (const d of shorts) if (!out.includes(d)) out.push(d);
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
  const r = loadProduct(file, overrides(values), values.voice ? { voice: values.voice as string } : {});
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
  parsePlatforms(values.pack);
}

function parsePlatforms(v: unknown): string[] {
  if (v === undefined) return [];
  const out = String(v).split(",").map((x) => x.trim()).filter(Boolean);
  if (out.length === 1 && out[0] === "all") return [];
  for (const p of out) if (!PACK_PLATFORMS[p]) fail(`unknown platform "${p}". Use ${PACK_PLATFORM_IDS.join(", ")} or all`);
  return out;
}

/** --pack after a run: the distribution pack of the output folder. */
function packAfter(out: string, values: Record<string, unknown>) {
  if (values.pack === undefined) return;
  const r = buildPack(out, { platforms: parsePlatforms(values.pack), zip: Boolean(values.zip), log: console.log });
  console.log(`✓ distribution pack: ${r.dir} (${r.items.length} upload(s))`);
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
  // In the default output folder a version other than the main video gets its own folder, so it does not
  // overwrite the main one and --pack finds it next to its project. --out names the file as before.
  const manyVersions = new Set(items.map((x) => x.version)).size > 1 || (!outDir && values.out === undefined && items.some((x) => x.version !== "main"));
  const manyLangs = new Set(items.map((x) => x.lang)).size > 1;
  for (const { lang, version, product } of items) {
    let base = manyVersions ? path.join(out, version) : out;
    if (manyLangs) base = path.join(base, lang);
    const tag = [manyVersions ? version : "", manyLangs ? lang : ""].filter(Boolean).join(" ");
    formats.forEach((format, i) => {
      const dir = formats.length > 1 ? path.join(base, format) : base;
      const g = generateProject(product, { outDir: dir, format, shots, fps, force: Boolean(values.force), noVoiceover: values.voiceover === "off" });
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
  // Photos, music and the voice are prepared with FFmpeg: make sure it is there before generating.
  if (!values["generate-only"] && !values.only) await ensureFfmpeg();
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
    previous = (readJson(reportFile) as { products: BatchRow[] }).products;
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
        const opts = Object.fromEntries(Object.entries(values).filter(([k]) => !["jobs", "retry-failed", "changed-only", "out", "force", "pack", "zip", "every", "interval", "settle", "once", "platforms", "offline"].includes(k)));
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
      pack: { type: "string" },
      platforms: { type: "string" },
      zip: { type: "boolean" },
      every: { type: "string" },
      interval: { type: "string" },
      settle: { type: "string" },
      once: { type: "boolean" },
      global: { type: "boolean" },
      ref: { type: "string" },
      from: { type: "string" },
      name: { type: "string" },
      voiceover: { type: "string" },
      soundtrack: { type: "string" },
      sfx: { type: "string" },
      captions: { type: "boolean" },
      voice: { type: "string" },
      engine: { type: "string" },
      to: { type: "string" },
      url: { type: "string" },
      "dry-run": { type: "boolean" },
      product: { type: "string" },
      write: { type: "boolean" },
      layout: { type: "string" },
      max: { type: "string" },
      cutout: { type: "boolean" },
      model: { type: "string" },
      theme: { type: "string" },
      prompts: { type: "string" },
      count: { type: "string" },
      lead: { type: "string" },
      shorts: { type: "boolean" },
      speech: { type: "boolean" },
      each: { type: "boolean" },
      local: { type: "boolean" },
      "no-teaser": { type: "boolean" },
      list: { type: "boolean" },
      fix: { type: "boolean" },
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
      if (!values["generate-only"] && !values.only) packAfter(path.resolve((values.out as string | undefined) ?? defaultOut(arg!)), values);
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
      const ok = await batch(arg, values);
      if (!values["generate-only"] && !values.only) packAfter(batchOut(arg, values), values);
      if (!ok) process.exit(1);
      return;
    }
    case "watch": {
      if (!arg) fail("missing <folder> argument");
      await watch(arg, values);
      return;
    }
    case "shop": {
      const sub = arg;
      const file = positionals[2];
      if (sub !== "pull" && sub !== "sync") fail(`opm shop pull|sync <shop.json>`);
      if (!file) fail(`missing <shop.json> argument. It names the store: {"platform": "shopify", "store": "your-store.myshopify.com"}`);
      checkOptions(values);
      if (sub === "pull") {
        const r = await shopPull(file, values);
        if (r.skipped.length && r.added.length + r.updated.length + r.unchanged.length === 0) process.exitCode = 1;
        return;
      }
      const every = values.every === undefined ? undefined : catching(() => parseEvery(String(values.every)));
      for (;;) {
        const r = await shopPull(file, values);
        const products = r.added.length + r.updated.length + r.unchanged.length + r.conflicts.length;
        if (products) {
          const out = batchOut(r.outDir, values);
          await batch(r.outDir, { ...values, "changed-only": true, out });
          if (!values["generate-only"] && !values.only) packAfter(out, values);
        }
        if (!every) return;
        console.log(`\nnext pull in ${every >= 3600 ? `${+(every / 3600).toFixed(2)} h` : `${Math.round(every / 60)} min`} (Ctrl+C to stop)`);
        if (!(await pause(every * 1000))) return;
      }
    }
    case "pack": {
      if (!arg) fail("missing <output-folder> argument (the folder opm make, batch or watch wrote to)");
      const platforms = values.platforms === undefined ? [] : parsePlatforms(values.platforms);
      const r = catching(() => buildPack(arg, { platforms, outDir: values.out as string | undefined, zip: Boolean(values.zip), log: console.log }));
      for (const m of r.missing) console.log(`  ${PACK_PLATFORMS[m.platform]!.label}: no ${m.formats.join(" or ")} video`);
      console.log(`✓ ${r.items.length} upload(s) in ${r.dir}. Checklist: ${path.join(r.dir, "README.md")}`);
      return;
    }
    case "template": {
      template(arg, positionals.slice(2), values);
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
      if (values.fix) {
        const { doctorFix, CommandError } = await import("./addcmd.ts");
        try {
          await doctorFix(console.log);
        } catch (e) {
          if (e instanceof CommandError) fail(e.message);
          throw e;
        }
        console.log("");
      }
      await runHyperframes(["doctor"], { cwd: process.cwd() });
      const { addonStatus } = await import("./addons.ts");
      const { ffmpegStatus } = await import("./ffmpeg.ts");
      console.log(`\n${ffmpegStatus()}`);
      console.log("\nOptional add-ons (opm setup):");
      for (const l of addonStatus()) console.log(`  ${l}`);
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
    case "studio": {
      const { startStudio } = await import("./studio.ts");
      let file = arg ?? "product.json";
      // a folder: its product.json, started empty when there is none (fill it from footage on the page)
      if (existsSync(file) && statSync(file).isDirectory()) {
        const f = path.join(file, "product.json");
        if (!existsSync(f)) {
          writeFileSync(f, JSON.stringify({ name: path.basename(path.resolve(file)) }, null, 2) + "\n");
          console.log(`wrote ${f} to start from; use "Make from footage" on the page to fill it`);
        }
        file = f;
      }
      const fmt = values.format as string | undefined;
      if (fmt !== undefined && !(fmt in FORMATS)) fail(`--format must be one of ${Object.keys(FORMATS).join(", ")} for studio`);
      const want = values.port === undefined ? undefined : Number(values.port);
      if (want !== undefined && (!Number.isInteger(want) || want < 0 || want > 65535)) fail(`--port must be a port number, got "${values.port}"`);
      await ensureFfmpeg();
      const s = await startStudio(file, { port: want, format: fmt as Format | undefined, log: console.log });
      console.log(`✓ opm studio for ${file}\n  open ${s.url} (this computer only). Ctrl+C to stop.`);
      await new Promise<void>((resolve) => process.once("SIGINT", resolve));
      await s.close();
      return;
    }
    case "setup":
    case "voice":
    case "speech":
    case "cutout": {
      const { setupCommand, voiceCommand, cutoutCommand, speechCommand, CommandError } = await import("./addcmd.ts");
      try {
        if (cmd === "setup") await setupCommand(arg, positionals.slice(2), values, console.log);
        else if (cmd === "voice") voiceCommand(arg, positionals.slice(2), values, console.log);
        else if (cmd === "speech") {
          await ensureFfmpeg();
          speechCommand(positionals.slice(1), values, console.log);
        } else cutoutCommand(positionals.slice(1), values, console.log);
      } catch (e) {
        if (e instanceof CommandError) fail(e.message);
        throw e;
      }
      return;
    }
    case "models": {
      await ensureFfmpeg();
      const { checkModels, configuredEngines } = await import("./modelcheck.ts");
      const engines = values.engine ? String(values.engine).split(",") : configuredEngines();
      if (!engines.length) {
        console.log("No model key found in the environment. Set one of: ANTHROPIC_API_KEY (or ant auth login), OPENAI_API_KEY, ARK_API_KEY (Doubao), XAI_API_KEY (Grok), GEMINI_API_KEY, DASHSCOPE_API_KEY (Qwen); or OPM_LLM_URL and OPM_LLM_API_KEY for another OpenAI-compatible service. Then run opm models again.");
        process.exitCode = 1;
        return;
      }
      const res = await checkModels(engines, { model: values.model as string | undefined, url: values.url as string | undefined });
      for (const r of res) console.log(`${r.ok ? "✓" : "✗"} ${r.engine.padEnd(9)} ${r.model}${r.seconds !== undefined ? ` (${r.seconds.toFixed(1)} s)` : ""}${r.ok ? ": sees pictures, ready for footage, recap and translate" : `: ${r.error}`}`);
      if (res.some((r) => !r.ok)) process.exitCode = 1;
      return;
    }
    case "fetch": {
      const { fetchFootage, readLinks, FetchError } = await import("./fetch.ts");
      try {
        const links = readLinks(positionals.slice(1));
        if (!links.length) fail("opm fetch <link|links.txt>... --out footage/");
        const out = path.resolve((values.out as string | undefined) ?? "footage");
        const r = await fetchFootage(links, out);
        const ok = r.filter((x) => x.file).length;
        console.log(`${ok} of ${r.length} file(s) in ${out}${ok ? `. Next: opm recap ${path.relative(process.cwd(), out) || "."} --theme "..."` : ""}`);
        if (ok < r.length) process.exitCode = 1;
      } catch (e) {
        if (e instanceof FetchError) fail(e.message);
        throw e;
      }
      return;
    }
    case "quotes": {
      const files = positionals.slice(1);
      if (!files.length || !values.theme) fail('opm quotes <video>... --theme "one sentence" [--count 3] [--product product.json]');
      if (values.shorts && !values.product) fail("--shorts needs --product product.json: the shorts are versions of that product");
      if (values.lang && !(LANGUAGES as readonly string[]).includes(values.lang as string)) fail(`--lang: unknown language "${values.lang}". Use ${LANGUAGES.join(", ")}`);
      const count = values.count !== undefined ? Number(values.count) : undefined;
      if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 8)) fail(`--count must be 1 to 8 quotes, got "${values.count}"`);
      await ensureFfmpeg();
      const { pickQuotes } = await import("./quotes.ts");
      const { FootageError } = await import("./footage.ts");
      const { SpeechError } = await import("./speech.ts");
      const { themeLanguage } = await import("./recap.ts");
      try {
        const r = await pickQuotes(files, {
          theme: values.theme as string,
          ...(count !== undefined ? { count } : {}),
          language: (values.lang as Language | undefined) ?? themeLanguage(values.theme as string),
          ...(values.product ? { write: values.product as string } : {}),
          ...(values.shorts ? { shorts: true } : {}),
          engine: values.local ? "none" : (values.engine as string | undefined),
          model: values.model as string | undefined,
          url: values.url as string | undefined,
        });
        console.log(`✓ ${r.quotes.length} quote(s) (${r.model}):`);
        r.quotes.forEach((q, i) => console.log(`  ${i + 1}. ${q.src} ${q.start.toFixed(1)}-${q.end.toFixed(1)} s: ${q.text}`));
        for (const n of r.notes) console.log(`  note: ${n}`);
      } catch (e) {
        if (e instanceof FootageError || e instanceof SpeechError) fail(e.message);
        throw e;
      }
      return;
    }
    case "reactions": {
      const files = positionals.slice(1);
      if (!files.length) fail("opm reactions <video>... [--count 3] [--lead 6] [--product product.json]");
      if (values.shorts && !values.product) fail("--shorts needs --product product.json: the shorts are versions of that product");
      const count = values.count !== undefined ? Number(values.count) : undefined;
      if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 8)) fail(`--count must be 1 to 8 moments, got "${values.count}"`);
      const lead = values.lead !== undefined ? Number(values.lead) : undefined;
      if (lead !== undefined && !(lead >= 0 && lead <= 20)) fail(`--lead must be 0 to 20 seconds before the reaction, got "${values.lead}"`);
      await ensureFfmpeg();
      const { pickReactions } = await import("./reactions.ts");
      const { FootageError } = await import("./footage.ts");
      try {
        const r = pickReactions(files, { ...(count !== undefined ? { count } : {}), ...(lead !== undefined ? { lead } : {}), ...(values.product ? { write: values.product as string } : {}), ...(values.shorts ? { shorts: true } : {}) });
        console.log(`✓ ${r.moments.length} crowd reaction(s):`);
        r.moments.forEach((m, i) => console.log(`  ${i + 1}. ${m.src} ${m.start.toFixed(1)}-${m.end.toFixed(1)} s (reaction at ${m.reaction.start.toFixed(1)} s, ${(m.reaction.end - m.reaction.start).toFixed(1)} s long, ${m.reaction.lift >= 0 ? "+" : ""}${m.reaction.lift} dB against the usual level)`));
        for (const n of r.notes) console.log(`  note: ${n}`);
      } catch (e) {
        if (e instanceof FootageError) fail(e.message);
        throw e;
      }
      return;
    }
    case "shotlist": {
      if (!values.theme && !values.product) fail('--theme is required: one sentence on what the video is about (or --product product.json)');
      if (values.lang && !(LANGUAGES as readonly string[]).includes(values.lang as string)) fail(`--lang: unknown language "${values.lang}". Use ${LANGUAGES.join(", ")}`);
      const count = values.count !== undefined ? Number(values.count) : undefined;
      if (count !== undefined && (!Number.isInteger(count) || count < 3 || count > 12)) fail(`--count must be 3 to 12 shots, got "${values.count}"`);
      const { shotlist } = await import("./shotlist.ts");
      const { FootageError } = await import("./footage.ts");
      const { TranslateError } = await import("./translate.ts");
      try {
        const r = await shotlist({
          theme: values.theme as string | undefined,
          product: values.product as string | undefined,
          ...(count !== undefined ? { count } : {}),
          ...(values.lang ? { language: values.lang as Language } : {}),
          out: (values.out as string | undefined) ?? arg,
          engine: values.local ? "none" : (values.engine as string | undefined),
          model: values.model as string | undefined,
          url: values.url as string | undefined,
        });
        console.log(`✓ ${r.shots.length} shot(s)${r.drafted ? " planned by the model (read the prompts before you generate)" : ""}: ${r.files.join(", ")}`);
        r.shots.forEach((s, i) => console.log(`  ${i + 1}. ${s.file}.mp4 ${s.scale}, ${s.seconds} s: ${s.purpose}`));
        for (const n of r.notes) console.log(`  note: ${n}`);
      } catch (e) {
        if (e instanceof FootageError || e instanceof TranslateError) fail(e.message);
        throw e;
      }
      return;
    }
    case "recap": {
      if (!arg) fail("missing <folder> argument: the folder with the footage");
      if (!values.theme && !values.each) fail('--theme is required: one sentence on what the video is about, e.g. --theme "Highlights from our booth at the robotics expo"');
      if (values.lang && !(LANGUAGES as readonly string[]).includes(values.lang as string)) fail(`--lang: unknown language "${values.lang}". Use ${LANGUAGES.join(", ")}`);
      const max = values.max !== undefined ? Number(values.max) : undefined;
      if (max !== undefined && (!Number.isInteger(max) || max < 1)) fail(`--max must be a whole number of shots, got "${values.max}"`);
      await ensureFfmpeg();
      const { recapFootage } = await import("./recap.ts");
      const { FootageError } = await import("./footage.ts");
      const { TranslateError } = await import("./translate.ts");
      const { recapEach } = await import("./recap.ts");
      try {
        if (values.each) {
          const list = await recapEach(arg, {
            ...(values.theme ? { theme: values.theme as string } : {}),
            ...(values.lang ? { language: values.lang as Language } : {}),
            force: Boolean(values.force),
            speech: Boolean(values.speech),
            ...(values["no-teaser"] ? { teaser: false } : {}),
            ...(values.voiceover === "on" ? { voiceover: true } : {}),
            ...(values.brand ? { brand: values.brand as string } : {}),
            ...(values.to ? { to: String(values.to).split(",").map((x) => x.trim()).filter(Boolean) as Language[] } : {}),
            engine: values.local ? "none" : (values.engine as string | undefined),
            model: values.model as string | undefined,
            url: values.url as string | undefined,
            ...(max !== undefined ? { max } : {}),
            ...(values.jobs ? { jobs: Number(values.jobs) } : {}),
          });
          const ok = list.filter((x) => x.result);
          console.log(`\n✓ ${ok.length} of ${list.length} folder(s) have a product.json:`);
          for (const x of list) console.log(`  ${x.result ? "✓" : "✗"} ${x.folder}: ${x.result ? `${x.result.report.chosen.length} clip(s), "${x.theme}"` : x.error}`);
          if (ok.length) console.log(`Make the videos with: opm batch ${arg} --format portrait${values.to ? " --lang all" : ""}`);
          if (ok.length < list.length) process.exitCode = 1;
          return;
        }
        const r = await recapFootage(arg, {
          theme: values.theme as string,
          ...(values.lang ? { language: values.lang as Language } : {}),
          product: values.product as string | undefined,
          force: Boolean(values.force),
          speech: Boolean(values.speech),
          ...(values["no-teaser"] ? { teaser: false } : {}),
          ...(values.voiceover === "on" ? { voiceover: true } : {}),
          ...(values.brand ? { brand: values.brand as string } : {}),
          ...(values.prompts ? { prompts: values.prompts as string } : {}),
          ...(values.to ? { to: String(values.to).split(",").map((x) => x.trim()).filter(Boolean) as Language[] } : {}),
          engine: values.local ? "none" : (values.engine as string | undefined),
          model: values.model as string | undefined,
          url: values.url as string | undefined,
          out: values.out as string | undefined,
          ...(max !== undefined ? { max } : {}),
          ...(values.jobs ? { jobs: Number(values.jobs) } : {}),
        });
        console.log(`✓ ${r.product}: ${r.report.chosen.length} clip(s) from ${r.report.shots.length} shot(s), full-frame opener and closer`);
        if (r.drafted.length) {
          console.log("  drafted by the model (check before posting):");
          for (const d of r.drafted) console.log(`    ${d}`);
        }
        if (r.translated.length) console.log(`  translated (machine, check before posting): ${r.translated.join(", ")}`);
        for (const n of [...r.report.notes, ...r.notes]) console.log(`  note: ${n}`);
        const rel = path.relative(process.cwd(), r.product);
        console.log(`Make the video with: opm make ${rel.startsWith("..") ? r.product : rel} --format portrait${r.translated.length ? " --lang all" : ""}`);
      } catch (e) {
        if (e instanceof FootageError || e instanceof TranslateError) fail(e.message);
        throw e;
      }
      return;
    }
    case "footage": {
      if (!arg) fail("missing <folder> argument: the folder with the footage");
      const layout = (values.layout as string | undefined) ?? "mix";
      if (layout !== "mix" && layout !== "lead") fail(`--layout must be mix or lead, got "${layout}"`);
      if (values.write && !values.product) fail("--write needs --product product.json");
      const max = values.max !== undefined ? Number(values.max) : undefined;
      if (max !== undefined && (!Number.isInteger(max) || max < 1)) fail(`--max must be a whole number of shots, got "${values.max}"`);
      await ensureFfmpeg();
      const { reviewFootage, FootageError } = await import("./footage.ts");
      const { TranslateError } = await import("./translate.ts");
      try {
        const r = await reviewFootage(arg, {
          product: values.product as string | undefined,
          engine: values.local ? "none" : (values.engine as string | undefined),
          ...(values.theme ? { theme: values.theme as string } : {}),
          ...(values.prompts ? { prompts: values.prompts as string } : {}),
          model: values.model as string | undefined,
          url: values.url as string | undefined,
          out: values.out as string | undefined,
          write: Boolean(values.write),
          layout,
          ...(max !== undefined ? { max } : {}),
          ...(values.jobs ? { jobs: Number(values.jobs) } : {}),
        });
        const out = path.resolve((values.out as string | undefined) ?? path.join(arg, "opm-footage"));
        console.log(`✓ ${r.shots.length} shot(s) in ${r.files.length} file(s), ${r.shots.filter((s) => s.rejected).length} set aside, ${r.chosen.length} chosen:`);
        r.chosen.forEach((id, i) => {
          const s = r.shots.find((x) => x.id === id)!;
          console.log(`  ${i + 1}. ${id} ${s.keep.start.toFixed(1)}-${(s.keep.start + s.keep.length).toFixed(1)} s (score ${s.score.toFixed(2)})${s.ai ? `: ${s.ai.description}` : ""}`);
        });
        for (const n of r.notes) console.log(`  note: ${n}`);
        console.log(`Report: ${path.join(out, "footage-report.md")}, contact sheet: ${path.join(out, "footage-sheet.jpg")}`);
        if (values.write && r.chosen.length) console.log(`Make the video with: opm make ${values.product}`);
      } catch (e) {
        if (e instanceof FootageError || e instanceof TranslateError) fail(e.message);
        throw e;
      }
      return;
    }
    case "translate": {
      if (!arg) fail("missing <product.json> argument");
      if (!values.to) fail(`--to is required: one language or a comma list (${LANGUAGES.join(", ")}), or "all"`);
      const { translateProduct, TranslateError } = await import("./translate.ts");
      const to = String(values.to) === "all" ? [...LANGUAGES] : String(values.to).split(",").map((x) => x.trim()).filter(Boolean);
      try {
        const rs = await translateProduct(arg, to as never, {
          engine: values.engine as string | undefined,
          model: values.model as string | undefined,
          url: values.url as string | undefined,
          force: Boolean(values.force),
          dryRun: Boolean(values["dry-run"]),
        });
        for (const r of rs) {
          if (r.skipped) console.log(`= ${r.lang}: ${r.skipped}`);
          else {
            console.log(`✓ ${r.lang}: ${r.count} text(s) translated, marked "machineTranslated" until someone checks them`);
            for (const i of r.issues) console.log(`  check: ${i}`);
            if (values["dry-run"]) console.log(JSON.stringify(r.translation, null, 2));
          }
        }
        if (rs.some((r) => !r.skipped)) console.log(values["dry-run"] ? "(dry run: product.json not changed)" : `Make the videos with: opm make ${arg} --lang ${rs.filter((r) => !r.skipped).map((r) => r.lang).join(",")}`);
      } catch (e) {
        if (e instanceof TranslateError) fail(e.message);
        throw e;
      }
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

function catching<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof OpmError) throw e;
    fail((e as Error).message);
  }
}

function batchOut(folder: string, values: Record<string, unknown>): string {
  return path.resolve((values.out as string | undefined) ?? path.join("opm-out", path.basename(path.resolve(folder))));
}

/** Wait, or stop early on Ctrl+C. Resolves false when stopped. */
function pause(ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const stop = () => {
      clearTimeout(t);
      resolve(false);
    };
    const t = setTimeout(() => {
      process.off("SIGINT", stop);
      resolve(true);
    }, ms);
    process.once("SIGINT", stop);
  });
}

async function shopPull(file: string, values: Record<string, unknown>): Promise<PullResult> {
  let r: PullResult;
  try {
    readShopConfig(file);
    r = await pullShop(file, { offline: Boolean(values.offline), log: console.log });
  } catch (e) {
    fail((e as Error).message);
  }
  const rel = (f: string) => path.join(path.basename(r.outDir), f);
  for (const g of r.general) console.log(`  note: ${g}`);
  for (const f of r.added) console.log(`+ ${rel(f)}  (new)`);
  for (const f of r.updated) console.log(`~ ${rel(f)}  (changed in the store)`);
  for (const f of r.conflicts) console.log(`! ${rel(f)}: product.json was edited by hand, so the store's version is in product.shop.json. Put your own changes in product.edits.json instead; they are applied on every pull`);
  for (const f of r.removed) console.log(`- ${rel(f)}: no longer in the store (or filtered out); folder kept`);
  for (const s2 of r.skipped) console.log(`– ${rel(s2.folder)} skipped: ${s2.reason}`);
  for (const [f, ns] of Object.entries(r.notes)) for (const n of ns) console.log(`  note ${f}: ${n}`);
  console.log(`✓ ${r.added.length} new, ${r.updated.length} changed, ${r.unchanged.length} unchanged in ${r.outDir}`);
  return r;
}

/** opm watch: poll the folder; act once the files have settled. */
async function watch(folder: string, values: Record<string, unknown>) {
  const root = path.resolve(folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) fail(`${root} is not a folder`);
  checkOptions(values);
  const num = (v: unknown, def: number, name: string) => {
    if (v === undefined) return def;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0.2 || n > 3600) fail(`--${name} must be a number of seconds from 0.2 to 3600`);
    return n;
  };
  const interval = num(values.interval, 3, "interval");
  const settle = num(values.settle, 5, "settle");
  const out = batchOut(root, values);
  mkdirSync(out, { recursive: true });
  const opts = { ...values, out, "changed-only": true };
  const state = readWatchState(out);
  const told = new Set<string>();
  console.log(`watching ${root} → ${out}${values.once ? " (once)" : ` every ${interval}s; Ctrl+C to stop`}`);
  let last = new Map<string, string>();
  let done: Map<string, string> | undefined;
  let changedAt = 0;
  let first = true;
  for (;;) {
    const snap = snapshot(root, [out]);
    if (!sameSnapshot(snap, last)) {
      last = snap;
      changedAt = Date.now();
    }
    const quiet = (Date.now() - changedAt) / 1000 >= settle;
    if ((first || quiet || values.once) && (!done || !sameSnapshot(snap, done))) {
      first = false;
      // Spreadsheets dropped into the folder become product folders first.
      for (const t of changedTables(root, state)) {
        clearTableProducts(root, t, state);
        try {
          const file = path.join(root, t);
          const shop = detectShop(readTable(file)[0] ?? []);
          const r = shop ? await importShop(file, { outDir: root, offline: Boolean(values.offline) }) : importTable(file, { outDir: root });
          recordTable(root, t, r.products.map((p) => p.folder), state);
          console.log(`✓ ${t}: ${r.products.length} product(s)${r.skipped.length ? `, ${r.skipped.length} skipped (${r.skipped.map((x) => x.reason).join("; ")})` : ""}`);
        } catch (e) {
          recordTable(root, t, state.tables[t]?.folders ?? [], state);
          console.log(`✗ ${t}: ${(e as Error).message}`);
        }
        writeWatchState(out, state);
      }
      const { ready, waiting } = scanProducts(root);
      for (const w of waiting) {
        if (told.has(w)) continue;
        told.add(w);
        console.log(`… ${w}: photos but no product.json yet (opm init ${path.join(folder, w, "product.json")})`);
      }
      if (ready.length) {
        const stamp = new Date().toLocaleTimeString();
        console.log(`\n[${stamp}] ${ready.length} product folder(s); making what is new or changed`);
        try {
          await batch(root, opts);
          if (!values["generate-only"] && !values.only) packAfter(out, values);
        } catch (e) {
          console.log(`✗ ${(e as Error).message}`);
        }
      } else if (values.once) console.log("no product folders yet");
      done = snapshot(root, [out]);
      last = done;
      if (values.once) return;
      console.log(`waiting for changes in ${root}`);
    }
    if (!(await pause(interval * 1000))) return;
  }
}

function template(sub: string | undefined, args: string[], values: Record<string, unknown>) {
  const o = { global: Boolean(values.global), ref: values.ref as string | undefined, force: Boolean(values.force) };
  switch (sub) {
    case "add": {
      if (!args[0]) fail("missing source: a git URL (https://github.com/team/templates.git), a .zip or a folder");
      const r = catching(() => addTemplate(args[0]!, o));
      console.log(`✓ ${r.name}${r.version ? ` ${r.version}` : ""} → ${r.dir}${r.previous ? (r.changed ? " (updated)" : " (no change)") : ""}`);
      const t = listTemplates(path.dirname(path.dirname(r.dir))).find((x) => x.dir === r.dir) ?? { name: r.name, dir: r.dir, manifest: readManifest(r.dir), scope: "project" as const };
      for (const i of templateItems(t)) console.log(`  "${i.ref}"  ${i.section}`);
      return;
    }
    case "update": {
      const rs = catching(() => updateTemplates(args, o));
      for (const r of rs) console.log(`${r.changed ? "✓ updated" : "= no change"} ${r.name}${r.version ? ` ${r.version}` : ""}${r.previous?.version && r.previous.version !== r.version ? ` (was ${r.previous.version})` : ""}`);
      if (rs.some((r) => r.changed)) console.log("  products that use a changed template are made again by batch --changed-only, watch and shop sync");
      return;
    }
    case "remove": {
      if (!args[0]) fail("missing template name");
      console.log(`✓ removed ${catching(() => removeTemplate(args[0]!, o))}`);
      return;
    }
    case "list":
    case undefined: {
      const ts = listTemplates(process.cwd());
      if (!ts.length) {
        console.log("no templates installed. Add one with: opm template add <git URL, .zip or folder>");
        return;
      }
      for (const t of ts) {
        console.log(`${t.name}${t.manifest.version ? ` ${t.manifest.version}` : ""}  (${t.scope}: ${t.dir})${t.manifest.description ? `\n  ${t.manifest.description}` : ""}`);
        for (const i of templateItems(t)) console.log(`  "${i.ref}"  ${i.section}`);
      }
      return;
    }
    case "check": {
      const dir = path.resolve(args[0] ?? ".");
      const m = catching(() => readManifest(dir));
      const problems = checkFiles(dir, m);
      const t = { name: m.name, dir, manifest: m, scope: "project" as const };
      // Themes and brand kits must also load the way a product will load them.
      for (const i of templateItems(t)) {
        if (problems.some((p) => p.startsWith(`${i.section}.`))) continue;
        if (i.section === "themes" || i.section === "brandKit") {
          const hero = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "examples", "tidewren-bottle", "assets", "hero.png");
          const raw: Record<string, unknown> = { name: "Template check", images: { hero } };
          if (i.section === "themes") raw.theme = i.file;
          else raw.brandKit = i.file;
          const v = validateProduct(raw, dir);
          for (const e of v.errors.filter((x) => !x.path.startsWith("images"))) problems.push(`${i.ref}: ${e.path}: ${e.message}`);
        }
      }
      if (problems.length) {
        process.stderr.write(`✗ ${path.join(dir, MANIFEST)}:\n  ${problems.join("\n  ")}\n`);
        process.exit(1);
      }
      console.log(`✓ ${m.name}${m.version ? ` ${m.version}` : ""}: ${templateItems(t).length} item(s), all files found`);
      return;
    }
    case "new": {
      if (!args[0]) fail("missing <folder> for the new template");
      const name = (values.name as string | undefined) ?? path.basename(path.resolve(args[0])).toLowerCase();
      let from: { file: string; product: Record<string, unknown> } | undefined;
      if (values.from) {
        const f = path.resolve(String(values.from));
        if (!existsSync(f)) fail(`${f} not found`);
        from = { file: f, product: readJson(f) as Record<string, unknown> };
      }
      const r = catching(() => newTemplate(args[0]!, name, from));
      console.log(`✓ template "${name}" in ${r.dir}${r.copied.length ? ` (${r.copied.length} file(s) copied)` : ""}`);
      for (const i of templateItems({ name, dir: r.dir, manifest: r.manifest, scope: "project" })) console.log(`  "${i.ref}"  ${i.section}`);
      console.log(`  share it: put the folder in a git repository; teammates run opm template add <its URL>`);
      return;
    }
    default:
      fail(`opm template add|list|update|remove|check|new`);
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

// Set the exit code instead of calling process.exit(): after a fetch, exiting at once while its
// connections close crashes Node on Windows ("Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)").
main(process.argv.slice(2)).catch((e) => {
  process.stderr.write(`opm: ${e instanceof OpmError ? e.message : (e?.stack ?? String(e))}\n`);
  process.exitCode = 1;
});
