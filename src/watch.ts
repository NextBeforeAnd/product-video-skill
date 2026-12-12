// Watch folder: look at a folder every few seconds; when product folders (or product spreadsheets)
// are added or changed and the files have stopped changing, make the videos for just those products.
// Polling, not file system events, so it behaves the same on every system and on network drives.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, rmSync } from "node:fs";
import { readJson } from "./json.ts";
import path from "node:path";

export const WATCH_STATE = ".opm-watch.json";
const TABLE = /\.(csv|tsv|xlsx)$/i;
const IMAGE = /\.(png|jpe?g|webp)$/i;

/** size and modification time of every file under `root`, skipping hidden folders and `skip`. */
export function snapshot(root: string, skip: string[] = []): Map<string, string> {
  const out = new Map<string, string>();
  const skipAbs = skip.map((s) => path.resolve(s));
  const walk = (dir: string, depth: number) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const abs = path.join(dir, e.name);
      if (skipAbs.some((s) => abs === s || abs.startsWith(s + path.sep))) continue;
      if (e.isDirectory()) {
        if (depth < 6) walk(abs, depth + 1);
      } else if (e.isFile()) {
        try {
          const s = statSync(abs);
          out.set(abs, `${s.size}|${s.mtimeMs}`);
        } catch {
          // removed while looking
        }
      }
    }
  };
  walk(path.resolve(root), 0);
  return out;
}

export function sameSnapshot(a: Map<string, string>, b: Map<string, string>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}

export interface WatchState {
  /** Per spreadsheet in the folder: its size|mtime when imported, and the product folders it wrote. */
  tables: Record<string, { stamp: string; folders: string[] }>;
}

export function readWatchState(out: string): WatchState {
  const f = path.join(out, WATCH_STATE);
  try {
    return readJson(f) as WatchState;
  } catch {
    return { tables: {} };
  }
}

export function writeWatchState(out: string, s: WatchState) {
  writeFileSync(path.join(out, WATCH_STATE), JSON.stringify(s, null, 2) + "\n");
}

/** Spreadsheets at the top of the folder that are new or changed since they were last imported. */
export function changedTables(root: string, state: WatchState): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isFile() && TABLE.test(e.name) && !e.name.startsWith("~$") && !e.name.startsWith("."))
    .map((e) => e.name)
    .filter((n) => {
      const s = statSync(path.join(root, n));
      return state.tables[n]?.stamp !== `${s.size}|${s.mtimeMs}`;
    })
    .sort();
}

/**
 * Before a changed spreadsheet is imported again, its own earlier product.json files are removed so
 * the import can write them anew; product folders it did not write are never touched.
 */
export function clearTableProducts(root: string, table: string, state: WatchState) {
  for (const f of state.tables[table]?.folders ?? []) rmSync(path.join(root, f, "product.json"), { force: true });
}

export function recordTable(root: string, table: string, folders: string[], state: WatchState) {
  const s = statSync(path.join(root, table));
  state.tables[table] = { stamp: `${s.size}|${s.mtimeMs}`, folders };
}

/** Product folders (with product.json) and folders that hold photos but no product.json yet. */
export function scanProducts(root: string): { ready: string[]; waiting: string[] } {
  const ready: string[] = [];
  const waiting: string[] = [];
  for (const e of readdirSync(root, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules" || e.name === "opm-templates") continue;
    const dir = path.join(root, e.name);
    if (existsSync(path.join(dir, "product.json"))) ready.push(e.name);
    else if (readdirSync(dir).some((f) => IMAGE.test(f)) || existsSync(path.join(dir, "images"))) waiting.push(e.name);
  }
  return { ready: ready.sort(), waiting: waiting.sort() };
}
