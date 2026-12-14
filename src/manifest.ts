// A generated project remembers which files opm wrote (and their hashes) in .opm-files.json, so a
// later run can tell a folder it may simply write again from one that someone has edited by hand.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export const MANIFEST = ".opm-files.json";

function hash(file: string): string {
  return createHash("sha1").update(readFileSync(file)).digest("hex");
}

function walk(dir: string, rel = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(dir, r));
    else if (e.isFile() && r !== MANIFEST) out.push(r);
  }
  return out;
}

/** Record the files written into the project folder since `since` (ms), so files that were there before are never claimed. */
export function writeManifest(dir: string, version: string, since: number): void {
  const files: Record<string, string> = {};
  for (const r of walk(dir).sort()) {
    const f = path.join(dir, r);
    if (statSync(f).mtimeMs >= since - 2000) files[r] = hash(f);
  }
  writeFileSync(path.join(dir, MANIFEST), JSON.stringify({ opm: version, files }, null, 2) + "\n");
}

function readManifest(dir: string): Record<string, string> | undefined {
  try {
    const j = JSON.parse(readFileSync(path.join(dir, MANIFEST), "utf8")) as { files?: Record<string, string> };
    return j.files && typeof j.files === "object" ? j.files : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Files opm wrote that were changed or deleted since, or undefined when the folder has no record
 * (not made by opm 0.9 or later). Files added next to them (HyperFrames caches, your notes) do not count.
 */
export function editedFiles(dir: string): string[] | undefined {
  const files = readManifest(dir);
  if (!files) return undefined;
  return Object.entries(files)
    .filter(([r, h]) => {
      const f = path.join(dir, r);
      return !existsSync(f) || hash(f) !== h;
    })
    .map(([r]) => r);
}

/** Remove the files opm wrote last time (before writing the project again), keeping anything else. */
export function removeRecorded(dir: string): void {
  for (const r of Object.keys(readManifest(dir) ?? {})) rmSync(path.join(dir, r), { force: true });
  rmSync(path.join(dir, MANIFEST), { force: true });
}
