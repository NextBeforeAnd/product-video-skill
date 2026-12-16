import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

type ToolResult = { content: { type: string; text?: string }[]; isError?: boolean };
const text = (r: unknown) => (r as ToolResult).content.filter((c) => c.type === "text").map((c) => c.text).join("\n");

test("MCP server: lists its tools, saves and validates a product, generates a project, reports errors", async () => {
  const client = new Client({ name: "opm-test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "dist/cli.js"), "mcp"], cwd: root, stderr: "pipe" }));
  try {
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(tools, [
      "batch_render", "check_project", "check_video", "cover_image",
      "cutout_photos", "distribution_pack", "doctor", "generate_project", "import_products",
      "init_product", "list_shots", "list_templates",
      "list_voices", "make_video", "preview_project", "recap_footage", "render_project", "review_footage", "review_page", "shop_pull", "translate_product", "validate_product", "write_product",
    ]);
    const info = client.getServerVersion();
    assert.equal(info?.name, "open-product-motion");
    assert.equal(info?.version, JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version);

    // A product written by the AI next to the user's photos.
    const dir = mkdtempSync(path.join(tmpdir(), "opm-mcp-"));
    cpSync(path.join(root, "examples/tidewren-bottle/assets"), path.join(dir, "assets"), { recursive: true });
    const product = JSON.parse(readFileSync(path.join(root, "examples/tidewren-bottle/product.json"), "utf8"));
    delete product.$schema;
    delete product.music;
    let r = await client.callTool({ name: "write_product", arguments: { folder: dir, product } });
    assert.ok(!r.isError, text(r));
    assert.match(text(r), /is valid/);
    assert.ok(existsSync(path.join(dir, "product.json")));

    r = await client.callTool({ name: "write_product", arguments: { folder: dir, product } });
    assert.ok(r.isError);
    assert.match(text(r), /exists/);

    r = await client.callTool({ name: "init_product", arguments: { path: path.join(dir, "new", "folder", "product.json") } });
    assert.ok(!r.isError, text(r));
    assert.ok(existsSync(path.join(dir, "new", "folder", "product.json")), "init creates missing folders");

    r = await client.callTool({ name: "list_shots", arguments: { product: path.join(dir, "product.json") } });
    assert.match(text(r), /gallery/);

    const out = path.join(dir, "out");
    r = await client.callTool({ name: "generate_project", arguments: { product: path.join(dir, "product.json"), out, format: "portrait", duration: 15 } });
    assert.ok(!r.isError, text(r));
    assert.ok(existsSync(path.join(out, "index.html")), text(r));

    r = await client.callTool({ name: "review_page", arguments: { folder: dir } });
    assert.ok(!r.isError, text(r));
    assert.ok(existsSync(path.join(dir, "opm-view.html")));

    // A mistake comes back as a tool error with opm's message, and the server keeps running.
    r = await client.callTool({ name: "validate_product", arguments: { product: path.join(dir, "missing.json") } });
    assert.ok(r.isError);
    assert.ok(text(r).length > 0);
    r = await client.callTool({ name: "make_video", arguments: { product: path.join(dir, "product.json"), format: "cinema" } });
    assert.ok(r.isError);
    assert.match(text(r), /cinema/);

    // Inputs are checked against the tool schema before anything runs.
    r = await client.callTool({ name: "make_video", arguments: { product: path.join(dir, "product.json"), quality: "ultra" } }).catch((e: Error) => ({ content: [{ type: "text", text: e.message }], isError: true }));
    assert.ok(r.isError);
  } finally {
    await client.close();
  }
});
