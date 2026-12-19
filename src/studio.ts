import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, validateProduct } from "./schema.ts";
import { generateProject, OpmError } from "./project.ts";
import { FORMATS, type Format } from "./template.ts";
import { SHOTS } from "./shots.ts";
import { hfEnv, hyperframesBin } from "./render.ts";
import { readJson } from "./json.ts";

/**
 * opm studio: a page on this computer to edit product.json by hand (text, photos, scene order),
 * with the video playing next to it. Edits are previewed from memory; Save writes product.json.
 * The page is served on 127.0.0.1 only, answers only to its own host name, and every change needs
 * the session token that is printed in the page, so another web site can't write to your files.
 */

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
};
const UPLOAD_EXT: readonly string[] = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS];
const MAX_UPLOAD = 500 * 1024 * 1024;
const MAX_JSON = 4 * 1024 * 1024;

export interface StudioOptions {
  port?: number;
  format?: Format;
  log?: (s: string) => void;
  /** Leave out the HyperFrames player (tests). */
  noPlayer?: boolean;
}

export interface Studio {
  url: string;
  token: string;
  previewDir: string;
  close(): Promise<void>;
}

interface PreviewResult {
  ok: boolean;
  version?: number;
  errors?: { path: string; message: string }[];
  warnings?: { path: string; message: string }[];
  notes?: string[];
  shots?: string[];
  duration?: number;
  format?: Format;
  player?: boolean;
}

/** A file name safe to keep in assets/: letters, digits, dot, dash and underscore. */
export function safeName(name: string): string {
  const ext = path.extname(name).toLowerCase();
  const stem = path.basename(name, path.extname(name)).normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 60);
  return `${stem || "file"}${ext}`;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      const p = typeof a === "object" && a ? a.port : 0;
      s.close(() => resolve(p));
    });
  });
}

function body(req: http.IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > max) {
        reject(new OpmError(`too large (over ${Math.round(max / 1024 / 1024)} MB)`));
        req.destroy();
        return;
      }
      parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}

function send(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": TYPES[".json"]!, "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

export async function startStudio(productFile: string, opts: StudioOptions = {}): Promise<Studio> {
  const file = path.resolve(productFile);
  if (!existsSync(file)) throw new OpmError(`${productFile} not found`);
  const root = realpathSync(path.dirname(file));
  const log = opts.log ?? (() => {});
  const token = randomBytes(18).toString("hex");
  const previewDir = path.join(tmpdir(), `opm-studio-${createHash("sha1").update(file).digest("hex").slice(0, 10)}`);
  let format: Format = opts.format ?? "landscape";
  let version = 0;
  let queue: Promise<unknown> = Promise.resolve();
  let player: { child: ChildProcess; port: number } | undefined;
  let render: { running: boolean; log: string[]; file?: string; ok?: boolean; child?: ChildProcess } = { running: false, log: [] };
  let last: PreviewResult | undefined;
  let backedUp = false;

  const startPlayer = async () => {
    if (player || opts.noPlayer) return;
    const port = await freePort();
    const child = spawn(process.execPath, [hyperframesBin(), "play", previewDir, "--port", String(port), "--no-open"], { env: hfEnv(), stdio: ["ignore", "pipe", "pipe"] });
    child.stdout?.resume();
    child.stderr?.resume();
    child.once("exit", () => { if (player?.child === child) player = undefined; });
    player = { child, port };
    for (let i = 0; i < 120; i++) {
      const up = await new Promise<boolean>((r) => {
        const q = http.get({ host: "127.0.0.1", port, path: "/" }, (res) => { res.resume(); r(res.statusCode === 200); });
        q.on("error", () => r(false));
      });
      if (up) return;
      if (child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    log("  the HyperFrames player did not start; edits are still checked and saved");
  };

  /** Check the product as edited and build the preview project from it, one at a time. */
  const preview = (raw: unknown, fmt: Format): Promise<PreviewResult> => {
    const run = async (): Promise<PreviewResult> => {
      const v = validateProduct(raw, root);
      if (!v.product || v.errors.length) return { ok: false, errors: v.errors, warnings: v.warnings };
      try {
        const g = generateProject(v.product, { outDir: previewDir, format: fmt, force: true });
        format = fmt;
        version++;
        await startPlayer();
        last = { ok: true, version, warnings: v.warnings, notes: g.notes, shots: g.shots, duration: g.duration, format: fmt, player: !!player };
        return last;
      } catch (e) {
        return { ok: false, errors: [{ path: "$", message: (e as Error).message }], warnings: v.warnings };
      }
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  };

  const save = (raw: unknown): PreviewResult & { saved?: boolean } => {
    const v = validateProduct(raw, root);
    if (!v.product || v.errors.length) return { ok: false, errors: v.errors, warnings: v.warnings };
    if (!backedUp) {
      copyFileSync(file, `${file}.studio-backup`);
      backedUp = true;
    }
    writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
    return { ok: true, saved: true, warnings: v.warnings };
  };

  const upload = async (req: http.IncomingMessage, name: string): Promise<string> => {
    const clean = safeName(name);
    const ext = path.extname(clean);
    if (!UPLOAD_EXT.includes(ext)) throw new OpmError(`${ext || "this file"} is not a photo or video opm can use (${UPLOAD_EXT.join(", ")})`);
    const data = await body(req, MAX_UPLOAD);
    const dir = path.join(root, "assets");
    mkdirSync(dir, { recursive: true });
    let target = path.join(dir, clean);
    for (let n = 2; existsSync(target); n++) {
      if (readFileSync(target).equals(data)) break;
      target = path.join(dir, `${path.basename(clean, ext)}-${n}${ext}`);
    }
    if (!existsSync(target)) writeFileSync(target, data);
    return path.relative(root, target).split(path.sep).join("/");
  };

  const startRender = (fmt: Format) => {
    if (render.running) throw new OpmError("a render is already running");
    const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), "cli.js");
    const args = [cli, "make", file, "--format", fmt];
    const child = spawn(process.execPath, args, { cwd: root, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    render = { running: true, log: [], child };
    const add = (b: Buffer) => {
      for (const line of b.toString("utf8").split(/\r?\n|\r/)) {
        if (!line.trim() || line.startsWith("@hf-")) continue;
        render.log.push(line);
        const m = /^✓ (.+\.mp4)\s/.exec(line.trim());
        if (m) render.file = m[1];
      }
      if (render.log.length > 200) render.log.splice(0, render.log.length - 200);
    };
    child.stdout?.on("data", add);
    child.stderr?.on("data", add);
    child.once("exit", (code) => {
      render.running = false;
      render.ok = code === 0;
      render.child = undefined;
    });
  };

  const inside = (f: string) => {
    try {
      const real = realpathSync(f);
      return real.startsWith(root + path.sep) && statSync(real).isFile();
    } catch {
      return false;
    }
  };

  const proxy = (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (!player) return void res.writeHead(404).end();
    const headers = { ...req.headers, host: `127.0.0.1:${player.port}` };
    const q = http.request({ host: "127.0.0.1", port: player.port, path: req.url, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    q.on("error", () => res.writeHead(502).end());
    req.pipe(q);
  };

  let hosts: string[] = [];
  const server = http.createServer(async (req, res) => {
    // Another site that points its own name at 127.0.0.1 gets nothing.
    if (!hosts.includes(String(req.headers.host ?? ""))) return void res.writeHead(421).end();
    let url: URL;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
    } catch {
      return void res.writeHead(400).end();
    }
    const p = url.pathname;
    try {
      if (req.method === "POST") {
        if (req.headers["x-opm-token"] !== token) return send(res, 403, { error: "this page is out of date: reload it" });
        if (p === "/api/preview") {
          const { raw, format: f } = JSON.parse((await body(req, MAX_JSON)).toString("utf8")) as { raw: unknown; format?: string };
          const fmt = (f && f in FORMATS ? f : format) as Format;
          return send(res, 200, await preview(raw, fmt));
        }
        if (p === "/api/save") {
          const { raw } = JSON.parse((await body(req, MAX_JSON)).toString("utf8")) as { raw: unknown };
          return send(res, 200, save(raw));
        }
        if (p === "/api/upload") return send(res, 200, { path: await upload(req, url.searchParams.get("name") ?? "file") });
        if (p === "/api/recap" || p === "/api/shotlist") {
          const a = JSON.parse((await body(req, MAX_JSON)).toString("utf8")) as { folder?: string; theme?: string; speech?: boolean; local?: boolean };
          const folder = path.resolve(root, a.folder || "footage");
          const within = (d: string): boolean => {
            try {
              const real = realpathSync(d);
              return real === root || real.startsWith(root + path.sep);
            } catch {
              return d !== path.dirname(d) && within(path.dirname(d));
            }
          };
          if (!within(folder) || !(folder === root || folder.startsWith(root + path.sep))) return send(res, 400, { error: "the footage folder must be inside the product's folder" });
          if (!a.theme?.trim()) return send(res, 400, { error: "write one sentence on what the video is about" });
          const lines: string[] = [];
          try {
            if (p === "/api/shotlist") {
              const { shotlist } = await import("./shotlist.ts");
              const r = await shotlist({ theme: a.theme, out: folder, ...(a.local ? { engine: "none" } : {}) });
              return send(res, 200, { ok: true, notes: [...r.notes, `${path.relative(root, r.files[0]!)} and prompts.csv written`], shots: r.shots });
            }
            if (!existsSync(folder)) return send(res, 400, { error: `${path.relative(root, folder) || "."}: no such folder next to product.json` });
            const { recapFootage } = await import("./recap.ts");
            const r = await recapFootage(folder, { theme: a.theme, product: file, force: true, speech: Boolean(a.speech), ...(a.local ? { engine: "none" } : {}), out: path.join(folder, "opm-footage"), log: (x) => lines.push(x) });
            return send(res, 200, { ok: true, raw: readJson(file), drafted: r.drafted, notes: [...r.report.notes, ...r.notes] });
          } catch (e) {
            const { FootageError } = await import("./footage.ts");
            if (e instanceof FootageError || (e as Error).name === "TranslateError" || e instanceof Error) return send(res, 200, { ok: false, error: (e as Error).message, log: lines.slice(-20) });
            throw e;
          }
        }
        if (p === "/api/framing") {
          const { clip } = JSON.parse((await body(req, MAX_JSON)).toString("utf8")) as { clip?: { src?: unknown } };
          const src = typeof clip?.src === "string" ? path.resolve(root, clip.src) : "";
          if (!src || !inside(src)) return send(res, 400, { error: "the clip must be a video file next to product.json" });
          const { framingPreview } = await import("./framingpreview.ts");
          return send(res, 200, framingPreview(src, clip as never));
        }
        if (p === "/api/render") {
          const { format: f } = JSON.parse((await body(req, MAX_JSON)).toString("utf8")) as { format?: string };
          startRender((f && f in FORMATS ? f : format) as Format);
          return send(res, 200, { running: true });
        }
        return void res.writeHead(404).end();
      }
      if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405, { Allow: "GET, HEAD, POST" }).end();
      if (p === "/") {
        res.writeHead(200, { "Content-Type": TYPES[".html"]!, "Cache-Control": "no-store" });
        return void res.end(studioHtml(token));
      }
      if (p === "/api/state") {
        return send(res, 200, {
          file: path.relative(process.cwd(), file) || file,
          raw: readJson(file),
          format,
          formats: Object.entries(FORMATS).map(([id, f]) => ({ id, label: f.label, width: f.width, height: f.height })),
          shots: Object.values(SHOTS).map((s) => ({ id: s.id, title: s.title, needs: s.needs })),
          preview: last ?? null,
        });
      }
      if (p === "/api/render") return send(res, 200, { running: render.running, ok: render.ok, file: render.file && path.relative(root, path.resolve(root, render.file)).split(path.sep).join("/"), log: render.log.slice(-40) });
      if (p.startsWith("/files/")) {
        const f = path.resolve(root, `.${decodeURIComponent(p.slice("/files".length))}`);
        const type = TYPES[path.extname(f).toLowerCase()];
        if (!type || type.startsWith("text/") || type.startsWith("application/") || !inside(f)) return void res.writeHead(404).end();
        const size = statSync(f).size;
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
        if (range && range[1]) {
          const start = Number(range[1]);
          const end = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1);
          if (start > end) return void res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
          res.writeHead(206, { "Content-Type": type, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" });
          return void (req.method === "HEAD" ? res.end() : createReadStream(f, { start, end }).pipe(res));
        }
        res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" });
        return void (req.method === "HEAD" ? res.end() : createReadStream(f).pipe(res));
      }
      // The HyperFrames player and the preview project it plays.
      return proxy(req, res);
    } catch (e) {
      const known = e instanceof OpmError || e instanceof SyntaxError;
      return send(res, known ? 400 : 500, { error: (e as Error).message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    const want = opts.port ?? 4180;
    const onErr = (e: NodeJS.ErrnoException) => {
      if (e.code === "EADDRINUSE" && opts.port === undefined) server.listen(0, "127.0.0.1");
      else reject(e);
    };
    server.on("error", onErr);
    server.listen(want, "127.0.0.1", () => {
      server.off("error", onErr);
      resolve();
    });
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
  return {
    url: `http://127.0.0.1:${port}/`,
    token,
    previewDir,
    close: async () => {
      render.child?.kill();
      player?.child.kill();
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

/** The editor page. Plain DOM, no build step; text in English or Chinese by the browser's language. */
export function studioHtml(token: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>opm studio</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #1d232a; background: #f3f4f6; height: 100vh; display: grid; grid-template-columns: minmax(360px, 460px) 1fr; }
  aside { overflow-y: auto; background: #fff; border-right: 1px solid #e2e5e9; padding: 16px 18px 80px; }
  main { display: flex; flex-direction: column; min-width: 0; }
  h1 { font-size: 17px; margin: 0 0 2px; }
  .file { color: #6b7380; font-size: 12px; word-break: break-all; margin-bottom: 12px; }
  details { border-top: 1px solid #eceef1; padding: 8px 0; }
  summary { cursor: pointer; font-weight: 600; padding: 4px 0; }
  label { display: block; font-size: 12px; color: #5b6470; margin: 8px 0 3px; }
  input[type=text], textarea, select { width: 100%; font: inherit; padding: 6px 8px; border: 1px solid #cfd4da; border-radius: 6px; background: #fff; }
  textarea { min-height: 52px; resize: vertical; }
  textarea.json { font: 12px/1.4 ui-monospace, Menlo, Consolas, monospace; min-height: 320px; }
  .row { display: flex; gap: 6px; align-items: center; margin: 4px 0; }
  .row > input[type=text] { flex: 1; }
  button { font: inherit; border: 1px solid #cfd4da; background: #fff; border-radius: 6px; padding: 5px 10px; cursor: pointer; }
  button:hover { background: #f1f3f5; }
  button.primary { background: #1f6feb; border-color: #1f6feb; color: #fff; }
  button.primary:hover { background: #1a5fcc; }
  button.icon { padding: 3px 7px; min-width: 28px; }
  button:disabled { opacity: .45; cursor: default; }
  .thumb { width: 64px; height: 64px; object-fit: contain; background: #eef0f3 repeating-conic-gradient(#e3e6ea 0 25%, #f4f5f7 0 50%) 0 0/12px 12px; border-radius: 6px; border: 1px solid #dde1e5; flex: none; }
  .img { display: flex; gap: 8px; align-items: flex-start; margin: 6px 0; }
  .img .fields { flex: 1; min-width: 0; }
  .img .path { font-size: 11px; color: #6b7380; word-break: break-all; }
  .shot { display: flex; gap: 6px; align-items: center; padding: 4px 6px; border: 1px solid #e2e5e9; border-radius: 6px; margin: 4px 0; background: #fafbfc; }
  .shot span { flex: 1; }
  .shot small { color: #7b8490; }
  .bar { display: flex; gap: 8px; align-items: center; padding: 10px 16px; background: #fff; border-bottom: 1px solid #e2e5e9; flex-wrap: wrap; }
  .bar select { width: auto; }
  .status { margin-left: auto; font-size: 12px; color: #5b6470; }
  .status.dirty { color: #b35900; }
  .stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 16px; }
  .frame { height: 100%; max-width: 100%; background: #000; border-radius: 8px; overflow: hidden; box-shadow: 0 6px 24px rgba(0,0,0,.18); }
  hyperframes-player { display: block; width: 100%; height: 100%; }
  .msgs { max-height: 34vh; overflow-y: auto; padding: 8px 16px 14px; font-size: 13px; }
  .msgs div { margin: 3px 0; }
  .err { color: #b42318; }
  .warn { color: #8a5a00; }
  .note { color: #4b5563; }
  .log { font: 12px/1.35 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; background: #111827; color: #d1d5db; padding: 8px 10px; border-radius: 6px; max-height: 160px; overflow-y: auto; }
  .empty { color: #6b7380; text-align: center; }
  .footage-bar { border-bottom: 1px solid #e5e7eb; flex-wrap: wrap; gap: 6px; }
  .footage-bar input[type=text], .footage-bar input:not([type]) { padding: 5px 8px; border: 1px solid #d1d5db; border-radius: 6px; font: inherit; }
  .chk { font-size: 13px; color: #374151; white-space: nowrap; }
  .clip { border: 1px solid #e2e5e9; border-radius: 8px; padding: 8px; margin: 6px 0; background: #fafbfc; }
  .clip.off { opacity: .55; }
  .clip video { width: 100%; max-height: 180px; background: #000; border-radius: 6px; display: block; }
  .clip .vwrap { position: relative; overflow: hidden; border-radius: 6px; }
  .clip .crop { position: absolute; border: 2px solid #ffd400; box-shadow: 0 0 0 9999px rgba(0,0,0,.45); pointer-events: none; transition: width .15s, height .15s; }
  .clip .crop-tag { position: absolute; left: 6px; top: 6px; background: rgba(0,0,0,.7); color: #fff; font-size: 11px; padding: 2px 6px; border-radius: 4px; pointer-events: none; }
  .clip .nums { display: flex; gap: 6px; align-items: end; flex-wrap: wrap; }
  .clip .nums label { margin: 4px 0 2px; }
  .clip input[type=number] { width: 84px; font: inherit; padding: 4px 6px; border: 1px solid #cfd4da; border-radius: 6px; }
</style>
</head>
<body>
<aside>
  <h1>opm studio</h1>
  <div class="file" id="file"></div>
  <div id="editor"></div>
</aside>
<main>
  <div class="bar footage-bar">
    <input id="ffolder" aria-label="footage folder" size="12">
    <input id="ftheme" aria-label="theme" size="40">
    <label class="chk"><input type="checkbox" id="fspeech"> <span id="fspeechL"></span></label>
    <label class="chk"><input type="checkbox" id="flocal"> <span id="flocalL"></span></label>
    <button id="shotlistBtn"></button>
    <button id="recapBtn"></button>
  </div>
  <div class="bar">
    <select id="format" aria-label="format"></select>
    <button id="previewBtn"></button>
    <button id="saveBtn" class="primary"></button>
    <button id="renderBtn"></button>
    <span class="status" id="status"></span>
  </div>
  <div class="stage"><div class="frame" id="frame"><div class="empty" id="empty"></div></div></div>
  <div class="msgs" id="msgs"></div>
</main>
<script>
const TOKEN = ${JSON.stringify(token)};
const ZH = /^zh/i.test(navigator.language || "");
const T = ZH ? {
  text: "文字", name: "产品名", tagline: "一句话卖点", sku: "货号", brand: "品牌名", ctaHead: "结尾号召", ctaDetail: "结尾补充（网址、邮箱等）",
  features: "卖点", specs: "参数", label: "名称", value: "数值", add: "添加", images: "图片", hero: "主图", details: "细节图", gallery: "多角度图",
  caption: "说明文字", replace: "换图", shots: "镜头顺序", auto: "自动选择", autoOn: "现在由 opm 自动选择镜头；改动顺序后会写入 shots。", addShot: "加入镜头…",
  json: "全部字段（JSON）", apply: "应用 JSON", preview: "预览", save: "保存到 product.json", render: "渲染 MP4", unsaved: "有未保存的改动", saved: "已保存",
  building: "正在生成预览…", ready: (d) => "预览已更新，" + d + " 秒", invalid: "有错误，预览没有更新", rendering: "正在渲染…", rendered: "渲染完成：",
  renderFailed: "渲染失败，见日志", noPlayer: "预览播放器没有启动；改动仍会检查和保存。", saveFirst: "渲染用的是已保存的 product.json，先保存吗？",
  badJson: "JSON 有语法错误：", start: "点“预览”生成视频",
  ffolder: "素材文件夹", ftheme: "一句话主题，例如：机器人展会现场速递", fspeech: "原声字幕", flocal: "不用模型", shotlist: "镜头清单", recap: "用素材出片",
  clips: "素材片段", clipStart: "起点（秒）", clipLen: "时长（秒）", setIn: "起点设为当前", setOut: "终点设为当前", sound: "原声", use: "使用", parked: "没用上的片段（勾上可放回）", speaker: "说话人", whole: "播放到这段素材结束",
  cropBtn: "预览裁剪", cropWait: "正在分析…", cropFace: "跟着人脸", cropSubject: "跟着产品或动的东西", cropPoint: "固定在设定的点", cropCenter: "居中", cropPunch: "放大 8%（跳切）", cropTight: "播放时跳过剪掉的停顿",
  recapping: "正在看素材、挑镜头…（几分钟）", recapDone: "已用素材写好 product.json，模型起草的文字请检查：", recapConfirm: "会用素材重写当前的 product.json（旧文件会备份），继续吗？", shotsDone: "镜头清单：", up: "上移", down: "下移", remove: "删除",
} : {
  text: "Text", name: "Product name", tagline: "Tagline", sku: "SKU", brand: "Brand name", ctaHead: "Call to action", ctaDetail: "Call to action detail (site, email…)",
  features: "Selling points", specs: "Specs", label: "Label", value: "Value", add: "Add", images: "Photos", hero: "Main photo", details: "Detail photos", gallery: "Gallery",
  caption: "Caption", replace: "Replace", shots: "Scene order", auto: "Choose for me", autoOn: "opm picks the scenes now; changing the order writes \\"shots\\".", addShot: "Add a scene…",
  json: "All fields (JSON)", apply: "Apply JSON", preview: "Preview", save: "Save to product.json", render: "Render MP4", unsaved: "Unsaved changes", saved: "Saved",
  building: "Making the preview…", ready: (d) => "Preview updated, " + d + " s", invalid: "Fix the errors to update the preview", rendering: "Rendering…", rendered: "Rendered: ",
  renderFailed: "Render failed, see the log", noPlayer: "The preview player did not start; edits are still checked and saved.", saveFirst: "Rendering uses the saved product.json. Save first?",
  badJson: "The JSON has a syntax error: ", start: "Press Preview to make the video", up: "Up", down: "Down", remove: "Remove",
  clips: "Footage clips", clipStart: "Start (s)", clipLen: "Length (s)", setIn: "Start here", setOut: "End here", sound: "Sound", use: "Use", parked: "Clips left out (tick to put back)", speaker: "Speaker", whole: "plays to the end of this footage",
  cropBtn: "Preview crop", cropWait: "Working it out…", cropFace: "follows the face", cropSubject: "follows the product or what moves", cropPoint: "kept on the point you set", cropCenter: "the middle", cropPunch: "8% closer (jump cut)", cropTight: "skips the cut pauses while playing",
};
document.documentElement.lang = ZH ? "zh-CN" : "en";
const $ = (id) => document.getElementById(id);
let state, raw, dirty = false, planned = [], timer, busy = false, again = false, playerLoaded = false, parked = [];
// Crops worked out for the clips, kept while the editor redraws: by clip settings, so a change asks again.
const crops = {};
const cropKey = (c) => JSON.stringify([c.src, c.start, c.duration, c.framing, c.sound, c.tighten, c.punchIn, (c.transcript || []).length]);

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
async function api(path, data, raw_) {
  const r = await fetch(path, data === undefined ? {} : { method: "POST", headers: raw_ ? { "X-OPM-Token": TOKEN } : { "Content-Type": "application/json", "X-OPM-Token": TOKEN }, body: raw_ ? data : JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function changed() {
  dirty = true;
  status(T.unsaved, true);
  clearTimeout(timer);
  timer = setTimeout(runPreview, 900);
}
function status(s, warn) { const e = $("status"); e.textContent = s; e.className = "status" + (warn ? " dirty" : ""); }
function get(o, k) { return k.split(".").reduce((a, b) => (a == null ? undefined : a[b]), o); }
function set(o, k, v) {
  const ks = k.split(".");
  let a = o;
  for (const b of ks.slice(0, -1)) { if (typeof a[b] !== "object" || a[b] === null) a[b] = {}; a = a[b]; }
  const last = ks[ks.length - 1];
  if (v === undefined || (v === "" && !(last in a))) delete a[last]; else a[last] = v;
}
// Emptied fields are left out when sending, so the rest of product.json keeps its order.
function clean(v) {
  if (Array.isArray(v)) return v.map(clean);
  if (!v || typeof v !== "object") return v;
  const o = {};
  for (const [k, x] of Object.entries(v)) {
    const c = clean(x);
    if (c === "" || (c && typeof c === "object" && !Array.isArray(c) && !Object.keys(c).length)) continue;
    o[k] = c;
  }
  return o;
}
function textField(label, key, long) {
  const v = get(raw, key);
  const el = h(long ? "textarea" : "input", { type: "text", oninput: (e) => { set(raw, key, e.target.value); changed(); } });
  el.value = typeof v === "string" ? v : "";
  return [h("label", {}, label), el];
}
function src(item) { return typeof item === "string" ? item : item && item.src; }
function fileUrl(p) { return p && !/^[a-z]+:/i.test(p) ? "/files/" + p.split("/").map(encodeURIComponent).join("/") : p; }
function pick(accept) {
  return new Promise((resolve) => {
    const i = h("input", { type: "file", accept, onchange: async () => {
      const f = i.files && i.files[0];
      if (!f) return resolve(undefined);
      status("↑ " + f.name);
      try { resolve((await api("/api/upload?name=" + encodeURIComponent(f.name), f, true)).path); }
      catch (e) { msgs([{ cls: "err", text: e.message }]); resolve(undefined); }
    } });
    i.click();
  });
}
function imageRow(get_, put, withCaption, onRemove) {
  const item = get_();
  const img = h("img", { class: "thumb", src: fileUrl(src(item)) || "", alt: "" });
  const fields = h("div", { class: "fields" }, h("div", { class: "path" }, src(item) || ""));
  if (withCaption) {
    const c = h("input", { type: "text", placeholder: T.caption, oninput: (e) => {
      const it = get_();
      const o = typeof it === "string" ? { src: it } : { ...it };
      if (e.target.value) o.caption = e.target.value; else delete o.caption;
      put(Object.keys(o).length === 1 ? o.src : o); changed();
    } });
    c.value = (item && item.caption) || "";
    fields.append(c);
  }
  const btns = h("div", { class: "row" },
    h("button", { onclick: async () => {
      const p = await pick("image/*");
      if (!p) return;
      const it = get_();
      put(typeof it === "object" && it ? { ...it, src: p } : p);
      changed(); draw();
    } }, T.replace),
    onRemove && h("button", { class: "icon", title: T.remove, onclick: () => { onRemove(); changed(); draw(); } }, "✕"));
  fields.append(btns);
  return h("div", { class: "img" }, img, fields);
}
function list(key, makeItem, blank) {
  const arr = get(raw, key) || [];
  const box = h("div");
  arr.forEach((item, i) => box.append(makeItem(item, i, arr)));
  box.append(h("button", { onclick: () => { const a = get(raw, key) || []; a.push(blank()); set(raw, key, a); changed(); draw(); } }, "+ " + T.add));
  return box;
}
function move(arr, i, d) { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; }

// Footage: play each clip, set where it starts and ends from the player, sound on or off, order,
// and leave clips out (kept on the page, so they can come back before saving).
// The crop the video will use, drawn over a clip's player: where it follows the face or product,
// how a tightened clip skips its pauses and punches in on every other part.
function cropPreview(v, wrap, clip, info) {
  const fmt = (state.formats || []).find((f) => f.id === $("format").value) || { width: 16, height: 9 };
  const box = wrap.querySelector(".crop") || wrap.appendChild(h("div", { class: "crop" }));
  const tag = wrap.querySelector(".crop-tag") || wrap.appendChild(h("div", { class: "crop-tag" }));
  const start = clip.start || 0;
  const at = (t) => {
    const p = info.path;
    if (t <= p[0].t) return p[0];
    for (let k = 1; k < p.length; k++) if (t < p[k].t) { const a = p[k - 1], b = p[k], f = (t - a.t) / (b.t - a.t); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; }
    return p[p.length - 1];
  };
  const say = { face: T.cropFace, subject: T.cropSubject, point: T.cropPoint, center: T.cropCenter }[info.method];
  let waited = 0;
  const tick = () => {
    if (!wrap.isConnected) { if (waited++ < 30) requestAnimationFrame(tick); return; }
    waited = 1e9;
    let t = v.currentTime;
    const sp = info.spans;
    let part = -1;
    if (sp) {
      part = sp.findIndex((s) => t >= s.start - 0.02 && t < s.end);
      // Play it as the video will: jump over the pauses that are cut.
      if (part < 0 && !v.paused) { const next = sp.find((s) => s.start > t); if (next) { v.currentTime = next.start; t = next.start; part = sp.indexOf(next); } }
    }
    const W = wrap.clientWidth, H = wrap.clientHeight, vw = info.width, vh = info.height;
    const s = Math.min(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    const c = Math.max(fmt.width / vw, fmt.height / vh);
    let cw = fmt.width / c, ch = fmt.height / c;
    const pt = at(t - start);
    let cx = Math.max(cw / 2, Math.min(vw - cw / 2, pt.x * vw)), cy = Math.max(ch / 2, Math.min(vh - ch / 2, pt.y * vh));
    const punched = part > 0 && part % 2 === 1 && info.punchIn > 1;
    if (punched) {
      const z = info.punchIn, px = info.punchAt.x * vw, py = info.punchAt.y * vh;
      cw /= z; ch /= z; cx = px + (cx - px) / z; cy = py + (cy - py) / z;
    }
    Object.assign(box.style, { left: ox + (cx - cw / 2) * s + "px", top: oy + (cy - ch / 2) * s + "px", width: cw * s + "px", height: ch * s + "px" });
    tag.textContent = fmt.label + ": " + say + (punched ? " · " + T.cropPunch : "") + (sp ? " · " + T.cropTight : "");
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function clipsBox() {
  const box = h("div");
  const arr = (raw.clips = Array.isArray(raw.clips) ? raw.clips : []);
  const obj = (i) => (typeof arr[i] === "string" ? (arr[i] = { src: arr[i] }) : arr[i]);
  const r2 = (x) => Math.round(x * 100) / 100;
  const card = (c, i, on) => {
    const v = h("video", { src: fileUrl(c.src) + "#t=" + (c.start || 0), controls: true, preload: "metadata", muted: !c.sound });
    v.addEventListener("loadedmetadata", () => { v.currentTime = c.start || 0; });
    const wrap = h("div", { class: "vwrap" }, v);
    const cropBtn = on ? h("button", { onclick: async (e) => {
      const b = e.target; b.disabled = true; b.textContent = T.cropWait;
      try { const info = await api("/api/framing", { clip: obj(i) }); if (info.error) throw new Error(info.error); crops[cropKey(obj(i))] = info; draw(); }
      catch (err) { msgs([{ cls: "err", text: err.message }]); }
      b.disabled = false; b.textContent = T.cropBtn;
    } }, T.cropBtn) : null;
    if (on && crops[cropKey(c)]) cropPreview(v, wrap, c, crops[cropKey(c)]);
    const num = (label, key, val) => {
      const e = h("input", { type: "number", min: "0", step: "0.1", oninput: (ev) => { const x = ev.target.value; if (x === "") delete obj(i)[key]; else obj(i)[key] = r2(Number(x)); changed(); } });
      e.value = val === undefined ? "" : String(val);
      return h("div", {}, h("label", {}, label), e);
    };
    const nums = on ? h("div", { class: "nums" },
      num(T.clipStart, "start", c.start), num(T.clipLen, "duration", c.duration),
      h("button", { onclick: () => { const o = obj(i); const end = o.duration !== undefined ? (o.start || 0) + o.duration : undefined; o.start = r2(v.currentTime); if (end !== undefined) o.duration = r2(Math.max(1.5, end - o.start)); changed(); draw(); } }, T.setIn),
      h("button", { onclick: () => { const o = obj(i); o.duration = r2(Math.max(1.5, v.currentTime - (o.start || 0))); changed(); draw(); } }, T.setOut)) : null;
    const cap = on ? h("input", { type: "text", placeholder: T.caption, oninput: (e) => { if (e.target.value) obj(i).caption = e.target.value; else delete obj(i).caption; changed(); } }) : null;
    if (cap) cap.value = c.caption || "";
    const snd = on ? h("label", { class: "chk" }, h("input", { type: "checkbox", onchange: (e) => { if (e.target.checked) obj(i).sound = true; else delete obj(i).sound; changed(); draw(); } }), " " + T.sound) : null;
    if (snd && c.sound) snd.firstChild.checked = true;
    const use = h("label", { class: "chk" }, h("input", { type: "checkbox", onchange: () => {
      if (on) { parked.push(arr.splice(i, 1)[0]); } else { arr.push(parked.splice(i, 1)[0]); }
      changed(); draw();
    } }), " " + T.use);
    if (on) use.firstChild.checked = true;
    const who = c.speaker ? h("small", {}, " · " + T.speaker + ": " + (typeof c.speaker === "string" ? c.speaker : c.speaker.name)) : null;
    const tools = h("div", { class: "row" }, use, snd, h("span", { class: "path" }, (i + 1) + ". " + c.src), who,
      on && h("button", { class: "icon", title: T.up, onclick: () => { move(arr, i, -1); changed(); draw(); } }, "↑"),
      on && h("button", { class: "icon", title: T.down, onclick: () => { move(arr, i, 1); changed(); draw(); } }, "↓"));
    return h("div", { class: "clip" + (on ? "" : " off") }, tools, wrap, cropBtn, nums, cap, on && c.duration === undefined ? h("small", { class: "note" }, T.whole) : null);
  };
  arr.forEach((c, i) => box.append(card(typeof c === "string" ? { src: c } : c, i, true)));
  if (parked.length) {
    box.append(h("label", {}, T.parked));
    parked.forEach((c, i) => box.append(card(typeof c === "string" ? { src: c } : c, i, false)));
  }
  return box;
}

function draw() {
  const ed = $("editor");
  const open = new Set([...ed.querySelectorAll("details[open]")].map((d) => d.dataset.k));
  if (!ed.childElementCount) ["text", "images", "shots"].forEach((k) => open.add(k));
  ed.replaceChildren();
  const sec = (k, title, ...kids) => { const d = h("details", { "data-k": k }, h("summary", {}, title), ...kids); if (open.has(k)) d.open = true; ed.append(d); };

  const cta = raw.cta;
  if (typeof cta === "string") raw.cta = { headline: cta };
  sec("text", T.text, ...textField(T.name, "name"), ...textField(T.tagline, "tagline", true), ...textField(T.brand, "brand.name"),
    ...textField(T.ctaHead, "cta.headline"), ...textField(T.ctaDetail, "cta.detail"));

  sec("features", T.features, list("features", (item, i, arr) => {
    const inp = h("input", { type: "text", oninput: (e) => { arr[i] = e.target.value; changed(); } });
    inp.value = typeof item === "string" ? item : JSON.stringify(item);
    return h("div", { class: "row" }, inp,
      h("button", { class: "icon", title: T.up, onclick: () => { move(arr, i, -1); changed(); draw(); } }, "↑"),
      h("button", { class: "icon", title: T.remove, onclick: () => { arr.splice(i, 1); changed(); draw(); } }, "✕"));
  }, () => ""));

  sec("specs", T.specs, list("specs", (item, i, arr) => {
    const l = h("input", { type: "text", placeholder: T.label, oninput: (e) => { arr[i] = { ...arr[i], label: e.target.value }; changed(); } });
    const v = h("input", { type: "text", placeholder: T.value, oninput: (e) => { arr[i] = { ...arr[i], value: e.target.value }; changed(); } });
    l.value = item.label || ""; v.value = item.value || "";
    return h("div", { class: "row" }, l, v,
      h("button", { class: "icon", title: T.up, onclick: () => { move(arr, i, -1); changed(); draw(); } }, "↑"),
      h("button", { class: "icon", title: T.remove, onclick: () => { arr.splice(i, 1); changed(); draw(); } }, "✕"));
  }, () => ({ label: "", value: "" })));

  raw.images = raw.images || {};
  const im = raw.images;
  const many = (k, caption) => {
    const box = h("div");
    (im[k] || []).forEach((_, i) => box.append(imageRow(() => im[k][i], (v) => { im[k][i] = v; }, caption, () => { im[k].splice(i, 1); if (!im[k].length) delete im[k]; })));
    box.append(h("button", { onclick: async () => { const p = await pick("image/*"); if (!p) return; (im[k] = im[k] || []).push(p); changed(); draw(); } }, "+ " + T.add));
    return box;
  };
  sec("images", T.images, h("label", {}, T.hero), imageRow(() => im.hero, (v) => { im.hero = v; }, false),
    h("label", {}, T.details), many("details", true), h("label", {}, T.gallery), many("gallery", false));

  if ((Array.isArray(raw.clips) && raw.clips.length) || parked.length) sec("clips", T.clips, clipsBox());

  const shots = Array.isArray(raw.shots) ? raw.shots : null;
  const order = shots || planned;
  const titles = Object.fromEntries(state.shots.map((s) => [s.id, s]));
  const shotBox = h("div");
  if (!shots) shotBox.append(h("div", { class: "note" }, T.autoOn));
  order.forEach((id, i) => {
    const edit = (f) => { const a = [...order]; f(a); raw.shots = a; changed(); draw(); };
    shotBox.append(h("div", { class: "shot" }, h("span", {}, (titles[id] && titles[id].title) || id, " ", h("small", {}, id)),
      h("button", { class: "icon", title: T.up, onclick: () => edit((a) => move(a, i, -1)) }, "↑"),
      h("button", { class: "icon", title: T.down, onclick: () => edit((a) => move(a, i, 1)) }, "↓"),
      h("button", { class: "icon", title: T.remove, onclick: () => edit((a) => a.splice(i, 1)) }, "✕")));
  });
  const add = h("select", { onchange: (e) => { if (!e.target.value) return; raw.shots = [...order]; const out = raw.shots.indexOf("outro"); raw.shots.splice(out < 0 ? raw.shots.length : out, 0, e.target.value); changed(); draw(); } },
    h("option", { value: "" }, T.addShot), ...state.shots.filter((s) => !order.includes(s.id)).map((s) => h("option", { value: s.id, title: s.needs }, s.title + " (" + s.id + ")")));
  shotBox.append(h("div", { class: "row" }, add, shots && h("button", { onclick: () => { delete raw.shots; changed(); draw(); } }, T.auto)));
  sec("shots", T.shots, shotBox);

  const ta = h("textarea", { class: "json", spellcheck: "false" });
  ta.value = JSON.stringify(raw, null, 2);
  sec("json", T.json, ta, h("div", { class: "row" }, h("button", { onclick: () => {
    try { raw = JSON.parse(ta.value); changed(); draw(); } catch (e) { msgs([{ cls: "err", text: T.badJson + e.message }]); }
  } }, T.apply)));
}

function msgs(list_) {
  $("msgs").replaceChildren(...list_.map((m) => h("div", { class: m.cls }, m.text)));
}
function issues(r) {
  return [...(r.errors || []).map((e) => ({ cls: "err", text: "✗ " + e.path + ": " + e.message })),
    ...(r.warnings || []).map((e) => ({ cls: "warn", text: "! " + e.path + ": " + e.message })),
    ...(r.notes || []).map((n) => ({ cls: "note", text: "· " + n }))];
}
function showPlayer(r) {
  const fr = $("frame");
  const [w, hh] = ({ landscape: [16, 9], portrait: [9, 16], square: [1, 1], feed: [4, 5] })[r.format] || [16, 9];
  fr.style.aspectRatio = w + " / " + hh;
  if (!r.player) { fr.replaceChildren(h("div", { class: "empty" }, T.noPlayer)); return; }
  if (!playerLoaded) {
    playerLoaded = true;
    document.head.append(h("script", { src: "/player.js" }));
  }
  fr.replaceChildren(h("hyperframes-player", { src: "/composition/index.html?v=" + r.version, controls: true }));
}
async function runPreview() {
  if (busy) { again = true; return; }
  busy = true;
  status(T.building);
  try {
    const r = await api("/api/preview", { raw: clean(raw), format: $("format").value });
    msgs(issues(r));
    if (r.ok) {
      if (r.shots && !Array.isArray(raw.shots)) { planned = r.shots; draw(); }
      showPlayer(r);
      status(dirty ? T.unsaved + " · " + T.ready(r.duration) : T.ready(r.duration), dirty);
    } else status(T.invalid, true);
  } catch (e) { msgs([{ cls: "err", text: e.message }]); }
  busy = false;
  if (again) { again = false; runPreview(); }
}
async function save() {
  try {
    const r = await api("/api/save", { raw: clean(raw) });
    msgs(issues(r));
    if (r.saved) { dirty = false; status(T.saved); }
    return !!r.saved;
  } catch (e) { msgs([{ cls: "err", text: e.message }]); return false; }
}
async function renderVideo() {
  if (dirty) { if (!confirm(T.saveFirst) || !(await save())) return; }
  try { await api("/api/render", { format: $("format").value }); } catch (e) { msgs([{ cls: "err", text: e.message }]); return; }
  $("renderBtn").disabled = true;
  status(T.rendering);
  const log = h("div", { class: "log" });
  $("msgs").replaceChildren(log);
  const poll = async () => {
    const r = await api("/api/render");
    log.textContent = r.log.join("\\n");
    log.scrollTop = log.scrollHeight;
    if (r.running) return setTimeout(poll, 1000);
    $("renderBtn").disabled = false;
    if (r.ok && r.file) {
      status(T.rendered + r.file);
      $("msgs").append(h("div", { class: "note" }, T.rendered, h("a", { href: fileUrl(r.file), target: "_blank" }, r.file)));
    } else status(T.renderFailed, true);
  };
  poll();
}

async function fromFootage(kind) {
  const a = { folder: $("ffolder").value.trim(), theme: $("ftheme").value.trim(), speech: $("fspeech").checked, local: $("flocal").checked };
  if (kind === "recap" && !confirm(T.recapConfirm)) return;
  $("recapBtn").disabled = $("shotlistBtn").disabled = true;
  status(kind === "recap" ? T.recapping : "…");
  try {
    const r = await api("/api/" + kind, a);
    if (!r.ok) { msgs([{ cls: "err", text: r.error }, ...(r.log || []).map((l) => ({ cls: "note", text: l }))]); status(T.invalid, true); return; }
    const notes = (r.notes || []).map((n) => ({ cls: "note", text: "· " + n }));
    if (kind === "shotlist") {
      msgs([{ cls: "note", text: T.shotsDone }, ...r.shots.map((s, i) => ({ cls: "note", text: (i + 1) + ". " + s.file + ".mp4 · " + s.scale + " · " + s.seconds + " s · " + s.purpose + " — " + s.prompt })), ...notes]);
      status("");
      return;
    }
    raw = r.raw; dirty = false; planned = []; draw();
    msgs([{ cls: "warn", text: T.recapDone }, ...(r.drafted || []).map((d) => ({ cls: "warn", text: "  " + d })), ...notes]);
    runPreview();
  } catch (e) { msgs([{ cls: "err", text: e.message }]); }
  finally { $("recapBtn").disabled = $("shotlistBtn").disabled = false; }
}

(async () => {
  state = await api("/api/state");
  $("ffolder").value = "footage"; $("ffolder").placeholder = T.ffolder; $("ffolder").title = T.ffolder;
  $("ftheme").placeholder = T.ftheme;
  $("fspeechL").textContent = T.fspeech; $("flocalL").textContent = T.flocal;
  $("shotlistBtn").textContent = T.shotlist; $("shotlistBtn").onclick = () => fromFootage("shotlist");
  $("recapBtn").textContent = T.recap; $("recapBtn").onclick = () => fromFootage("recap");
  raw = state.raw;
  $("file").textContent = state.file;
  $("empty").textContent = T.start;
  for (const f of state.formats) $("format").append(h("option", { value: f.id }, f.label));
  $("format").value = state.format;
  $("format").onchange = runPreview;
  $("previewBtn").textContent = T.preview; $("previewBtn").onclick = runPreview;
  $("saveBtn").textContent = T.save; $("saveBtn").onclick = save;
  $("renderBtn").textContent = T.render; $("renderBtn").onclick = renderVideo;
  draw();
  runPreview();
  addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });
})();
</script>
</body>
</html>
`;
}
