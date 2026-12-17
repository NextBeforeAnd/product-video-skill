// MCP server: lets an AI tool (Claude Desktop, Claude Code, Cursor and others that speak the Model
// Context Protocol) make product videos on this machine. Runs over stdio: `opm mcp`.
// Each tool runs the `opm` command line in a child process, so a long render can be cancelled and a
// failure never takes the server down. Everything stays local: no network service is started.
import { spawn } from "node:child_process";
import { readJson } from "./json.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { LANGUAGES } from "./schema.ts";
import { ENGINE_NAMES } from "./translate.ts";
import { STYLE_IDS } from "./styles.ts";
import { PRESETS } from "./presets.ts";
import { PACK_PLATFORMS, PACK_PLATFORM_IDS } from "./pack.ts";

const here = fileURLToPath(import.meta.url);
const CLI = path.join(path.dirname(here), `cli${path.extname(here)}`);
const VERSION: string = (readJson(path.join(path.dirname(here), "..", "package.json")) as { version: string }).version;

export interface RunResult {
  code: number;
  output: string;
  files: string[];
}

type Progress = (done: number, total: number, message: string) => void;

const OUTPUT_EXT = /\.(mp4|webm|gif|png|jpg|json|md|csv|zip)$/i;

/** Run the opm CLI with arguments; collect its output, the files it reports, and render progress. */
export function runOpm(args: string[], opts: { cwd?: string; signal?: AbortSignal; onProgress?: Progress } = {}): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: opts.cwd ?? process.cwd(),
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const lines: string[] = [];
    let buf = "";
    let step = 0;
    const take = (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      const parts = buf.split(/\r?\n|\r/);
      buf = parts.pop() ?? "";
      for (const line of parts) handle(line);
    };
    const handle = (raw: string) => {
      const line = raw.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").trimEnd();
      if (!line) return;
      const m = /^@hf-progress (\{.*\})$/.exec(line);
      if (m) {
        try {
          const p = JSON.parse(m[1]!) as { done?: number; total?: number; code?: string };
          if (typeof p.done === "number" && typeof p.total === "number") opts.onProgress?.(p.done, p.total, `${p.code ?? "render"} ${p.done}/${p.total}`);
        } catch {
          // not ours
        }
        return;
      }
      // Drop progress bars and the renderer's internal chatter; keep opm's own lines.
      if (/[█░]/.test(line) || /^\[(BrowserManager|non-blocking)\]/.test(line)) return;
      lines.push(line);
      if (/^\[\d+\/\d+\]|^✓/.test(line)) opts.onProgress?.(++step, 0, line);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const abort = () => child.kill();
    opts.signal?.addEventListener("abort", abort, { once: true });
    child.on("close", (code) => {
      if (buf) handle(buf);
      opts.signal?.removeEventListener("abort", abort);
      const files = new Set<string>();
      for (const l of lines) {
        for (const tok of l.split(/\s+/)) {
          const t = tok.replace(/[,;:)]+$/, "");
          if (path.isAbsolute(t) && OUTPUT_EXT.test(t) && existsSync(t)) files.add(t);
        }
      }
      resolve({ code: code ?? 1, output: lines.join("\n"), files: [...files] });
    });
    child.on("error", (e) => resolve({ code: 1, output: String(e), files: [] }));
  });
}

// ---- shared option shapes -------------------------------------------------------------------

const abs = (p: string) => path.resolve(p);

const productArg = z.string().describe("Path to product.json. Use an absolute path; image paths inside it are relative to its folder.");
const projectArg = z.string().describe("Path to a generated project folder (one format), e.g. <out>/portrait.");

const genShape = {
  out: z.string().optional().describe("Output folder (default: opm-out/<product folder> next to where the server runs). Absolute path recommended."),
  format: z.string().optional().describe("landscape (16:9), portrait (9:16), square (1:1), feed (4:5), both, all, or a comma list"),
  preset: z.enum(Object.keys(PRESETS) as [string, ...string[]]).optional().describe("Pick formats by destination: " + Object.entries(PRESETS).map(([k, p]) => `${k} (${p.note})`).join("; ")),
  duration: z.number().int().min(8).max(120).optional().describe("Target length in seconds"),
  style: z.enum(STYLE_IDS as unknown as [string, ...string[]]).optional(),
  shots: z.string().optional().describe("Comma list of shots in order, e.g. intro,clips,gallery,features,outro"),
  lang: z.string().optional().describe(`Languages from the product's translations: one code, a comma list, or "all". Codes: ${LANGUAGES.join(", ")}`),
  versions: z.string().optional().describe('Versions from the product\'s "versions": "all" (default: main plus every version), "main", or a comma list of names'),
  force: z.boolean().optional().describe("Overwrite an existing output folder"),
  voiceover: z.enum(["on", "off"]).optional().describe('Narration read from the copy, with subtitles timed to the voice and the music turned down under it. "on" also works when product.json has no "voiceover"; "off" leaves it out'),
  voice: z.string().optional().describe('Voice for the narration: a local voice model ("kokoro", "kokoro:5", "piper-de"; see list_voices) or a system voice name. Turns the voiceover on'),
  soundtrack: z.enum(["on", "off", "upbeat", "calm", "bold", "elegant"]).optional().describe('Music made for the video when product.json has no music file (on by default, in the mood of the style): "off" for none, or a mood'),
  sfx: z.enum(["on", "off"]).optional().describe("Soft whooshes at the scene changes (on by default)"),
  captions: z.boolean().optional().describe("Big word-by-word captions of the voiceover burned into the picture (needs the voiceover)"),
  cutout: z.boolean().optional().describe("Cut the product out of photos that have no plain background (needs the cut-out add-on: opm setup cutout; without it the photos are used as they are)"),
};

const renderShape = {
  quality: z.enum(["draft", "standard", "high"]).optional(),
  fps: z.union([z.literal(24), z.literal(25), z.literal(30), z.literal(50), z.literal(60)]).optional(),
  resolution: z.enum(["1080p", "1440p", "4k"]).optional().describe("1440p and 4k: 16:9 2560x1440 / 3840x2160, 9:16 1440x2560 / 2160x3840, 1:1 1440 / 2160, 4:5 1440x1800 / 2160x2700"),
  export: z.array(z.enum(["gif", "webm"])).optional().describe("Extra files next to each MP4"),
  skip_qc: z.boolean().optional().describe("Skip the check after rendering (black or frozen frames, loudness, platform length limits)"),
};

function genArgs(a: Record<string, unknown>): string[] {
  const out: string[] = [];
  const s = (flag: string, v: unknown) => {
    if (v !== undefined && v !== null && v !== "") out.push(flag, String(v));
  };
  s("--out", a.out === undefined ? undefined : abs(String(a.out)));
  s("--format", a.format);
  s("--preset", a.preset);
  s("--duration", a.duration);
  s("--style", a.style);
  s("--shots", a.shots);
  s("--lang", a.lang);
  s("--versions", a.versions);
  s("--quality", a.quality);
  s("--fps", a.fps);
  s("--resolution", a.resolution);
  if (Array.isArray(a.export) && a.export.length) s("--export", a.export.join(","));
  s("--voiceover", a.voiceover);
  s("--voice", a.voice);
  s("--soundtrack", a.soundtrack);
  s("--sfx", a.sfx);
  if (a.captions) out.push("--captions");
  if (a.cutout) out.push("--cutout");
  if (a.force) out.push("--force");
  if (a.skip_qc) out.push("--skip-qc");
  return out;
}

function textResult(r: RunResult, extra = "") {
  const files = r.files.length ? `\n\nFiles:\n${r.files.map((f) => `- ${f}`).join("\n")}` : "";
  return {
    content: [{ type: "text" as const, text: `${r.output || (r.code === 0 ? "done" : "failed")}${files}${extra}` }],
    isError: r.code !== 0,
  };
}

// ---- server -------------------------------------------------------------------------------

export function createServer(): McpServer {
  const server = new McpServer(
    { name: "open-product-motion", version: VERSION },
    {
      instructions:
        "Make product videos locally from a product.json (name, tagline, photos, features, specs, brand colors, call to action). " +
        "Typical flow: write_product (or init_product and edit the file) -> validate_product -> make_video with only='preview' to look at the contact sheet -> make_video to render MP4s. " +
        "Use only facts the user gave; do not invent specs, prices, certifications or claims. Rendering takes one to several minutes per format.",
    },
  );

  // Send MCP progress notifications when the client asked for them, so long renders do not time out.
  const progressFor = (extra: { _meta?: { progressToken?: string | number }; sendNotification: (n: any) => Promise<void> }): Progress | undefined => {
    const token = extra._meta?.progressToken;
    if (token === undefined) return undefined;
    let n = 0;
    let last = 0;
    return (done, total, message) => {
      const now = Date.now();
      if (total > 0 && done < total && now - last < 1000) return; // at most one per second while rendering
      last = now;
      n++;
      void extra
        .sendNotification({ method: "notifications/progress", params: { progressToken: token, progress: n, message } })
        .catch(() => {});
    };
  };

  server.registerTool(
    "init_product",
    {
      title: "Write a starter product.json",
      description: "Write a starter product.json to fill in. Put the product photos next to it.",
      inputSchema: { path: z.string().describe("Where to write product.json (absolute path)"), force: z.boolean().optional() },
    },
    async (a, extra) => textResult(await runOpm(["init", abs(a.path), ...(a.force ? ["--force"] : [])], { signal: extra.signal })),
  );

  server.registerTool(
    "write_product",
    {
      title: "Save product data as product.json",
      description:
        "Save a product object as JSON in a folder, then validate it. Image, video, font and music paths in it are relative to that folder. " +
        "See schema/product.schema.json in the package for every field. Refuses to overwrite unless force is true.",
      inputSchema: {
        folder: z.string().describe("Folder that holds the product's photos (absolute path)"),
        product: z.record(z.string(), z.unknown()).describe("The product data"),
        filename: z.string().regex(/^[^\\/]+\.json$/).optional().describe("File name, default product.json"),
        force: z.boolean().optional(),
      },
    },
    async (a, extra) => {
      const dir = abs(a.folder);
      const file = path.join(dir, a.filename ?? "product.json");
      if (existsSync(file) && !a.force) {
        return { content: [{ type: "text" as const, text: `${file} exists. Pass force: true to overwrite it.` }], isError: true };
      }
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, JSON.stringify(a.product, null, 2) + "\n");
      const r = await runOpm(["validate", file], { signal: extra.signal });
      return textResult(r, `\n\nSaved ${file}`);
    },
  );

  server.registerTool(
    "validate_product",
    {
      title: "Check a product.json",
      description: "Check product.json and every file it names. Lists which shots have data and what is missing.",
      inputSchema: { product: productArg, lang: genShape.lang },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => textResult(await runOpm(["validate", abs(a.product), ...(a.lang ? ["--lang", a.lang] : [])], { signal: extra.signal })),
  );

  server.registerTool(
    "list_shots",
    {
      title: "List shots",
      description: "List the scene types (shots), their default length and what data each needs; with a product, which ones it can fill.",
      inputSchema: { product: productArg.optional() },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => textResult(await runOpm(["shots", ...(a.product ? [abs(a.product)] : [])], { signal: extra.signal })),
  );

  server.registerTool(
    "make_video",
    {
      title: "Make product video",
      description:
        "Validate, generate, check the layout and render MP4s (plus a cover PNG each) in one step. " +
        "only='preview' skips the render and writes still frames and a contact sheet in seconds; only='cover' writes cover images only.",
      inputSchema: {
        product: productArg,
        ...genShape,
        ...renderShape,
        only: z.enum(["cover", "preview"]).optional(),
        skip_check: z.boolean().optional().describe("Skip the layout check (not recommended)"),
      },
    },
    async (a, extra) => {
      const args = ["make", abs(a.product), ...genArgs(a)];
      if (a.only) args.push("--only", a.only);
      if (a.skip_check) args.push("--skip-check");
      return textResult(await runOpm(args, { signal: extra.signal, onProgress: progressFor(extra) }));
    },
  );

  server.registerTool(
    "generate_project",
    {
      title: "Generate editable project",
      description: "Write editable HyperFrames project folder(s) without rendering. Several formats write <out>/<format> each.",
      inputSchema: { product: productArg, ...genShape },
    },
    async (a, extra) => textResult(await runOpm(["generate", abs(a.product), ...genArgs(a)], { signal: extra.signal })),
  );

  server.registerTool(
    "check_project",
    {
      title: "Check layout",
      description: "Check a generated project for text overflow, the 9:16 safe area and contrast. Errors mean the video should not be rendered as is.",
      inputSchema: { project: projectArg },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => textResult(await runOpm(["check", abs(a.project)], { signal: extra.signal })),
  );

  server.registerTool(
    "preview_project",
    {
      title: "Preview frames",
      description: "Still frame of every scene plus contact sheet(s), in seconds, without rendering. Returns the contact sheet images.",
      inputSchema: { project: projectArg, out: z.string().optional() },
    },
    async (a, extra) => {
      const r = await runOpm(["preview", abs(a.project), ...(a.out ? ["--out", abs(a.out)] : [])], { signal: extra.signal });
      const sheets = r.files.filter((f) => /contact-sheet[^/\\]*\.jpg$/.test(f));
      const res = textResult(r);
      return {
        ...res,
        content: [
          ...res.content,
          ...sheets.map((f) => ({ type: "image" as const, data: readFileSync(f).toString("base64"), mimeType: "image/jpeg" })),
        ],
      };
    },
  );

  server.registerTool(
    "render_project",
    {
      title: "Render project",
      description: "Render a generated (and possibly hand-edited) project folder to MP4, with a cover PNG.",
      inputSchema: { project: projectArg, output: z.string().optional().describe("MP4 path (default <project>.mp4)"), ...renderShape },
    },
    async (a, extra) => {
      const args = ["render", abs(a.project), ...genArgs(a)];
      if (a.output) args.push("--output", abs(a.output));
      return textResult(await runOpm(args, { signal: extra.signal, onProgress: progressFor(extra) }));
    },
  );

  server.registerTool(
    "cover_image",
    {
      title: "Cover image",
      description: "Write a cover PNG from a project without rendering.",
      inputSchema: { project: projectArg, output: z.string().optional(), at: z.number().min(0).optional().describe("Seconds into the video") },
    },
    async (a, extra) => {
      const args = ["cover", abs(a.project)];
      if (a.output) args.push("--output", abs(a.output));
      if (a.at !== undefined) args.push("--at", String(a.at));
      return textResult(await runOpm(args, { signal: extra.signal }));
    },
  );

  server.registerTool(
    "import_products",
    {
      title: "Import a product table",
      description:
        "Turn a product table (.csv, .tsv, .xlsx; one product per row) or a Shopify or WooCommerce product export into one folder per product with a product.json. " +
        "Shop photos are downloaded unless offline is true.",
      inputSchema: {
        table: z.string(),
        out: z.string().optional(),
        brand: z.string().optional().describe("brand.json shared by every product"),
        offline: z.boolean().optional(),
        force: z.boolean().optional(),
      },
    },
    async (a, extra) => {
      const args = ["import", abs(a.table)];
      if (a.out) args.push("--out", abs(a.out));
      if (a.brand) args.push("--brand", abs(a.brand));
      if (a.offline) args.push("--offline");
      if (a.force) args.push("--force");
      return textResult(await runOpm(args, { signal: extra.signal }));
    },
  );

  server.registerTool(
    "batch_render",
    {
      title: "Render a folder of products",
      description:
        "Make videos for every <folder>/*/product.json. Keeps going after a failure and writes batch-report.json and batch-report.md. " +
        "retry_failed runs only the products that failed in the previous report.",
      inputSchema: {
        folder: z.string(),
        ...genShape,
        ...renderShape,
        jobs: z.number().int().min(1).max(16).optional().describe("Products rendered at the same time"),
        retry_failed: z.boolean().optional(),
        changed_only: z.boolean().optional().describe("Skip products whose files and options did not change since the last batch in this output folder"),
        generate_only: z.boolean().optional(),
        pack: z.array(z.enum(PACK_PLATFORM_IDS as [string, ...string[]])).optional().describe("After rendering, also write the distribution pack for these platforms"),
      },
    },
    async (a, extra) => {
      const args = ["batch", abs(a.folder), ...genArgs(a)];
      if (a.jobs) args.push("--jobs", String(a.jobs));
      if (a.retry_failed) args.push("--retry-failed");
      if (a.changed_only) args.push("--changed-only");
      if (a.generate_only) args.push("--generate-only");
      if (a.pack?.length) args.push("--pack", a.pack.join(","));
      return textResult(await runOpm(args, { signal: extra.signal, onProgress: progressFor(extra) }));
    },
  );

  server.registerTool(
    "distribution_pack",
    {
      title: "Sort videos into upload folders per platform",
      description:
        "From an output folder of make_video or batch_render: one folder per platform with the video in the format it takes, a cover at its size, " +
        "a caption (and title) cut to its limits, subtitles where it takes a subtitle file, upload.json, and uploads.csv per platform. Nothing is uploaded.",
      inputSchema: {
        folder: z.string().describe("Output folder with rendered MP4s"),
        platforms: z.array(z.enum(PACK_PLATFORM_IDS as [string, ...string[]])).optional().describe("Default: every platform a rendered format fits. " + PACK_PLATFORM_IDS.map((id) => `${id} (${PACK_PLATFORMS[id]!.label})`).join(", ")),
        zip: z.boolean().optional().describe("Also write one .zip per platform"),
      },
    },
    async (a, extra) => textResult(await runOpm(["pack", abs(a.folder), ...(a.platforms?.length ? ["--platforms", a.platforms.join(",")] : []), ...(a.zip ? ["--zip"] : [])], { signal: extra.signal })),
  );

  server.registerTool(
    "shop_pull",
    {
      title: "Pull products from a Shopify or WooCommerce store",
      description:
        "Bring product folders up to date with a store, from a shop config file ({\"platform\": \"shopify\", \"store\": \"your-store.myshopify.com\", \"out\": \"products\"}). " +
        "Only products that changed in the store are written again; then batch_render with changed_only makes their videos. Credentials must be set in the server's environment " +
        "(SHOPIFY_ACCESS_TOKEN, or WOOCOMMERCE_CONSUMER_KEY and WOOCOMMERCE_CONSUMER_SECRET); never put them in a file.",
      inputSchema: { config: z.string().describe("Path of the shop config JSON"), offline: z.boolean().optional() },
    },
    async (a, extra) => textResult(await runOpm(["shop", "pull", abs(a.config), ...(a.offline ? ["--offline"] : [])], { signal: extra.signal })),
  );

  server.registerTool(
    "translate_product",
    {
      title: "Translate a product's text with a language model",
      description:
        "Write the product's text in other languages into product.json \"translations\", with Claude (credentials from `ant auth login` or ANTHROPIC_API_KEY in the server's environment) " +
        "or an OpenAI-compatible endpoint (url and model; key in OPM_LLM_API_KEY or OPENAI_API_KEY). Each translation is marked \"machineTranslated\" until a person checks it, " +
        "and numbers that differ from the original are listed. Languages already translated are kept unless force. Then make_video with lang.",
      inputSchema: {
        product: z.string().describe("Path of product.json"),
        to: z.string().describe(`One language, a comma list, or "all": ${LANGUAGES.join(", ")}`),
        model: z.string().optional().describe('Model name (default: claude-opus-5-5 with Claude)'),
        engine: z.enum(ENGINE_NAMES).optional().describe("anthropic (Claude), openai (with url and model), doubao (ARK_API_KEY), grok (XAI_API_KEY), gemini (GEMINI_API_KEY), qwen (DASHSCOPE_API_KEY)"),
        url: z.string().optional().describe("OpenAI-compatible chat completions URL (turns on engine openai)"),
        force: z.boolean().optional(),
      },
    },
    async (a, extra) =>
      textResult(
        await runOpm(
          ["translate", abs(a.product), "--to", a.to, ...(a.model ? ["--model", a.model] : []), ...(a.engine ? ["--engine", a.engine] : []), ...(a.url ? ["--url", a.url] : []), ...(a.force ? ["--force"] : [])],
          { signal: extra.signal },
        ),
      ),
  );

  server.registerTool(
    "review_footage",
    {
      title: "Review and choose video footage",
      description:
        "Look through a folder of video footage (for example clips from an AI video generator): split it into shots, check each picture (soft, dark, washed out, still, sudden jumps), " +
        "have a vision model look at three still frames per shot (what it shows, which selling point it fits, flaws such as warped hands or garbled text, the part worth keeping), and choose the best shots. " +
        "Writes footage-report.md, footage-report.json and footage-sheet.jpg to <folder>/opm-footage. With write and product, puts the chosen shots into product.json \"clips\" with start and length " +
        "(layout lead also sets shots to opener, footage, closer); then make_video. engine none uses the picture checks only and sends nothing.",
      inputSchema: {
        folder: z.string().describe("Folder with the video files"),
        product: z.string().optional().describe("product.json: its name and selling points guide the review; needed for write"),
        write: z.boolean().optional(),
        layout: z.enum(["mix", "lead"]).optional().describe("mix keeps the product's shots; lead makes the video opener, footage, closer"),
        max: z.number().int().min(1).max(8).optional().describe("Most shots to choose (default 6)"),
        engine: z.enum([...ENGINE_NAMES, "none"]).optional().describe("anthropic (Claude), openai (with url and model), doubao, grok, gemini, qwen, or none for the picture checks only"),
        model: z.string().optional(),
        url: z.string().optional().describe("OpenAI-compatible chat completions URL (turns on engine openai)"),
        theme: z.string().optional().describe("One sentence on what the video is about; the model checks each shot shows that subject"),
      },
    },
    async (a, extra) =>
      textResult(
        await runOpm(
          [
            "footage", abs(a.folder),
            ...(a.theme ? ["--theme", a.theme] : []),
            ...(a.product ? ["--product", abs(a.product)] : []),
            ...(a.write ? ["--write"] : []),
            ...(a.layout ? ["--layout", a.layout] : []),
            ...(a.max ? ["--max", String(a.max)] : []),
            ...(a.engine ? ["--engine", a.engine] : []),
            ...(a.model ? ["--model", a.model] : []),
            ...(a.url ? ["--url", a.url] : []),
          ],
          { signal: extra.signal },
        ),
      ),
  );

  server.registerTool(
    "recap_footage",
    {
      title: "Make a video from footage and one sentence",
      description:
        "A folder of footage (an event, a trade show, a factory visit, AI-generated clips) and one sentence on what the video is about in, product.json out: " +
        "the footage review with the theme as the subject, shaky and off-topic shots set aside, the best shots as clips, a still of the best one as the opener's picture, " +
        "full-frame opener and closer, and with a model a drafted title, line, caption per shot and closing line (from the theme and what the shots show, no other facts). " +
        "Show the user the drafted text to check, then make_video with the product.json. speech adds subtitles of what is said in the clips (needs opm setup speech). engine none sends nothing.",
      inputSchema: {
        folder: z.string().describe("Folder with the video files"),
        theme: z.string().describe('One sentence, e.g. "Highlights from our booth at the robotics expo"'),
        language: z.enum(LANGUAGES).optional().describe("Language of the title and captions (default: the theme's)"),
        product: z.string().optional().describe("Where to write product.json (default <folder>/product.json)"),
        force: z.boolean().optional().describe("Replace an existing product.json (a backup is kept)"),
        speech: z.boolean().optional().describe("Subtitles of what is said in the clips, read on this computer"),
        max: z.number().int().min(1).max(8).optional().describe("Most shots to use (default 6)"),
        engine: z.enum([...ENGINE_NAMES, "none"]).optional().describe("anthropic (Claude), openai (with url and model), doubao, grok, gemini, qwen, or none"),
        model: z.string().optional(),
        url: z.string().optional(),
      },
    },
    async (a, extra) =>
      textResult(
        await runOpm(
          [
            "recap", abs(a.folder), "--theme", a.theme,
            ...(a.language ? ["--lang", a.language] : []),
            ...(a.product ? ["--product", abs(a.product)] : []),
            ...(a.force ? ["--force"] : []),
            ...(a.speech ? ["--speech"] : []),
            ...(a.max ? ["--max", String(a.max)] : []),
            ...(a.engine ? ["--engine", a.engine] : []),
            ...(a.model ? ["--model", a.model] : []),
            ...(a.url ? ["--url", a.url] : []),
          ],
          { signal: extra.signal },
        ),
      ),
  );

  server.registerTool(
    "list_templates",
    {
      title: "List team templates",
      description: "Team templates installed for a folder (./opm-templates up the tree and ~/.opm/templates): their themes, scenes, bumpers, music and brand kit, as the \"@name/item\" references product.json can use.",
      inputSchema: { folder: z.string().describe("A product folder or project folder") },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => textResult(await runOpm(["template", "list"], { signal: extra.signal, cwd: abs(a.folder) })),
  );

  server.registerTool(
    "check_video",
    {
      title: "Check a rendered video",
      description:
        "Check finished MP4s for black or frozen stretches, a flat first frame, loudness and true peak, and the length and size limits of the platforms in preset. " +
        "make_video and batch_render already run this after each render.",
      inputSchema: {
        videos: z.array(z.string()).min(1).describe("MP4 paths"),
        preset: z.string().optional().describe("Platforms to check limits for, a comma list of presets, e.g. tiktok,instagram"),
      },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => {
      const args = ["qc", ...a.videos.map((v) => abs(v))];
      if (a.preset) args.push("--preset", a.preset);
      return textResult(await runOpm(args, { signal: extra.signal }));
    },
  );

  server.registerTool(
    "review_page",
    {
      title: "Write a review page",
      description:
        "Write opm-view.html into an output folder: a read-only page with every video, its cover, scene timeline, preview frames, " +
        "GIF/WebM exports, subtitles, post text and the batch report, and side-by-side playback of 2-4 videos to compare versions. The user opens the file in a browser; nothing on it changes a file.",
      inputSchema: { folder: z.string().describe("Output folder, e.g. the --out of make or batch") },
    },
    async (a, extra) => textResult(await runOpm(["view", abs(a.folder), "--no-serve"], { signal: extra.signal })),
  );

  server.registerTool(
    "list_voices",
    {
      title: "List voices",
      description: "Voices this computer can narrate with (system voices and installed local voice models), which one each language would use, and the optional add-ons that are installed (voice, cut-out). Install add-ons with the CLI: opm setup voice kokoro, opm setup cutout.",
      inputSchema: { lang: z.string().optional().describe(`Only this language: ${LANGUAGES.join(", ")}`) },
      annotations: { readOnlyHint: true },
    },
    async (a, extra) => {
      const voices = await runOpm(["voice", "list", ...(a.lang ? ["--lang", a.lang] : [])], { signal: extra.signal });
      const setup = await runOpm(["setup", "list"], { signal: extra.signal });
      return textResult({ ...voices, output: `${voices.output}\n\n${setup.output}` } as typeof voices);
    },
  );

  server.registerTool(
    "cutout_photos",
    {
      title: "Cut out product photos",
      description: "Remove the background of product photos on this computer (local AI model, add-on installed with: opm setup cutout). Writes <name>-cutout.png (transparent, cropped to the product) next to each photo or into out.",
      inputSchema: { photos: z.array(z.string()).min(1).describe("Absolute paths of the photos"), out: z.string().optional(), model: z.enum(["isnet", "birefnet", "u2netp"]).optional() },
    },
    async (a, extra) => textResult(await runOpm(["cutout", ...a.photos.map(abs), ...(a.out ? ["--out", abs(a.out)] : []), ...(a.model ? ["--model", a.model] : [])], { signal: extra.signal })),
  );

  server.registerTool(
    "doctor",
    {
      title: "Check this machine",
      description: "Check that Node.js, FFmpeg and Chrome are ready for rendering.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async (_a, extra) => textResult(await runOpm(["doctor"], { signal: extra.signal })),
  );

  return server;
}

export async function startServer(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
