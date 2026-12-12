// Team templates: a folder (a git repository, a .zip or a plain folder) with an opm-template.json
// that names themes, custom scenes, bumpers, music and a brand kit, so a team shares one set.
// Products refer to its parts as "@name/part" (for example "theme": "@acme/harbor"), and to its
// brand kit as "brandKit": "@acme". Installed copies live in ./opm-templates/<name> (next to the
// products, to commit with them) or ~/.opm/templates/<name> (for this computer), with a lock file
// that records where each came from, its version and a hash of its files.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { unzipSync } from "fflate";

export const MANIFEST = "opm-template.json";
export const LOCAL_DIR = "opm-templates";
export const LOCK_FILE = "templates.lock.json";

/** Sections of a manifest whose values are paths inside the template. */
export const SECTIONS = ["themes", "scenes", "bumpers", "music", "files"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Manifest {
  name: string;
  version?: string;
  description?: string;
  /** A brand.json inside the template, used by "brandKit": "@name". */
  brandKit?: string;
  themes?: Record<string, string>;
  scenes?: Record<string, string>;
  bumpers?: Record<string, string>;
  music?: Record<string, string>;
  files?: Record<string, string>;
}

export interface InstalledTemplate {
  name: string;
  dir: string;
  manifest: Manifest;
  /** "project" (./opm-templates), "user" (~/.opm/templates) or "env" (OPM_TEMPLATES). */
  scope: "project" | "user" | "env";
}

const NAME = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const REF = /^@([a-z0-9][a-z0-9._-]{0,39})(?:\/(.+))?$/;

export function isTemplateRef(v: unknown): v is string {
  return typeof v === "string" && REF.test(v.trim());
}

export function userTemplatesDir(): string {
  return process.env.OPM_HOME ? path.join(process.env.OPM_HOME, "templates") : path.join(homedir(), ".opm", "templates");
}

/** Folders that hold installed templates, nearest first: OPM_TEMPLATES, ./opm-templates upward from `from`, then the user's. */
export function searchDirs(from: string): { dir: string; scope: InstalledTemplate["scope"] }[] {
  const out: { dir: string; scope: InstalledTemplate["scope"] }[] = [];
  for (const d of (process.env.OPM_TEMPLATES ?? "").split(path.delimiter).filter(Boolean)) out.push({ dir: path.resolve(d), scope: "env" });
  let d = path.resolve(from);
  for (;;) {
    out.push({ dir: path.join(d, LOCAL_DIR), scope: "project" });
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  out.push({ dir: userTemplatesDir(), scope: "user" });
  return out;
}

export function readManifest(dir: string): Manifest {
  const file = path.join(dir, MANIFEST);
  if (!existsSync(file)) throw new Error(`${dir} has no ${MANIFEST}`);
  let m: unknown;
  try {
    m = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`${file} is not valid JSON: ${(e as Error).message}`);
  }
  if (!m || typeof m !== "object" || Array.isArray(m)) throw new Error(`${file} must contain a JSON object`);
  const o = m as Record<string, unknown>;
  if (typeof o.name !== "string" || !NAME.test(o.name)) throw new Error(`${file}: "name" is required: lowercase letters, digits, dots, dashes and underscores, up to 40 characters`);
  return o as unknown as Manifest;
}

export function findTemplate(name: string, from: string): InstalledTemplate | undefined {
  for (const s of searchDirs(from)) {
    const dir = path.join(s.dir, name);
    if (existsSync(path.join(dir, MANIFEST))) {
      try {
        return { name, dir, manifest: readManifest(dir), scope: s.scope };
      } catch {
        continue;
      }
    }
  }
  return undefined;
}

export function listTemplates(from: string): InstalledTemplate[] {
  const seen = new Set<string>();
  const out: InstalledTemplate[] = [];
  for (const s of searchDirs(from)) {
    if (!existsSync(s.dir)) continue;
    for (const e of readdirSync(s.dir, { withFileTypes: true })) {
      if (!e.isDirectory() || seen.has(e.name)) continue;
      const dir = path.join(s.dir, e.name);
      if (!existsSync(path.join(dir, MANIFEST))) continue;
      try {
        out.push({ name: e.name, dir, manifest: readManifest(dir), scope: s.scope });
        seen.add(e.name);
      } catch {
        // a broken template is reported by `opm template check`
      }
    }
  }
  return out;
}

/** Items of a template, as "@name/item" with the path each one points to. */
export function templateItems(t: InstalledTemplate): { ref: string; section: Section | "brandKit"; file: string }[] {
  const out: { ref: string; section: Section | "brandKit"; file: string }[] = [];
  if (t.manifest.brandKit) out.push({ ref: `@${t.name}`, section: "brandKit", file: path.resolve(t.dir, t.manifest.brandKit) });
  for (const sec of SECTIONS) for (const [k, v] of Object.entries(t.manifest[sec] ?? {})) out.push({ ref: `@${t.name}/${k}`, section: sec, file: path.resolve(t.dir, v) });
  return out;
}

/**
 * "@name" (the template's brand kit) or "@name/item" (a named item, or a path inside the template)
 * as an absolute path. Throws with what to do when the template or item is missing.
 */
export function resolveTemplateRef(ref: string, from: string): string {
  const m = REF.exec(ref.trim());
  if (!m) throw new Error(`"${ref}" is not a template reference (@name or @name/item)`);
  const [, name, item] = m;
  const t = findTemplate(name!, from);
  if (!t) {
    throw new Error(`template "${name}" is not installed. Add it with: opm template add <git URL, .zip or folder> (looked in ${searchDirs(from).map((s) => s.dir).join(", ")})`);
  }
  if (!item) {
    if (!t.manifest.brandKit) throw new Error(`template "${name}" has no brand kit ("brandKit" in ${path.join(t.dir, MANIFEST)})`);
    return path.resolve(t.dir, t.manifest.brandKit);
  }
  for (const sec of SECTIONS) {
    const v = t.manifest[sec]?.[item];
    if (typeof v === "string") return inside(t, v, ref);
  }
  const direct = inside(t, item, ref);
  if (existsSync(direct)) return direct;
  const names = templateItems(t).map((i) => i.ref).join(", ");
  throw new Error(`template "${name}" has no "${item}". It has: ${names || "nothing listed"}`);
}

function inside(t: InstalledTemplate, rel: string, ref: string): string {
  const abs = path.resolve(t.dir, rel);
  const r = path.relative(t.dir, abs);
  if (r.startsWith("..") || path.isAbsolute(r)) throw new Error(`${ref}: "${rel}" points outside the template`);
  return abs;
}

/** sha256 over every file of a folder (names and contents), to see whether a template changed. */
export function hashDir(dir: string): string {
  const h = createHash("sha256");
  const walk = (d: string, rel: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === ".git") continue;
      const abs = path.join(d, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, r);
      else if (e.isFile()) {
        h.update(r + "\0");
        h.update(readFileSync(abs));
        h.update("\0");
      }
    }
  };
  walk(dir, "");
  return h.digest("hex").slice(0, 16);
}

export interface LockEntry {
  source: string;
  ref?: string;
  version?: string;
  commit?: string;
  hash: string;
  installed: string;
}

export function readLock(dir: string): Record<string, LockEntry> {
  const f = path.join(dir, LOCK_FILE);
  if (!existsSync(f)) return {};
  try {
    return JSON.parse(readFileSync(f, "utf8")) as Record<string, LockEntry>;
  } catch {
    return {};
  }
}

function writeLock(dir: string, lock: Record<string, LockEntry>) {
  mkdirSync(dir, { recursive: true });
  const sorted = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path.join(dir, LOCK_FILE), JSON.stringify(sorted, null, 2) + "\n");
}

const isGit = (s: string) => /^(git\+)?(https?|ssh|git|file):\/\//i.test(s) || /^git@[^:]+:/.test(s) || /\.git(#.*)?$/i.test(s) || /^github:/i.test(s);

/** A copy of the source in a temp folder: a git clone (depth 1), an unzipped .zip or a folder copy. */
function fetchSource(source: string, ref?: string): { dir: string; cleanup: () => void; commit?: string } {
  const tmp = mkdtempSync(path.join(tmpdir(), "opm-template-"));
  const cleanup = () => rmSync(tmp, { recursive: true, force: true });
  try {
    if (isGit(source)) {
      let url = source.replace(/^git\+/, "");
      let branch = ref;
      const hash = url.indexOf("#");
      if (hash >= 0) {
        branch ??= url.slice(hash + 1);
        url = url.slice(0, hash);
      }
      if (/^github:/i.test(url)) url = `https://github.com/${url.slice(7)}.git`;
      const dir = path.join(tmp, "repo");
      const args = ["clone", "--depth", "1", ...(branch ? ["--branch", branch] : []), "--", url, dir];
      const r = spawnSync("git", args, { encoding: "utf8" });
      if (r.error) throw new Error(`git is needed to add a template from a repository: ${r.error.message}`);
      if (r.status !== 0) throw new Error(`git clone ${url} failed: ${(r.stderr || "").trim()}`);
      const c = spawnSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" });
      rmSync(path.join(dir, ".git"), { recursive: true, force: true });
      return { dir: rootOf(dir), cleanup, commit: c.status === 0 ? c.stdout.trim() : undefined };
    }
    const abs = path.resolve(source);
    if (!existsSync(abs)) throw new Error(`template source not found: ${abs}`);
    if (statSync(abs).isFile()) {
      if (!/\.zip$/i.test(abs)) throw new Error(`${abs}: a template is a folder, a .zip or a git repository`);
      const files = unzipSync(readFileSync(abs));
      const dir = path.join(tmp, "zip");
      for (const [name, data] of Object.entries(files)) {
        if (name.endsWith("/")) continue;
        const dest = path.resolve(dir, name);
        if (path.relative(dir, dest).startsWith("..")) throw new Error(`${abs}: "${name}" points outside the archive`);
        mkdirSync(path.dirname(dest), { recursive: true });
        writeFileSync(dest, data);
      }
      return { dir: rootOf(dir), cleanup };
    }
    return { dir: abs, cleanup };
  } catch (e) {
    cleanup();
    throw e;
  }
}

/** The folder with the manifest: the top, or its only subfolder (zips often wrap one folder). */
function rootOf(dir: string): string {
  if (existsSync(path.join(dir, MANIFEST))) return dir;
  const subs = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith("."));
  if (subs.length === 1 && existsSync(path.join(dir, subs[0]!.name, MANIFEST))) return path.join(dir, subs[0]!.name);
  throw new Error(`no ${MANIFEST} at the top of the template`);
}

export interface AddOptions {
  /** Install for this computer (~/.opm/templates) instead of ./opm-templates. */
  global?: boolean;
  /** Folder that gets opm-templates/ (default: the current folder). */
  cwd?: string;
  /** Branch or tag of a git source. */
  ref?: string;
  /** Replace an installed template of the same name. */
  force?: boolean;
}

export interface AddResult {
  name: string;
  dir: string;
  version?: string;
  hash: string;
  changed: boolean;
  previous?: LockEntry;
}

/** Install (or update) a template from a git repository, a .zip or a folder. */
export function addTemplate(source: string, o: AddOptions = {}): AddResult {
  const home = o.global ? userTemplatesDir() : path.join(path.resolve(o.cwd ?? process.cwd()), LOCAL_DIR);
  const src = fetchSource(source, o.ref);
  try {
    const manifest = readManifest(src.dir);
    const problems = checkFiles(src.dir, manifest);
    if (problems.length) throw new Error(`template "${manifest.name}" is not complete:\n  ${problems.join("\n  ")}`);
    const dest = path.join(home, manifest.name);
    const lock = readLock(home);
    const previous = lock[manifest.name];
    if (existsSync(dest) && !o.force && !previous) throw new Error(`${dest} exists and was not installed by opm template add. Pass --force to replace it`);
    const hash = hashDir(src.dir);
    const changed = previous?.hash !== hash;
    if (path.resolve(src.dir) !== path.resolve(dest)) {
      rmSync(dest, { recursive: true, force: true });
      mkdirSync(home, { recursive: true });
      cpSync(src.dir, dest, { recursive: true, filter: (s) => path.basename(s) !== ".git" });
    }
    lock[manifest.name] = {
      source: isGit(source) ? source : path.resolve(source),
      ...(o.ref ? { ref: o.ref } : {}),
      ...(manifest.version ? { version: manifest.version } : {}),
      ...(src.commit ? { commit: src.commit } : {}),
      hash,
      installed: new Date().toISOString(),
    };
    writeLock(home, lock);
    return { name: manifest.name, dir: dest, version: manifest.version, hash, changed, previous };
  } finally {
    if (src.dir.startsWith(tmpdir())) src.cleanup();
  }
}

/** Fetch each installed template again from its recorded source. */
export function updateTemplates(names: string[], o: AddOptions = {}): AddResult[] {
  const home = o.global ? userTemplatesDir() : path.join(path.resolve(o.cwd ?? process.cwd()), LOCAL_DIR);
  const lock = readLock(home);
  const want = names.length ? names : Object.keys(lock);
  if (want.length === 0) throw new Error(`no templates installed in ${home}`);
  return want.map((n) => {
    const e = lock[n];
    if (!e) throw new Error(`template "${n}" is not in ${path.join(home, LOCK_FILE)}`);
    return addTemplate(e.source, { ...o, ref: e.ref, force: true });
  });
}

export function removeTemplate(name: string, o: AddOptions = {}): string {
  const home = o.global ? userTemplatesDir() : path.join(path.resolve(o.cwd ?? process.cwd()), LOCAL_DIR);
  const dir = path.join(home, name);
  if (!existsSync(dir)) throw new Error(`template "${name}" is not installed in ${home}`);
  rmSync(dir, { recursive: true, force: true });
  const lock = readLock(home);
  delete lock[name];
  writeLock(home, lock);
  return dir;
}

/** Paths in the manifest that do not exist or point outside the template. */
export function checkFiles(dir: string, m: Manifest): string[] {
  const out: string[] = [];
  const t: InstalledTemplate = { name: m.name, dir, manifest: m, scope: "project" };
  const one = (where: string, rel: unknown) => {
    if (typeof rel !== "string" || !rel.trim()) return out.push(`${where}: must be a path inside the template`);
    try {
      const abs = inside(t, rel, where);
      if (!existsSync(abs) || !statSync(abs).isFile()) out.push(`${where}: file not found: ${rel}`);
    } catch (e) {
      out.push((e as Error).message);
    }
  };
  if (m.brandKit !== undefined) one("brandKit", m.brandKit);
  for (const sec of SECTIONS) {
    const v = (m as unknown as Record<string, unknown>)[sec];
    if (v === undefined) continue;
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      out.push(`${sec}: must be an object of name → path`);
      continue;
    }
    for (const [k, rel] of Object.entries(v)) {
      if (!/^[\w.-]+$/.test(k)) out.push(`${sec}.${k}: names are letters, digits, dots, dashes and underscores`);
      one(`${sec}.${k}`, rel);
    }
  }
  return out;
}

// --- making a template from a product --------------------------------------------------------

const REF_ATTR = /\b(?:src|poster|href)\s*=\s*"([^"]*)"|url\(\s*['"]?([^'")]+)['"]?\s*\)/gi;
const isRelative = (r: string) => !!r && !/^(?:[a-z]+:|\/\/|#|data:|\/)/i.test(r) && !r.startsWith("{{");

/**
 * Write a new template folder. With `from` (a product.json), its theme (with CSS and fonts),
 * custom scenes (with the files they use), bumpers, music and brand kit are copied in and
 * listed in the manifest, so the team can switch products over to "@name/..." references.
 */
export function newTemplate(dir: string, name: string, from?: { file: string; product: Record<string, unknown> }): { dir: string; manifest: Manifest; copied: string[] } {
  if (!NAME.test(name)) throw new Error(`template name "${name}": lowercase letters, digits, dots, dashes and underscores, up to 40 characters`);
  const root = path.resolve(dir);
  if (existsSync(path.join(root, MANIFEST))) throw new Error(`${path.join(root, MANIFEST)} exists`);
  mkdirSync(root, { recursive: true });
  const m: Manifest = { name, version: "1.0.0", description: "" };
  const copied: string[] = [];
  const used = new Set<string>();
  const copyTo = (abs: string, sub: string): string => {
    let rel = `${sub}/${path.basename(abs)}`;
    for (let n = 2; used.has(rel) && !sameFile(path.join(root, rel), abs); n++) rel = `${sub}/${path.basename(abs, path.extname(abs))}-${n}${path.extname(abs)}`;
    if (!used.has(rel)) {
      mkdirSync(path.join(root, sub), { recursive: true });
      cpSync(abs, path.join(root, rel));
      used.add(rel);
      copied.push(rel);
    }
    return rel;
  };
  /** A JSON file with path fields (fields named in `keys`, nested) copied along and rewritten. */
  const copyJson = (abs: string, sub: string, pathKeys: (k: string, parent: string) => boolean): string => {
    const j = JSON.parse(readFileSync(abs, "utf8")) as unknown;
    const base = path.dirname(abs);
    const fix = (v: unknown, parent: string): unknown => {
      if (Array.isArray(v)) return v.map((x) => fix(x, parent));
      if (v && typeof v === "object") {
        return Object.fromEntries(Object.entries(v).map(([k, x]) => {
          if (typeof x === "string" && pathKeys(k, parent) && isRelative(x) && !isTemplateRef(x) && existsSync(path.resolve(base, x))) {
            const r = copyTo(path.resolve(base, x), sub);
            return [k, path.relative(path.join(root, path.dirname(`${sub}/${path.basename(abs)}`)), path.join(root, r)).split(path.sep).join("/")];
          }
          return [k, fix(x, k)];
        }));
      }
      return v;
    };
    const out = fix(j, "");
    const rel = `${sub}/${path.basename(abs)}`;
    mkdirSync(path.join(root, sub), { recursive: true });
    writeFileSync(path.join(root, rel), JSON.stringify(out, null, 2) + "\n");
    used.add(rel);
    copied.push(rel);
    return rel;
  };
  if (from) {
    const p = from.product;
    const base = path.dirname(path.resolve(from.file));
    const local = (v: unknown) => (typeof v === "string" && isRelative(v) && !isTemplateRef(v) && existsSync(path.resolve(base, v)) ? path.resolve(base, v) : undefined);
    const theme = local(p.theme);
    if (theme) {
      const rel = copyJson(theme, "themes", (k, parent) => k === "css" || parent === "fonts");
      m.themes = { [path.basename(theme, ".json")]: rel };
    }
    if (Array.isArray(p.customScenes)) {
      for (const c of p.customScenes as Record<string, unknown>[]) {
        const f = local(c?.file);
        if (!f) continue;
        const sub = `scenes/${String(c.id ?? path.basename(f, path.extname(f))).replace(/[^\w.-]+/g, "-")}`;
        const rel = copyTo(f, sub);
        // The files the scene uses by relative path come along: next to it when they are below
        // its folder, otherwise into files/ with the reference rewritten.
        let html = readFileSync(f, "utf8");
        const moved = new Map<string, string>();
        for (const mm of html.matchAll(REF_ATTR)) {
          const r = (mm[1] ?? mm[2] ?? "").trim();
          if (!isRelative(r) || moved.has(r)) continue;
          const abs = path.resolve(path.dirname(f), r);
          if (!existsSync(abs) || !statSync(abs).isFile()) continue;
          const below = !path.relative(path.dirname(f), abs).startsWith("..");
          const newRel = below ? r : `files/${path.basename(abs)}`;
          const dest = path.join(root, sub, newRel);
          mkdirSync(path.dirname(dest), { recursive: true });
          cpSync(abs, dest);
          copied.push(path.relative(root, dest).split(path.sep).join("/"));
          moved.set(r, newRel);
        }
        for (const [from, to] of moved) if (from !== to) html = html.split(from).join(to);
        writeFileSync(path.join(root, rel), html);
        (m.scenes ??= {})[String(c.id ?? path.basename(f, path.extname(f)))] = rel;
      }
    }
    if (p.bumpers && typeof p.bumpers === "object") {
      for (const [k, b] of Object.entries(p.bumpers as Record<string, unknown>)) {
        const f = local(typeof b === "string" ? b : (b as Record<string, unknown>)?.src);
        if (f) (m.bumpers ??= {})[k] = copyTo(f, "bumpers");
      }
    }
    const music = local(typeof p.music === "string" ? p.music : (p.music as Record<string, unknown> | undefined)?.src);
    if (music) (m.music ??= {})[path.basename(music, path.extname(music))] = copyTo(music, "music");
    const kit = local(p.brandKit);
    if (kit) m.brandKit = copyJson(kit, "brand", (k, parent) => ["logo", "src", "theme", "image", "open", "close", "music"].includes(k) || parent === "fonts");
  }
  writeFileSync(path.join(root, MANIFEST), JSON.stringify(m, null, 2) + "\n");
  if (!existsSync(path.join(root, "README.md"))) {
    writeFileSync(
      path.join(root, "README.md"),
      `# ${name}\n\nA product video template for Open Product Motion (\`opm\`).\n\nAdd it to a product folder: \`opm template add <this repository's URL>\`.\nThen use it in product.json:\n\n${templateItems({ name, dir: root, manifest: m, scope: "project" }).map((i) => `- \`"${i.ref}"\` (${i.section})`).join("\n") || "- (nothing listed yet: add themes, scenes, bumpers or music to opm-template.json)"}\n`,
    );
  }
  return { dir: root, manifest: m, copied };
}

function sameFile(a: string, b: string): boolean {
  try {
    return readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}
