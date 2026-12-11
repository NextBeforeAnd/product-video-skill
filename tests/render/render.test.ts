// End-to-end checks: generate real projects, run HyperFrames' layout check, measure text fit
// in Chrome, and render MP4s. Slow (several minutes). Run with: npm run test:render
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadProduct } from "../../src/schema.ts";
import { generateProject, type GeneratedProject } from "../../src/project.ts";
import { checkProject, probeVideo, renderProject } from "../../src/render.ts";
import type { Format } from "../../src/template.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const work = mkdtempSync(path.join(tmpdir(), "opm-render-"));
import { spawnSync } from "node:child_process";
import { hyperframesBin } from "../../src/render.ts";
// Chrome for the text-fit measurement: CHROME_PATH, else the browser HyperFrames renders with.
const chrome =
  process.env.CHROME_PATH ||
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  spawnSync(process.execPath, [hyperframesBin(), "browser", "path"], { encoding: "utf8", env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1" } })
    .stdout?.trim()
    .split("\n")
    .pop() ||
  undefined;

function gen(rel: string, format: Format): GeneratedProject {
  const r = loadProduct(path.join(root, rel));
  assert.ok(r.ok, JSON.stringify(r.errors));
  const name = path.basename(path.dirname(rel));
  return generateProject(r.product!, { outDir: path.join(work, `${name}-${format}`), format, force: true });
}

/** Load the project with its scenes inlined and report any text box that could not fit its text. */
async function fitReport(dir: string, width: number, height: number) {
  const puppeteer = (await import("puppeteer-core")).default;
  let html = readFileSync(path.join(dir, "index.html"), "utf8");
  html = html.replace(/<div id="scene-\d+"[^>]*data-composition-src="([^"]+)"[^>]*><\/div>/g, (_m, src: string) =>
    readFileSync(path.join(dir, src), "utf8").replace(/^[\s\S]*?<template[^>]*>/, "").replace(/<\/template>[\s\S]*$/, ""),
  );
  const flat = path.join(dir, "_fit-check.html");
  writeFileSync(flat, html);
  const browser = await puppeteer.launch({ executablePath: chrome, args: ["--no-sandbox", "--allow-file-access-from-files"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    await page.goto(pathToFileURL(flat).href);
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 300));
    return (await page.evaluate(() => (window as any).__opmFit)) as Record<string, { text: string; size: number; ok: boolean }[]>;
  } finally {
    await browser.close();
  }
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
    const fit = await fitReport(g.dir, g.width, g.height);
    const bad = Object.values(fit).flat().filter((f) => !f.ok);
    assert.deepEqual(bad, [], "text that does not fit its box");
  });
}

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
