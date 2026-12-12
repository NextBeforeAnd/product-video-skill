import { readFileSync } from "node:fs";

/** Read a JSON file. A leading byte order mark (Windows Notepad, PowerShell 5 "Set-Content -Encoding UTF8") is ignored. */
export function readJson(file: string): unknown {
  const s = readFileSync(file, "utf8");
  return JSON.parse(s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
}
