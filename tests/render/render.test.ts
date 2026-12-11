// End-to-end checks: generate real projects, run HyperFrames' layout check, measure text fit
// in Chrome, and render MP4s. Slow (several minutes). Run with: npm run test:render
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProduct } from "../../src/schema.ts";
import { generateProject, type GeneratedProject } from "../../src/project.ts";
import { checkProject, probeVideo, renderProject } from "../../src/render.ts";
import type { Format } from "../../src/template.ts";
import { findChrome, measureFit } from "../../src/fit.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const work = mkdtempSync(path.join(tmpdir(), "opm-render-"));
const chrome = findChrome();

function gen(rel: string, format: Format): GeneratedProject {
  const r = loadProduct(path.join(root, rel));
  assert.ok(r.ok, JSON.stringify(r.errors));
  const name = path.basename(path.dirname(rel));
  return generateProject(r.product!, { outDir: path.join(work, `${name}-${format}`), format, force: true });
}

const cases: [string, Format][] = [
  ["examples/tidewren-bottle/product.json", "landscape"],
  ["examples/tidewren-bottle/product.json", "portrait"],
  ["examples/brightquill-lamp/product.json", "landscape"],
  ["examples/brightquill-lamp/product.json", "portrait"],
  ["tests/fixtures/long-name/product.json", "landscape"],
  ["tests/fixtures/long-name/product.json", "portrait"],
  ["tests/fixtures/minimal/product.json", "landscape"],
  ["tests/fixtures/minimal/product.json", "portrait"],
  ["examples/tidewren-bottle/product.json", "square"],
  ["examples/brightquill-lamp/product.json", "square"],
  ["tests/fixtures/long-name/product.json", "square"],
  ["examples/tidewren-bottle-zh/product.json", "landscape"],
  ["examples/tidewren-bottle-zh/product.json", "portrait"],
  ["examples/tidewren-bottle-zh/product.json", "square"],
  ["tests/fixtures/long-zh/product.json", "landscape"],
  ["tests/fixtures/long-zh/product.json", "portrait"],
  ["tests/fixtures/long-zh/product.json", "square"],
];

for (const [rel, format] of cases) {
  test(`layout check: ${rel} ${format}`, async (t) => {
    const g = gen(rel, format);
    const report = await checkProject(g.dir);
    for (const section of ["lint", "runtime", "layout", "contrast"] as const) {
      const s = report[section];
      assert.equal(s.errorCount, 0, `${section} errors: ${JSON.stringify(s.findings, null, 1).slice(0, 2000)}`);
    }
    // layout warnings include text outside the 9:16 social safe areas
    assert.equal(report.layout.warningCount, 0, JSON.stringify(report.layout.findings, null, 1).slice(0, 2000));
    if (!chrome) return t.diagnostic("CHROME_PATH not set: skipped the text-fit measurement");
    const bad = (await measureFit(g.dir)).filter((f) => !f.ok);
    assert.deepEqual(bad, [], "text that does not fit its box");
  });
}

test("text-fit check catches text that cannot fit", async (t) => {
  if (!chrome) return t.skip("no Chrome");
  const g = gen("tests/fixtures/long-name/product.json", "landscape");
  const index = path.join(g.dir, "index.html");
  writeFileSync(index, readFileSync(index, "utf8").replace(/(\.intro-copy \{[^}]*?width: )740px/, "$1240px"));
  const bad = (await measureFit(g.dir)).filter((f) => !f.ok);
  assert.ok(bad.some((b) => b.scene === "intro"), "expected the narrowed title to overflow");
});

test("render: long name, landscape and portrait, real MP4s", async () => {
  for (const format of ["landscape", "portrait"] as const) {
    const g = gen("tests/fixtures/long-name/product.json", format);
    const out = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: "draft", quiet: true });
    const v = probeVideo(out);
    assert.equal(v.width, g.width);
    assert.equal(v.height, g.height);
    assert.ok(Math.abs(v.duration - 20) < 0.1, `duration ${v.duration}`);
  }
});

test("render: Chinese square video", async () => {
  const g = gen("examples/tidewren-bottle-zh/product.json", "square");
  const out = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: "draft", quiet: true });
  const v = probeVideo(out);
  assert.equal(v.width, 1080);
  assert.equal(v.height, 1080);
  assert.ok(Math.abs(v.duration - 24.5) < 0.1, `duration ${v.duration}`);
});

test("render: minimal product drops empty shots and is shorter", async () => {
  const g = gen("tests/fixtures/minimal/product.json", "landscape");
  const out = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: "draft", quiet: true });
  const v = probeVideo(out);
  assert.equal(v.width, 1920);
  assert.ok(Math.abs(v.duration - 16) < 0.1, `duration ${v.duration}`);
});
