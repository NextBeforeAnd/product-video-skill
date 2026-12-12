// Read-only review page for an output folder: every rendered video with its cover, scene timeline,
// preview frames, extra exports and the batch report. `opm view <folder>` writes opm-view.html into
// the folder (it works when opened as a file) and serves the folder on 127.0.0.1 for the browser.
// Nothing on the page changes a file: it only plays and links what is there.
import { createReadStream, existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { OpmError } from "./project.ts";

export interface ViewScene {
  id: string;
  shot: string;
  start: number;
  duration: number;
}

export interface ViewItem {
  /** Path of the video or project relative to the folder, without extension. */
  key: string;
  name: string;
  format?: string;
  style?: string;
  language?: string;
  duration?: number;
  scenes: ViewScene[];
  project?: string;
  video?: string;
  cover?: string;
  extras: string[];
  frames: string[];
  sheets: string[];
  size?: number;
}

export interface BatchRow {
  folder: string;
  name?: string;
  ok: boolean;
  error?: string;
  duration?: number;
  files: string[];
}

export interface ViewData {
  folder: string;
  items: ViewItem[];
  batch?: BatchRow[];
}

const SKIP_DIRS = new Set(["node_modules", "assets", "compositions", "fonts", "vendor", ".git"]);
const MAX_DEPTH = 5;
const rel = (root: string, p: string) => path.relative(root, p).split(path.sep).join("/");

/** Find every generated project (folder with meta.json) and every MP4 under root. */
export function scanFolder(folder: string): ViewData {
  const root = path.resolve(folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new OpmError(`${folder} is not a folder`);
  const projects: string[] = [];
  const videos: string[] = [];
  const walk = (dir: string, depth: number) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && e.name === "meta.json")) {
      projects.push(dir);
      return; // a project's own subfolders hold assets, not outputs
    }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < MAX_DEPTH && !SKIP_DIRS.has(e.name) && !e.name.startsWith(".") && !e.name.endsWith("-preview")) walk(p, depth + 1);
      else if (e.isFile() && e.name.toLowerCase().endsWith(".mp4")) videos.push(p);
    }
  };
  walk(root, 0);

  const byKey = new Map<string, ViewItem>();
  const item = (base: string): ViewItem => {
    const key = rel(root, base);
    let it = byKey.get(key);
    if (!it) {
      it = { key, name: path.basename(base), scenes: [], extras: [], frames: [], sheets: [] };
      byKey.set(key, it);
    }
    return it;
  };
  for (const dir of projects) {
    const it = item(dir);
    it.project = rel(root, dir);
    try {
      const m = JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8")) as Record<string, unknown>;
      if (typeof m.name === "string") it.name = m.name;
      if (typeof m.format === "string") it.format = m.format;
      if (typeof m.style === "string") it.style = m.style;
      if (typeof m.language === "string") it.language = m.language;
      if (typeof m.duration === "number") it.duration = m.duration;
      if (Array.isArray(m.scenes)) it.scenes = m.scenes as ViewScene[];
    } catch {
      // unreadable meta.json: show what else is there
    }
  }
  for (const v of videos) {
    const base = v.slice(0, -4);
    const it = item(base);
    it.video = rel(root, v);
    it.size = statSync(v).size;
  }
  for (const it of byKey.values()) {
    const base = path.join(root, it.key);
    const cover = `${base}-cover.png`;
    if (existsSync(cover)) it.cover = rel(root, cover);
    for (const ext of ["gif", "webm"]) if (existsSync(`${base}.${ext}`)) it.extras.push(rel(root, `${base}.${ext}`));
    const prev = `${base}-preview`;
    if (existsSync(prev) && statSync(prev).isDirectory()) {
      const files = readdirSync(prev).sort();
      it.frames = files.filter((f) => /^frame-.*\.png$/.test(f)).map((f) => rel(root, path.join(prev, f)));
      it.sheets = files.filter((f) => /^contact-sheet.*\.jpg$/.test(f)).map((f) => rel(root, path.join(prev, f)));
    }
    if (it.duration === undefined && it.scenes.length) {
      const last = it.scenes[it.scenes.length - 1]!;
      it.duration = last.start + last.duration;
    }
  }
  const items = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));

  let batch: BatchRow[] | undefined;
  const report = path.join(root, "batch-report.json");
  if (existsSync(report)) {
    try {
      const r = JSON.parse(readFileSync(report, "utf8")) as { products?: BatchRow[] };
      if (Array.isArray(r.products)) batch = r.products;
    } catch {
      // ignore a broken report
    }
  }
  return { folder: root, items, batch };
}

const FORMAT_LABEL: Record<string, string> = { landscape: "16:9", portrait: "9:16", square: "1:1", feed: "4:5" };

/** The review page. All data is embedded; file links are relative to the folder. */
export function viewHtml(data: ViewData): string {
  // JSON inside <script>: escape "<" so text in product names cannot close the tag.
  const json = JSON.stringify({ ...data, formatLabel: FORMAT_LABEL }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Videos in ${escapeHtml(path.basename(data.folder))}</title>
<style>
:root { color-scheme: light dark; --bg:#f6f5f2; --card:#fff; --ink:#17191c; --muted:#62666d; --line:#e3e1dc; --accent:#1f5f8b; --bad:#b42318; --ok:#1d7a46; }
@media (prefers-color-scheme: dark) { :root { --bg:#141518; --card:#1d1f23; --ink:#eceae6; --muted:#a2a5ab; --line:#2c2f34; --accent:#7cb7e0; --bad:#ff8a7a; --ok:#6fd39a; } }
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Noto Sans", sans-serif; background: var(--bg); color: var(--ink); }
header { padding: 28px 32px 8px; }
h1 { font-size: 22px; margin: 0 0 4px; }
.sub { color: var(--muted); font-size: 13px; word-break: break-all; }
.bar { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 32px 4px; align-items: center; }
.chip { border: 1px solid var(--line); background: var(--card); color: var(--ink); border-radius: 999px; padding: 4px 12px; font-size: 13px; cursor: pointer; }
.chip[aria-pressed="true"] { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.bar .label { color: var(--muted); font-size: 13px; margin-right: 2px; }
main { padding: 16px 32px 48px; display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 20px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
.media { background: #000; display: flex; justify-content: center; align-items: center; height: 300px; }
.media video, .media img { max-width: 100%; max-height: 300px; display: block; }
.media .none { color: #aaa; font-size: 13px; padding: 20px; text-align: center; }
.body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
.title { font-weight: 600; }
.meta { color: var(--muted); font-size: 13px; display: flex; flex-wrap: wrap; gap: 4px 12px; }
.timeline { display: flex; height: 26px; border-radius: 6px; overflow: hidden; border: 1px solid var(--line); }
.seg { border: 0; border-right: 1px solid var(--card); padding: 0 4px; font-size: 11px; color: #fff; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; cursor: pointer; min-width: 0; }
.seg:last-child { border-right: 0; }
.seg.on { outline: 2px solid var(--ink); outline-offset: -2px; }
.frames { display: flex; gap: 4px; overflow-x: auto; padding-bottom: 2px; }
.frames a { flex: 0 0 auto; }
.frames img { height: 56px; border-radius: 4px; display: block; border: 1px solid var(--line); }
.links { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 13px; }
a { color: var(--accent); }
.path { color: var(--muted); font-size: 12px; word-break: break-all; }
section.batch { padding: 0 32px 8px; }
table { border-collapse: collapse; width: 100%; background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; font-size: 13px; }
th, td { text-align: left; padding: 8px 12px; border-bottom: 1px solid var(--line); vertical-align: top; }
tr:last-child td { border-bottom: 0; }
.ok { color: var(--ok); } .bad { color: var(--bad); }
.empty { padding: 32px; color: var(--muted); }
</style>
</head>
<body>
<header>
  <h1 id="h"></h1>
  <div class="sub" id="folder"></div>
</header>
<section class="batch" id="batch" hidden></section>
<div class="bar" id="filters"></div>
<main id="grid"></main>
<script id="data" type="application/json">${json}</script>
<script>
const D = JSON.parse(document.getElementById("data").textContent);
const COLORS = { intro:"#1f5f8b", clips:"#7a4fb5", gallery:"#2f8f83", variants:"#b5527a", detail:"#c0782a", dimensions:"#5b6b2f", specs:"#3b6fb6", features:"#a8452f", spotlight:"#a8452f", steps:"#2f7f4f", box:"#8a6d3b", outro:"#333a44" };
const url = (p) => p.split("/").map(encodeURIComponent).join("/");
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k === "text") e.textContent = v; else e.setAttribute(k, v === true ? "" : v); } for (const k of kids) if (k) e.append(k); return e; };
const fmt = (f) => (f ? (D.formatLabel[f] || f) : "");
const mb = (n) => (n / 1048576).toFixed(1) + " MB";

document.getElementById("h").textContent = D.items.filter((i) => i.video).length + " video(s), " + D.items.filter((i) => i.project).length + " project(s)";
document.getElementById("folder").textContent = D.folder + " · read-only view";

if (D.batch) {
  const s = document.getElementById("batch");
  s.hidden = false;
  const done = D.batch.filter((r) => r.ok).length;
  const t = el("table", {}, el("tr", {}, el("th", { text: "Product" }), el("th", { text: "Result" }), el("th", { text: "Length" })));
  for (const r of D.batch) t.append(el("tr", {}, el("td", { text: (r.name || "") + " (" + r.folder + ")" }), el("td", { class: r.ok ? "ok" : "bad", text: r.ok ? "ok" : "failed: " + (r.error || "") }), el("td", { text: r.duration ? r.duration + " s" : "" })));
  s.append(el("p", { text: "Batch report: " + done + " of " + D.batch.length + " product(s) done" }), t);
}

const filters = { format: new Set(), language: new Set() };
function chips(kind, label) {
  const order = Object.keys(D.formatLabel);
  const rank = (v) => (kind === "format" && order.includes(v) ? order.indexOf(v) : 99);
  const values = [...new Set(D.items.map((i) => i[kind]).filter(Boolean))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  if (values.length < 2) return;
  const bar = document.getElementById("filters");
  bar.append(el("span", { class: "label", text: label }));
  for (const v of values) {
    const b = el("button", { class: "chip", type: "button", "aria-pressed": "false", text: kind === "format" ? fmt(v) : v });
    b.onclick = () => { const on = !filters[kind].has(v); on ? filters[kind].add(v) : filters[kind].delete(v); b.setAttribute("aria-pressed", String(on)); render(); };
    bar.append(b);
  }
}
chips("format", "Format");
chips("language", "Language");

function card(it) {
  const media = el("div", { class: "media" });
  let video;
  if (it.video) {
    video = el("video", { src: url(it.video), poster: it.cover ? url(it.cover) : undefined, controls: true, preload: "metadata", playsinline: true });
    media.append(video);
  } else if (it.sheets.length) {
    media.append(el("img", { src: url(it.sheets[0]), alt: "contact sheet", loading: "lazy" }));
  } else if (it.cover) {
    media.append(el("img", { src: url(it.cover), alt: "cover", loading: "lazy" }));
  } else {
    media.append(el("div", { class: "none", text: "Not rendered yet. Run opm render or opm preview on " + it.project }));
  }
  const body = el("div", { class: "body" });
  body.append(el("div", { class: "title", text: it.name }));
  const meta = el("div", { class: "meta" });
  for (const s of [fmt(it.format), it.language, it.style, it.duration ? it.duration.toFixed(1) + " s" : "", it.scenes.length ? it.scenes.length + " scenes" : "", it.size ? mb(it.size) : ""]) if (s) meta.append(el("span", { text: s }));
  body.append(meta);
  if (it.scenes.length && it.duration) {
    const tl = el("div", { class: "timeline" });
    const segs = [];
    for (const s of it.scenes) {
      const b = el("button", { class: "seg", type: "button", title: s.id + " · " + s.start.toFixed(1) + "–" + (s.start + s.duration).toFixed(1) + " s", text: s.id, style: "flex:" + s.duration + " 1 0;background:" + (COLORS[s.shot] || "#555") });
      if (video) b.onclick = () => { video.currentTime = s.start + 0.05; video.play().catch(() => {}); };
      segs.push([s, b]);
      tl.append(b);
    }
    if (video) video.addEventListener("timeupdate", () => { for (const [s, b] of segs) b.classList.toggle("on", video.currentTime >= s.start && video.currentTime < s.start + s.duration); });
    body.append(tl);
  }
  if (it.frames.length) {
    const fr = el("div", { class: "frames" });
    it.frames.forEach((f, i) => fr.append(el("a", { href: url(f), target: "_blank", title: it.scenes[i] ? it.scenes[i].id : f }, el("img", { src: url(f), alt: "", loading: "lazy" }))));
    body.append(fr);
  }
  const links = el("div", { class: "links" });
  if (it.video) links.append(el("a", { href: url(it.video), download: true, text: "MP4" }));
  for (const x of it.extras) links.append(el("a", { href: url(x), download: true, text: x.split(".").pop().toUpperCase() }));
  if (it.cover) links.append(el("a", { href: url(it.cover), target: "_blank", text: "Cover" }));
  for (const [i, s] of it.sheets.entries()) links.append(el("a", { href: url(s), target: "_blank", text: it.sheets.length > 1 ? "Contact sheet " + (i + 1) : "Contact sheet" }));
  if (links.childNodes.length) body.append(links);
  body.append(el("div", { class: "path", text: it.project ? it.project + "/" : it.video }));
  return el("article", { class: "card" }, media, body);
}

function render() {
  const grid = document.getElementById("grid");
  grid.replaceChildren();
  const shown = D.items.filter((i) => (!filters.format.size || filters.format.has(i.format)) && (!filters.language.size || filters.language.has(i.language)));
  if (!shown.length) grid.append(el("div", { class: "empty", text: D.items.length ? "Nothing matches the filters." : "No videos or projects in this folder yet." }));
  for (const it of shown) grid.append(card(it));
}
render();
</script>
</body>
</html>
`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const VIEW_FILE = "opm-view.html";

/** Write opm-view.html into the folder and return its path and the data on it. */
export function writeView(folder: string): { file: string; data: ViewData } {
  const data = scanFolder(folder);
  const file = path.join(data.folder, VIEW_FILE);
  writeFileSync(file, viewHtml(data));
  return { file, data };
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".gif": "image/gif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

/**
 * Serve the folder read-only on 127.0.0.1: GET and HEAD only, files inside the folder only, with
 * byte ranges so videos can seek. The page is rebuilt on each visit, so new renders show up.
 */
export function serveView(folder: string, port = 4173): Promise<{ server: http.Server; url: string }> {
  const root = realpathSync(path.resolve(folder));
  const inside = (f: string) => {
    try {
      const real = realpathSync(f);
      return real.startsWith(root + path.sep) && statSync(real).isFile();
    } catch {
      return false;
    }
  };
  const server = http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (pathname === "/" || pathname === `/${VIEW_FILE}`) {
      const html = viewHtml(scanFolder(root));
      res.writeHead(200, { "Content-Type": TYPES[".html"]!, "Cache-Control": "no-store" });
      res.end(req.method === "HEAD" ? undefined : html);
      return;
    }
    const file = path.resolve(root, `.${pathname}`);
    const type = TYPES[path.extname(file).toLowerCase()];
    if (!type || !inside(file)) {
      res.writeHead(404).end();
      return;
    }
    const size = statSync(file).size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(end, size - 1);
      if (start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
        return;
      }
      res.writeHead(206, { "Content-Type": type, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" });
      if (req.method === "HEAD") res.end();
      else createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    if (req.method === "HEAD") res.end();
    else createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const p = typeof addr === "object" && addr ? addr.port : port;
      resolve({ server, url: `http://127.0.0.1:${p}/` });
    });
  });
}
