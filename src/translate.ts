// `opm translate`: the product's text in other languages, written by a language model you choose
// (Claude, or any OpenAI-compatible chat endpoint, such as a model running on your own computer),
// into product.json "translations". Each translation is marked "machineTranslated" until someone
// who reads the language has checked it; numbers are compared with the original so a changed or
// lost figure is pointed out. Only text is sent: no photos, no paths, no settings.
import Anthropic from "@anthropic-ai/sdk";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { readJson } from "./json.ts";
import { LANGUAGES, type Language } from "./schema.ts";

export class TranslateError extends Error {}

/** Fields whose text is translated (as in schema.ts TRANSLATABLE, without the brand: names stay as written). */
const FIELDS = ["name", "tagline", "features", "specs", "cta", "labels", "images", "variants", "steps", "box", "dimensions", "promo", "clips", "reviews", "certs", "compare", "beforeAfter", "customScenes", "hashtags", "voiceover"];
/** Keys that hold files, links, names of people or settings, never text to translate. */
const SKIP_KEYS = new Set(["src", "file", "image", "logo", "mark", "url", "href", "poster", "color", "colors", "after", "id", "engine", "voice", "model", "command", "instructions", "author", "source", "sku", "detail", "rating", "highlight", "sound", "start", "duration", "qrLogo", "speed", "volume", "duck"]);

export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  "zh-CN": "Simplified Chinese",
  "zh-TW": "Traditional Chinese (Taiwan)",
  ja: "Japanese",
  ko: "Korean",
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  ru: "Russian",
  ar: "Arabic",
};

const isText = (s: string) =>
  /\p{L}/u.test(s) && !/^(https?:\/\/|www\.)\S+$/i.test(s) && !/^\S+@\S+\.\S+$/.test(s) && !/^#[0-9a-f]{3,8}$/i.test(s) && !/\.(png|jpe?g|webp|gif|svg|mp4|mov|m4v|webm|mkv|html?|json|css|mp3|m4a|aac|wav|ogg)$/i.test(s);

/** The text to translate, keyed by its path in product.json ("features.0", "specs.1.value"). */
export function collectTexts(raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (v: unknown, p: string, key: string) => {
    if (SKIP_KEYS.has(key)) return;
    if (typeof v === "string") {
      if (isText(v)) out[p] = v;
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}.${i}`, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`, k);
  };
  for (const f of FIELDS) if (raw[f] !== undefined) walk(raw[f], f, f);
  // voiceover: only the lines of the script are text
  for (const k of Object.keys(out)) if (k.startsWith("voiceover.") && !k.startsWith("voiceover.script.")) delete out[k];
  // the name of who speaks in a clip stays as it is; their title is text
  for (const k of Object.keys(out)) if (/^clips\.\d+\.speaker(\.name)?$/.test(k)) delete out[k];
  return out;
}

/**
 * The translation object for product.json: the translated strings at their paths. Arrays of
 * objects keep their positions ({} where nothing is translated); arrays of strings are complete.
 */
export function buildTranslation(raw: Record<string, unknown>, texts: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [p, value] of Object.entries(texts)) {
    const parts = p.split(".");
    let src: unknown = raw;
    let dst: Record<string, unknown> | unknown[] = out;
    parts.forEach((part, i) => {
      const key: string | number = Array.isArray(src) ? Number(part) : part;
      const last = i === parts.length - 1;
      const next = (src as Record<string, unknown>)?.[key as string];
      if (last) {
        (dst as Record<string, unknown>)[key as string] = value;
        return;
      }
      let child = (dst as Record<string, unknown>)[key as string] as Record<string, unknown> | unknown[] | undefined;
      if (!child) {
        if (Array.isArray(next)) {
          // strings stay complete (an untranslated item keeps the original); objects become {} placeholders
          child = next.map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? {} : x));
        } else child = {};
        (dst as Record<string, unknown>)[key as string] = child;
      }
      dst = child;
      src = next;
    });
  }
  return out;
}

const NUM = /\d+(?:[.,]\d+)*/g;

/** Numbers of the original that the translation lost or changed, as "path: 750" lines. */
export function numberIssues(orig: Record<string, string>, done: Record<string, string>): string[] {
  const issues: string[] = [];
  for (const [p, s] of Object.entries(orig)) {
    const t = done[p];
    if (t === undefined) {
      issues.push(`${p}: not translated`);
      continue;
    }
    const want = (s.match(NUM) ?? []).map((n) => n.replace(/,/g, ""));
    const have = (t.match(NUM) ?? []).map((n) => n.replace(/,/g, ""));
    const missing = want.filter((n) => {
      const i = have.indexOf(n);
      if (i < 0) return true;
      have.splice(i, 1);
      return false;
    });
    if (missing.length) issues.push(`${p}: ${missing.join(", ")} not found in "${t}"`);
  }
  return issues;
}

export interface Engine {
  /** "anthropic" uses the Claude API; everything else speaks the OpenAI chat completions API. */
  engine: "anthropic" | "openai";
  model: string;
  url?: string;
  /** Provider name for messages (doubao, grok, ...); absent for anthropic and plain openai. */
  provider?: string;
  /** Environment variable that holds the key, read first (then OPM_LLM_API_KEY). */
  keyEnv?: string;
  /** Send response_format json_object (only where the provider is known to take it). */
  jsonMode?: boolean;
}

export const DEFAULT_CLAUDE_MODEL = "claude-opus-5-5";
export const DEFAULT_OPENAI_URL = "https://api.openai.com/v1/chat/completions";

/**
 * Model providers with an OpenAI-compatible chat completions endpoint, by --engine name. The
 * default models are the ones the providers' own documentation used as of December 2026 and
 * accept images; providers rename models often, so pass --model with the one your account has.
 */
export const PROVIDERS: Record<string, { label: string; url: string; keyEnv: string; model: string; docs: string }> = {
  doubao: { label: "Doubao (Volcengine Ark)", url: "https://ark.cn-beijing.volces.com/api/v3/chat/completions", keyEnv: "ARK_API_KEY", model: "doubao-seed-2-2-turbo-261215", docs: "https://www.volcengine.com/docs/82379/1330626" },
  grok: { label: "Grok (xAI)", url: "https://api.x.ai/v1/chat/completions", keyEnv: "XAI_API_KEY", model: "grok-4.7", docs: "https://docs.x.ai/developers/model-capabilities/legacy/chat-completions" },
  gemini: { label: "Gemini (Google)", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", keyEnv: "GEMINI_API_KEY", model: "gemini-3.8-flash", docs: "https://ai.google.dev/gemini-api/docs/openai" },
  qwen: { label: "Qwen (Alibaba Cloud Model Studio)", url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", keyEnv: "DASHSCOPE_API_KEY", model: "qwen-vl-max", docs: "https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope" },
};

export const ENGINE_NAMES = ["anthropic", "openai", ...Object.keys(PROVIDERS)] as const;

/** Which model to use: --engine/--model/--url, else OPM_LLM_* variables, else Claude. */
export function resolveEngine(o: { engine?: string; model?: string; url?: string }, env: NodeJS.ProcessEnv = process.env): Engine {
  const url = o.url ?? env.OPM_LLM_URL;
  const engine = (o.engine ?? env.OPM_LLM_ENGINE ?? (url ? "openai" : "anthropic")) as string;
  const preset = PROVIDERS[engine];
  if (preset) {
    return { engine: "openai", provider: engine, model: o.model ?? env.OPM_LLM_MODEL ?? preset.model, url: url ?? preset.url, keyEnv: preset.keyEnv };
  }
  if (engine !== "anthropic" && engine !== "openai") throw new TranslateError(`--engine must be one of ${ENGINE_NAMES.join(", ")}, got "${engine}"`);
  const model = o.model ?? env.OPM_LLM_MODEL ?? (engine === "anthropic" ? DEFAULT_CLAUDE_MODEL : undefined);
  if (!model) throw new TranslateError("an OpenAI-compatible endpoint needs a model name: --model NAME (or OPM_LLM_MODEL)");
  return engine === "openai" ? { engine, model, url: url ?? DEFAULT_OPENAI_URL, keyEnv: "OPM_LLM_API_KEY or OPENAI_API_KEY", jsonMode: true } : { engine, model };
}

/** The key for an OpenAI-compatible engine: its provider's variable (or OPENAI_API_KEY), with OPM_LLM_API_KEY. */
export function engineKey(e: Engine, env: NodeJS.ProcessEnv = process.env): string | undefined {
  // plain openai keeps its order: OPM_LLM_API_KEY, then OPENAI_API_KEY
  if (!e.provider) return env.OPM_LLM_API_KEY ?? env.OPENAI_API_KEY;
  return (e.keyEnv ? env[e.keyEnv] : undefined) ?? env.OPM_LLM_API_KEY;
}

/** A clear message for an HTTP error from an OpenAI-compatible engine. */
export function httpError(e: Engine, status: number, body: string): string {
  const who = e.provider ? PROVIDERS[e.provider]!.label : e.url;
  if (status === 401 || status === 403) return `${who} refused the key (HTTP ${status}). Set ${e.keyEnv ?? "OPM_LLM_API_KEY"} in the environment`;
  if (status === 404) return `${who} answered HTTP 404: check the model name "${e.model}" (--model) and the URL ${e.url}: ${body.slice(0, 200)}`;
  return `${who} answered HTTP ${status}: ${body.slice(0, 300)}`;
}

function instructions(from: Language, to: Language): string {
  return [
    `You translate the text of a short product video from ${LANGUAGE_NAMES[from]} to ${LANGUAGE_NAMES[to]}.`,
    "The input is a JSON object of strings; answer with a JSON object with exactly the same keys, each value translated.",
    "Rules:",
    "- Translate what is written, faithfully. Do not add, remove or soften facts, claims, figures or promises.",
    "- Keep every number exactly as written, in digits. Keep model numbers, SKUs, product and brand names, e-mail addresses and links unchanged.",
    "- Units may use the usual way of writing them in the target language, with the same number (750 ml can become 750 毫升).",
    "- This text is shown on screen for a few seconds: keep each item about as short as the original. Product names and headings stay short.",
    "- Keys ending in a number inside \"hashtags\" are hashtags: translate the words and keep them as one word without spaces or #.",
    "- Keys starting with \"voiceover.script\" are spoken aloud: write them the way they should be read.",
  ].join("\n");
}

/** Ask the model for the translation of `texts` (path -> text). */
export async function askModel(texts: Record<string, string>, from: Language, to: Language, e: Engine): Promise<Record<string, string>> {
  const keys = Object.keys(texts);
  const body = JSON.stringify(texts, null, 1);
  let out: string;
  if (e.engine === "anthropic") {
    const client = new Anthropic();
    const schema = { type: "object", properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])), required: keys, additionalProperties: false };
    let res;
    try {
      res = await client.beta.messages.create({
        model: e.model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: instructions(from, to),
        messages: [{ role: "user", content: body }],
        output_config: { format: { type: "json_schema", schema } },
      });
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw new TranslateError("Claude refused the credentials. Sign in with `ant auth login`, or set ANTHROPIC_API_KEY");
      if (err instanceof Anthropic.RateLimitError) throw new TranslateError("Claude is rate limiting this account; try again in a minute");
      if (err instanceof Anthropic.APIError) throw new TranslateError(`Claude API error ${err.status ?? ""}: ${err.message}`);
      if (err instanceof Error && /credentials|api key|apiKey|authToken/i.test(err.message)) throw new TranslateError("no Claude credentials found. Sign in with `ant auth login`, or set ANTHROPIC_API_KEY (or use --engine openai with --url)");
      throw err;
    }
    if (res.stop_reason === "refusal") throw new TranslateError(`the model declined to translate this text${res.stop_details?.explanation ? `: ${res.stop_details.explanation}` : ""}`);
    if (res.stop_reason === "max_tokens") throw new TranslateError("the translation was cut off (too much text in one product)");
    out = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } else {
    const key = engineKey(e);
    if (!key && e.provider) throw new TranslateError(`no key for ${PROVIDERS[e.provider]!.label}: set ${e.keyEnv} in the environment (never in product.json)`);
    let r: Response;
    try {
      r = await fetch(e.url!, {
        method: "POST",
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({
          model: e.model,
          ...(e.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: instructions(from, to) },
            { role: "user", content: body },
          ],
        }),
      });
    } catch (err) {
      throw new TranslateError(`could not reach ${e.url}: ${(err as Error).message}`);
    }
    if (!r.ok) throw new TranslateError(httpError(e, r.status, await r.text()));
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    out = j.choices?.[0]?.message?.content ?? "";
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
  } catch {
    throw new TranslateError(`the model did not answer with JSON: ${out.slice(0, 200)}`);
  }
  const result: Record<string, string> = {};
  for (const k of keys) {
    const v = (parsed as Record<string, unknown>)[k];
    if (typeof v === "string" && v.trim()) result[k] = v.trim();
  }
  // hashtags are one word each
  for (const k of keys) if (k.startsWith("hashtags.") && result[k]) result[k] = result[k]!.replace(/^#/, "").replace(/\s+/g, "");
  return result;
}

export interface TranslateResult {
  lang: Language;
  count: number;
  issues: string[];
  skipped?: string;
  /** What was written under translations.<lang>. */
  translation?: Record<string, unknown>;
}

/**
 * Translate a product.json into `to` and write the translations into the file. Languages that
 * already have a translation are left alone unless `force`.
 */
export async function translateProduct(
  file: string,
  to: Language[],
  o: { engine?: string; model?: string; url?: string; force?: boolean; dryRun?: boolean; log?: (s: string) => void; ask?: typeof askModel } = {},
): Promise<TranslateResult[]> {
  const log = o.log ?? console.log;
  const abs = path.resolve(file);
  const raw = readJson(abs) as Record<string, unknown>;
  const from = ((raw.language as Language) ?? "en") as Language;
  for (const l of to) if (!(LANGUAGES as readonly string[]).includes(l)) throw new TranslateError(`unknown language "${l}". Use ${LANGUAGES.join(", ")}`);
  const engine = resolveEngine(o);
  const texts = collectTexts(raw);
  if (!Object.keys(texts).length) throw new TranslateError(`${file} has no text to translate`);
  const existing = (raw.translations && typeof raw.translations === "object" ? raw.translations : {}) as Record<string, unknown>;
  const results: TranslateResult[] = [];
  const ask = o.ask ?? askModel;
  for (const lang of to) {
    if (lang === from) {
      results.push({ lang, count: 0, issues: [], skipped: "the product is written in this language" });
      continue;
    }
    if (existing[lang] && !o.force) {
      results.push({ lang, count: 0, issues: [], skipped: "already translated (--force to translate again)" });
      continue;
    }
    log(`translating ${Object.keys(texts).length} text(s) from ${from} to ${lang} with ${engine.model} ...`);
    const done = await ask(texts, from, lang, engine);
    const issues = numberIssues(texts, done);
    const t = buildTranslation(raw, { ...texts, ...done });
    const translation = {
      ...t,
      machineTranslated: { by: engine.model, on: new Date().toISOString().slice(0, 10), ...(issues.length ? { check: issues } : {}) },
    };
    existing[lang] = translation;
    results.push({ lang, count: Object.keys(done).length, issues, translation });
  }
  if (!o.dryRun && results.some((r) => !r.skipped)) {
    raw.translations = existing;
    writeFileSync(abs, JSON.stringify(raw, null, 2) + "\n");
  }
  return results;
}
