import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tr = await import("../../src/translate.ts");

test("agents: Claude Code and Codex load the same skill; every agent file points to AGENTS.md", () => {
  // Windows checkouts may turn line ends into CRLF
  const read = (f: string) => readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n");
  const claude = read(".claude/skills/product-video/SKILL.md");
  const codex = read(".agents/skills/product-video/SKILL.md");
  assert.equal(codex, claude, "copy .claude/skills/product-video/SKILL.md to .agents/skills/product-video/SKILL.md");
  assert.match(claude, /^---\nname: product-video\ndescription: .+\n---\n/);
  for (const f of ["CLAUDE.md", "GEMINI.md"]) assert.match(readFileSync(path.join(root, f), "utf8"), /@AGENTS\.md/, f);
  assert.ok(existsSync(path.join(root, "AGENTS.md")));
});

test("engines: provider presets resolve to their endpoint, key variable and default model", () => {
  const d = tr.resolveEngine({ engine: "doubao" }, {});
  assert.equal(d.engine, "openai");
  assert.equal(d.provider, "doubao");
  assert.match(d.url!, /^https:\/\/ark\.cn-beijing\.volces\.com\/api\/v3\/chat\/completions$/);
  assert.equal(d.keyEnv, "ARK_API_KEY");
  assert.ok(d.model);
  assert.equal(tr.resolveEngine({ engine: "grok", model: "grok-x" }, {}).model, "grok-x");
  assert.equal(tr.resolveEngine({ engine: "gemini" }, {}).keyEnv, "GEMINI_API_KEY");
  assert.equal(tr.resolveEngine({ engine: "qwen" }, {}).keyEnv, "DASHSCOPE_API_KEY");
  assert.equal(tr.resolveEngine({}, { OPM_LLM_ENGINE: "grok" }).provider, "grok");
  assert.throws(() => tr.resolveEngine({ engine: "nope" }, {}), /doubao, grok, gemini, qwen/);
  // keys: a provider's own variable first; plain openai keeps OPM_LLM_API_KEY, then OPENAI_API_KEY
  assert.equal(tr.engineKey(d, { ARK_API_KEY: "ark", OPM_LLM_API_KEY: "x" }), "ark");
  assert.equal(tr.engineKey(d, { OPM_LLM_API_KEY: "x", OPENAI_API_KEY: "o" }), "x");
  assert.equal(tr.engineKey(d, { OPENAI_API_KEY: "o" }), undefined, "an OpenAI key is never sent to another provider");
  const o = tr.resolveEngine({ engine: "openai", model: "m" }, {});
  assert.equal(tr.engineKey(o, { OPENAI_API_KEY: "o" }), "o");
  assert.equal(tr.engineKey(o, { OPM_LLM_API_KEY: "x", OPENAI_API_KEY: "o" }), "x");
});

test("engines: a provider without its key stops with the variable to set; with it, the request goes to its endpoint", async () => {
  const saved = process.env.ARK_API_KEY;
  delete process.env.ARK_API_KEY;
  const savedLlm = process.env.OPM_LLM_API_KEY;
  delete process.env.OPM_LLM_API_KEY;
  try {
    await assert.rejects(tr.askModel({ name: "Bottle" }, "en", "zh-CN", tr.resolveEngine({ engine: "doubao" }, {})), /ARK_API_KEY/);
    let seen: { auth?: string; body?: Record<string, unknown> } = {};
    const server = createServer((req, res) => {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => {
        seen = { auth: req.headers.authorization, body: JSON.parse(b) };
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: '```json\n{"name": "水壶"}\n```' } }] }));
      });
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      process.env.ARK_API_KEY = "test-ark";
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v3/chat/completions`;
      const out = await tr.askModel({ name: "Bottle" }, "en", "zh-CN", tr.resolveEngine({ engine: "doubao", url, model: "doubao-test" }, process.env));
      assert.deepEqual(out, { name: "水壶" });
      assert.equal(seen.auth, "Bearer test-ark");
      assert.equal(seen.body!.model, "doubao-test");
      assert.equal(seen.body!.response_format, undefined, "json mode only where the provider is known to take it");
    } finally {
      server.close();
    }
  } finally {
    if (saved === undefined) delete process.env.ARK_API_KEY;
    else process.env.ARK_API_KEY = saved;
    if (savedLlm !== undefined) process.env.OPM_LLM_API_KEY = savedLlm;
  }
});
