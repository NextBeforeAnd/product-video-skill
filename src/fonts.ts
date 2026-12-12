import { copyFileSync, readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const WEIGHTS = [400, 600, 800] as const;

interface FontFamily {
  family: string;
  pkg: string;
  license: string;
  /** Inter covers Latin, so the other families skip their Latin subsets. */
  skipLatin: boolean;
}

const INTER: FontFamily = { family: "Inter", pkg: "@fontsource/inter", license: "LICENSE-Inter.txt", skipLatin: false };
const ARABIC: FontFamily = { family: "Noto Sans Arabic", pkg: "@fontsource/noto-sans-arabic", license: "LICENSE-NotoSansArabic.txt", skipLatin: true };

/** One CJK family per video, chosen by language, so Han characters get the right regional forms. */
const CJK: Record<string, FontFamily> = {
  sc: { family: "Noto Sans SC", pkg: "@fontsource/noto-sans-sc", license: "LICENSE-NotoSansSC.txt", skipLatin: true },
  tc: { family: "Noto Sans TC", pkg: "@fontsource/noto-sans-tc", license: "LICENSE-NotoSansTC.txt", skipLatin: true },
  jp: { family: "Noto Sans JP", pkg: "@fontsource/noto-sans-jp", license: "LICENSE-NotoSansJP.txt", skipLatin: true },
  kr: { family: "Noto Sans KR", pkg: "@fontsource/noto-sans-kr", license: "LICENSE-NotoSansKR.txt", skipLatin: true },
};

/** Families in CSS fallback order for a language. Each one is only shipped when the text needs it. */
function familyOrder(language: string): FontFamily[] {
  const cjk = language === "ja" ? CJK.jp! : language === "ko" ? CJK.kr! : language === "zh-TW" ? CJK.tc! : CJK.sc!;
  return [INTER, ARABIC, cjk];
}

/** True when the text has characters Inter cannot draw (CJK, full-width forms and the like). */
export function needsCjkFont(text: string): boolean {
  return /[⺀-鿿가-힣豈-﫿︰-﹏＀-￯]/u.test(text);
}

interface Chunk {
  file: string;
  name: string;
  ranges: [number, number][];
}

function parseRanges(s: string): [number, number][] {
  return s.split(",").map((part) => {
    const [a, b] = part.trim().replace(/^U\+/i, "").split("-");
    const lo = parseInt(a!, 16);
    return [lo, b ? parseInt(b, 16) : lo];
  });
}

function pkgRoot(pkg: string): string {
  return path.dirname(require.resolve(`${pkg}/package.json`));
}

function chunks(pkg: string, weight: number): Chunk[] {
  const root = pkgRoot(pkg);
  const css = readFileSync(path.join(root, `${weight}.css`), "utf8");
  const out: Chunk[] = [];
  for (const block of css.split("@font-face").slice(1)) {
    const file = block.match(/url\(\.\/files\/([^)]+\.woff2)\)/)?.[1];
    const range = block.match(/unicode-range:\s*([^;]+);/)?.[1];
    if (file && range) out.push({ file: path.join(root, "files", file), name: file, ranges: parseRanges(range) });
  }
  return out;
}

const fmt = (ranges: [number, number][]) =>
  ranges.map(([lo, hi]) => (lo === hi ? `U+${lo.toString(16)}` : `U+${lo.toString(16)}-${hi.toString(16)}`)).join(",");

export interface PreparedFonts {
  /** @font-face rules, paths relative to the project root. */
  css: string;
  /** Families with at least one face, in fallback order, for font-family. */
  families: string[];
}

/**
 * Copy only the font subset files that cover the characters in `text` into `<projectDir>/fonts/`
 * (Inter's Latin subset always, since numbers and badges use it) and return the @font-face CSS.
 */
export function prepareFonts(text: string, projectDir: string, language = "en"): PreparedFonts {
  const codes = new Set<number>();
  for (const ch of text + "0123456789") codes.add(ch.codePointAt(0)!);
  const fontDir = path.join(projectDir, "fonts");
  mkdirSync(fontDir, { recursive: true });
  const rules: string[] = [];
  const families: string[] = [];
  const covered = (c: Chunk, code: number) => c.ranges.some(([lo, hi]) => code >= lo && code <= hi);
  for (const fam of familyOrder(language)) {
    let used = false;
    for (const weight of WEIGHTS) {
      for (const c of chunks(fam.pkg, weight)) {
        if (fam.skipLatin && /-latin(-ext)?-/.test(c.name)) continue;
        const always = fam.family === "Inter" && /-latin-\d/.test(c.name);
        if (!always && ![...codes].some((code) => covered(c, code))) continue;
        copyFileSync(c.file, path.join(fontDir, c.name));
        rules.push(`      @font-face { font-family: "${fam.family}"; font-weight: ${weight}; src: url("fonts/${c.name}") format("woff2"); unicode-range: ${fmt(c.ranges)}; }`);
        used = true;
      }
    }
    // Later families only need the characters this one cannot draw.
    if (used) for (const c of chunks(fam.pkg, 400)) for (const code of [...codes]) if (covered(c, code)) codes.delete(code);
    if (used) {
      copyFileSync(path.join(pkgRoot(fam.pkg), "LICENSE"), path.join(fontDir, fam.license));
      families.push(fam.family);
    }
  }
  return {
    css: `\n      /* Fonts (SIL Open Font License 1.1): only the subsets this video uses. */\n${rules.join("\n")}\n`,
    families,
  };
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
  clips?: { caption?: string }[];
  variants?: { name: string; note?: string }[];
  steps?: { text: string }[];
  box?: { items: string[] };
  dimensions?: { width?: string; height?: string; depth?: string; weight?: string };
  promo?: { text: string; detail?: string };
  reviews?: { text: string; author?: string; source?: string }[];
  certs?: { name: string; note?: string }[];
  compare?: { columns: string[]; rows: { label: string; values: string[] }[] };
  beforeAfter?: { caption?: string };
  customScenes?: { text: Record<string, string> }[];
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
    ...(p.clips ?? []).map((c) => c.caption),
    ...(p.variants ?? []).flatMap((v) => [v.name, v.note]),
    ...(p.steps ?? []).map((x) => x.text),
    ...(p.box?.items ?? []),
    ...Object.values(p.dimensions ?? {}).filter((v) => typeof v === "string"),
    p.promo?.text,
    p.promo?.detail,
    ...(p.reviews ?? []).flatMap((r) => [r.text, r.author, r.source]),
    ...(p.certs ?? []).flatMap((c) => [c.name, c.note]),
    ...(p.compare ? [...p.compare.columns, ...p.compare.rows.flatMap((r) => [r.label, ...r.values])] : []),
    p.beforeAfter?.caption,
    ...(p.customScenes ?? []).flatMap((c) => Object.values(c.text)),
    "0123456789 ·/–",
  ]
    .filter(Boolean)
    .join("\n");
}
