import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const opm = (...args: string[]) => spawnSync(process.execPath, [path.join(root, "dist/cli.js"), ...args], { cwd: root, encoding: "utf8" });

test("validate exits 0 on a good file", () => {
  const r = opm("validate", "examples/tidewren-bottle/product.json");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /is valid/);
});

test("validate exits 1 and names the broken path", () => {
  const r = opm("validate", "tests/fixtures/bad-path/product.json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /images\.hero: file not found: "assets\/does-not-exist\.png"/);
});

test("generate stops on a bad path before writing anything", () => {
  const r = opm("generate", "tests/fixtures/bad-path/product.json", "--out", "opm-out/should-not-exist");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /file not found/);
});

test("shots lists all five shots", () => {
  const r = opm("shots");
  assert.equal(r.status, 0);
  for (const id of ["intro", "detail", "specs", "features", "outro"]) assert.match(r.stdout, new RegExp(id));
});
