// `opm fetch <link>... --out footage/`: download footage from links into a folder, for `opm footage`
// and `opm recap`. Takes direct file links and the share links of Google Drive and Dropbox (turned
// into their download links); a .txt file with one link a line works too. Cloud drives that need a
// sign-in to download (Baidu Netdisk, Aliyun Drive, Quark...) are named, with what to do instead.
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { VIDEO_EXTENSIONS } from "./schema.ts";

export class FetchError extends Error {}

/** Drives whose share links only download after signing in, or through their own app. */
const SIGN_IN: [RegExp, string][] = [
  [/(^|\.)pan\.baidu\.com$|(^|\.)yun\.baidu\.com$/i, "Baidu Netdisk"],
  [/(^|\.)(aliyundrive|alipan)\.com$/i, "Aliyun Drive"],
  [/(^|\.)pan\.quark\.cn$/i, "Quark Drive"],
  [/(^|\.)115\.com$|(^|\.)115cdn\.com$/i, "115"],
  [/(^|\.)share\.weiyun\.com$/i, "Weiyun"],
  [/(^|\.)lanzou[a-z]*\.com$/i, "Lanzou"],
];

/** The link to download, for share links of drives that have a public download link. */
export function downloadUrl(link: string): string {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    throw new FetchError(`not a link: ${link}`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new FetchError(`only http and https links: ${link}`);
  for (const [re, name] of SIGN_IN) {
    if (re.test(u.hostname)) {
      throw new FetchError(`${name} share links need a sign-in to download, so opm cannot fetch ${link}. Download the files with the ${name} app, or share them from Google Drive, Dropbox or OneDrive as "anyone with the link", or put them on a web server`);
    }
  }
  // Google Drive: /file/d/ID/view or open?id=ID
  if (/(^|\.)drive\.google\.com$/i.test(u.hostname)) {
    const id = u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get("id");
    if (!id) throw new FetchError(`a Google Drive folder cannot be fetched as one file; share each video, or download the folder as a .zip: ${link}`);
    return `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`;
  }
  // Dropbox: dl=0 shows a page; dl=1 is the file
  if (/(^|\.)dropbox\.com$/i.test(u.hostname)) {
    u.searchParams.set("dl", "1");
    return u.toString();
  }
  return u.toString();
}

/** Links from the arguments: links, and .txt files with one link a line (# for comments). */
export function readLinks(args: string[]): string[] {
  const out: string[] = [];
  for (const a of args) {
    if (/^https?:\/\//i.test(a)) out.push(a);
    else if (existsSync(a) && statSync(a).isFile()) {
      for (const line of readFileSync(a, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
        const l = line.trim();
        if (l && !l.startsWith("#")) out.push(...(l.match(/https?:\/\/\S+/gi) ?? []));
      }
    } else throw new FetchError(`not a link or a file of links: ${a}`);
  }
  return [...new Set(out)];
}

/** File name from Content-Disposition (filename* first), else the link's last path part. */
export function fileName(disposition: string | null, link: string, type: string | null): string {
  let name = "";
  const star = disposition?.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/);
  const plain = disposition?.match(/filename\s*=\s*"?([^";]+)"?/);
  if (star) {
    try {
      name = decodeURIComponent(star[1]!.trim());
    } catch {
      name = star[1]!.trim();
    }
  } else if (plain) name = plain[1]!.trim();
  if (!name) {
    try {
      name = decodeURIComponent(new URL(link).pathname.split("/").filter(Boolean).pop() ?? "");
    } catch {
      name = "";
    }
  }
  name = path.basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_").replace(/^\.+/, "").slice(0, 120) || "clip";
  if (!path.extname(name)) name += type?.includes("quicktime") ? ".mov" : type?.includes("webm") ? ".webm" : ".mp4";
  return name;
}

function freeName(dir: string, name: string): string {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let n = name;
  for (let i = 2; existsSync(path.join(dir, n)); i++) n = `${stem}-${i}${ext}`;
  return n;
}

export interface Fetched {
  link: string;
  file?: string;
  bytes?: number;
  error?: string;
}

/** Download each link into `dir`, one after another. A link that fails is reported, the rest go on. */
export async function fetchFootage(links: string[], dir: string, log: (s: string) => void = console.log, maxBytes = 4 * 1024 ** 3): Promise<Fetched[]> {
  mkdirSync(dir, { recursive: true });
  const out: Fetched[] = [];
  for (const link of links) {
    try {
      const url = downloadUrl(link);
      const res = await fetch(url, { redirect: "follow" });
      if (!res.ok || !res.body) throw new FetchError(`HTTP ${res.status}`);
      const type = res.headers.get("content-type");
      if (type && /text\/html/i.test(type)) throw new FetchError("the link opens a web page, not a file (a sign-in or preview page?). Use the file's direct download link");
      const name = freeName(dir, fileName(res.headers.get("content-disposition"), url, type));
      if (!(VIDEO_EXTENSIONS as readonly string[]).includes(path.extname(name).toLowerCase())) throw new FetchError(`"${name}" is not a video file (${VIDEO_EXTENSIONS.join(", ")})`);
      const total = Number(res.headers.get("content-length") ?? 0);
      if (total > maxBytes) throw new FetchError(`${(total / 1024 ** 3).toFixed(1)} GB is more than the ${(maxBytes / 1024 ** 3).toFixed(0)} GB limit`);
      const dest = path.join(dir, name);
      const part = `${dest}.part`;
      let got = 0;
      const count = new Transform({
        transform(chunk: Buffer, _e, cb) {
          got += chunk.length;
          if (got > maxBytes) return cb(new FetchError(`more than the ${(maxBytes / 1024 ** 3).toFixed(0)} GB limit`));
          cb(null, chunk);
        },
      });
      try {
        await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(part));
      } catch (e) {
        rmSync(part, { force: true });
        throw e;
      }
      renameSync(part, dest);
      log(`✓ ${name} (${(got / 1048576).toFixed(1)} MB)`);
      out.push({ link, file: dest, bytes: got });
    } catch (e) {
      const msg = e instanceof FetchError ? e.message : `could not download: ${(e as Error).message}`;
      log(`✗ ${link}: ${msg}`);
      out.push({ link, error: msg });
    }
  }
  return out;
}
