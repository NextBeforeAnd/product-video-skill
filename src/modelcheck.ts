// `opm models`: which model engines are set up on this computer, and a one-image test of each, so a
// wrong key, an unknown model name or a model without image input shows before a long footage review.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { askJson, FootageError } from "./footage.ts";
import { engineKey, PROVIDERS, resolveEngine, TranslateError, type Engine } from "./translate.ts";

export interface ModelCheck {
  engine: string;
  model: string;
  key: string;
  ok: boolean;
  seconds?: number;
  answer?: string;
  error?: string;
}

/** Engines that have a key (or a sign-in for Claude) in the environment. */
export function configuredEngines(env: NodeJS.ProcessEnv = process.env): string[] {
  const out: string[] = [];
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) out.push("anthropic");
  if ((env.OPENAI_API_KEY || env.OPM_LLM_API_KEY) && (env.OPM_LLM_URL || env.OPENAI_API_KEY)) out.push("openai");
  for (const [id, p] of Object.entries(PROVIDERS)) if (env[p.keyEnv]) out.push(id);
  return out;
}

const SCHEMA = { type: "object", properties: { color: { type: "string" } }, required: ["color"], additionalProperties: false };

/** Ask each engine for the color of a small red picture. */
export async function checkModels(engines: string[], o: { model?: string; url?: string } = {}): Promise<ModelCheck[]> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "opm-models-"));
  const img = path.join(dir, "red.jpg");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=64x64", "-frames:v", "1", img], { encoding: "utf8" });
  const frames = r.status === 0 ? [img] : [];
  const out: ModelCheck[] = [];
  try {
    for (const name of engines) {
      let e: Engine;
      try {
        e = resolveEngine({ engine: name, ...(engines.length === 1 ? o : {}) });
      } catch (err) {
        out.push({ engine: name, model: "-", key: "-", ok: false, error: (err as Error).message });
        continue;
      }
      const key = e.engine === "anthropic" ? "ANTHROPIC_API_KEY or ant auth login" : (e.keyEnv ?? "-");
      if (e.engine !== "anthropic" && !engineKey(e) && e.provider) {
        out.push({ engine: name, model: e.model, key, ok: false, error: `no key: set ${e.keyEnv}` });
        continue;
      }
      const t = Date.now();
      try {
        const v = (await askJson("Answer with JSON only.", frames.length ? 'What is the main color of this picture? {"color": "<one English word>"}' : 'Say {"color": "red"}', frames, SCHEMA, e)) as { color?: unknown };
        const answer = String(v.color ?? "");
        out.push({ engine: name, model: e.model, key, ok: /red/i.test(answer), seconds: (Date.now() - t) / 1000, answer, ...(/red/i.test(answer) ? {} : { error: frames.length ? "answered, but did not see the red picture: does this model take images?" : "unexpected answer" }) });
      } catch (err) {
        if (!(err instanceof FootageError || err instanceof TranslateError)) throw err;
        out.push({ engine: name, model: e.model, key, ok: false, seconds: (Date.now() - t) / 1000, error: err.message });
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}
