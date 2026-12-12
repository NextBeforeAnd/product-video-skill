// What a product's videos were made from, so `batch --changed-only` can skip products whose
// product.json, files, brand kit, theme and options have not changed since the last run.
import { createHash } from "node:crypto";
import { readJson } from "./json.ts";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export const STATE_FILE = ".opm-state.json";

/** Every file path a validated product refers to (images, footage, fonts, music, theme, scenes). */
function filesOf(v: unknown, out: Set<string>) {
  if (Array.isArray(v)) for (const x of v) filesOf(x, out);
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if ((k === "absPath" || k === "file") && typeof x === "string" && path.isAbsolute(x)) out.add(x);
      else filesOf(x, out);
    }
  }
}

/** A hash of the products (as validated), the files they use, the options and the tool version. */
export function fingerprint(products: unknown[], options: Record<string, unknown>, toolVersion: string, extraFiles: string[] = []): string {
  const files = new Set<string>(extraFiles);
  filesOf(products, files);
  // Files next to a custom scene may be referenced from its HTML: include its folder.
  for (const f of [...files]) {
    if (/\.html?$/i.test(f)) for (const n of readdirSync(path.dirname(f))) files.add(path.join(path.dirname(f), n));
  }
  const stats = [...files].sort().map((f) => {
    try {
      const s = statSync(f);
      return s.isFile() ? `${f}|${s.size}|${s.mtimeMs}` : `${f}|dir`;
    } catch {
      return `${f}|missing`;
    }
  });
  const h = createHash("sha256");
  h.update(JSON.stringify({ toolVersion, options, products, stats }));
  return h.digest("hex");
}

export interface SavedState<Row> {
  fingerprint: string;
  row: Row;
}

export function readState<Row>(dir: string): SavedState<Row> | undefined {
  const f = path.join(dir, STATE_FILE);
  if (!existsSync(f)) return undefined;
  try {
    return readJson(f) as SavedState<Row>;
  } catch {
    return undefined;
  }
}

export function writeState<Row>(dir: string, s: SavedState<Row>) {
  writeFileSync(path.join(dir, STATE_FILE), JSON.stringify(s, null, 2) + "\n");
}
