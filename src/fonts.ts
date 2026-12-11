import { copyFileSync, readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const CJK_WEIGHTS = [400, 600, 800] as const;

/** True when the text has characters Inter cannot draw (CJK, full-width forms and the like). */
export function needsCjkFont(text: string): boolean {
  return /[⺀-鿿가-힣豈-﫿︰-﹏＀-￯]/u.test(text);
}

interface Chunk {
  file: string;
  ranges: [number, number][];
}

function parseRanges(s: string): [number, number][] {
  return s.split(",").map((part) => {
    const [a, b] = part.trim().replace(/^U\+/i, "").split("-");
    const lo = parseInt(a!, 16);
    return [lo, b ? parseInt(b, 16) : lo];
  });
}

function chunks(weight: number): Chunk[] {
  const root = path.dirname(require.resolve("@fontsource/noto-sans-sc/package.json"));
  const css = readFileSync(path.join(root, `${weight}.css`), "utf8");
  const out: Chunk[] = [];
  for (const block of css.split("@font-face").slice(1)) {
    const file = block.match(/url\(\.\/files\/([^)]+\.woff2)\)/)?.[1];
    const range = block.match(/unicode-range:\s*([^;]+);/)?.[1];
    if (file && range) out.push({ file: path.join(root, "files", file), ranges: parseRanges(range) });
  }
  return out;
}

/**
 * Copy only the Noto Sans SC subset files that cover the characters in `text` into
 * `<projectDir>/fonts/`, and return the matching @font-face CSS. Empty when no CJK text.
 */
export function prepareCjkFonts(text: string, projectDir: string): string {
  if (!needsCjkFont(text)) return "";
  const codes = new Set<number>();
  for (const ch of text) codes.add(ch.codePointAt(0)!);
  const fontDir = path.join(projectDir, "fonts");
  mkdirSync(fontDir, { recursive: true });
  const rules: string[] = [];
  for (const weight of CJK_WEIGHTS) {
    for (const c of chunks(weight)) {
      if (![...codes].some((code) => c.ranges.some(([lo, hi]) => code >= lo && code <= hi))) continue;
      const name = path.basename(c.file);
      copyFileSync(c.file, path.join(fontDir, name));
      const range = c.ranges.map(([lo, hi]) => (lo === hi ? `U+${lo.toString(16)}` : `U+${lo.toString(16)}-${hi.toString(16)}`)).join(",");
      rules.push(`      @font-face { font-family: "Noto Sans SC"; font-weight: ${weight}; src: url("fonts/${name}") format("woff2"); unicode-range: ${range}; }`);
    }
  }
  const root = path.dirname(require.resolve("@fontsource/noto-sans-sc/package.json"));
  copyFileSync(path.join(root, "LICENSE"), path.join(fontDir, "LICENSE-NotoSansSC.txt"));
  return `\n      /* Noto Sans SC (SIL Open Font License 1.1): only the subsets this video uses. */\n${rules.join("\n")}\n`;
}

/** All text that can appear on screen, for font subsetting. */
export function screenText(p: {
  name: string;
  sku?: string;
  tagline?: string;
  brand: { name?: string };
  details: { caption?: string }[];
  features: string[];
  specs: { label: string; value: string }[];
  cta?: { headline: string; detail?: string };
  labels: object;
}): string {
  return [
    p.name,
    p.sku,
    p.tagline,
    p.brand.name,
    ...p.details.map((d) => d.caption),
    ...p.features,
    ...p.specs.flatMap((s) => [s.label, s.value]),
    p.cta?.headline,
    p.cta?.detail,
    ...(Object.values(p.labels) as string[]),
  ]
    .filter(Boolean)
    .join("\n");
}
