// End-to-end checks: generate real projects, run HyperFrames' layout check, measure text fit
// in Chrome, and render MP4s. Slow (several minutes). Run with: npm run test:render
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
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

function gen(rel: string, format: Format, overrides?: Record<string, unknown>): GeneratedProject {
  const { lang, ...rest } = overrides ?? {};
  const r = loadProduct(path.join(root, rel), Object.keys(rest).length ? rest : undefined, { lang: lang as string | undefined });
  assert.ok(r.ok, JSON.stringify(r.errors));
  const name = path.basename(path.dirname(rel)) + (overrides ? "-" + Object.values(overrides).join("-") : "");
  return generateProject(r.product!, { outDir: path.join(work, `${name}-${format}`), format, force: true });
}

const cases: [string, Format, Record<string, unknown>?][] = [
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
  // v0.3: right-to-left Arabic, long Spanish, Cyrillic, every style, 15/30/60 s
  ["examples/brightquill-lamp-ar/product.json", "landscape"],
  ["examples/brightquill-lamp-ar/product.json", "portrait"],
  ["examples/brightquill-lamp-ar/product.json", "square"],
  ["tests/fixtures/long-es/product.json", "landscape"],
  ["tests/fixtures/long-es/product.json", "portrait"],
  ["tests/fixtures/long-es/product.json", "square"],
  ["tests/fixtures/ru/product.json", "landscape"],
  ["tests/fixtures/ru/product.json", "portrait"],
  ["tests/fixtures/ru/product.json", "square"],
  ["tests/fixtures/long-name/product.json", "landscape", { style: "minimal", duration: 60 }],
  ["tests/fixtures/long-name/product.json", "portrait", { style: "industrial", duration: 60 }],
  ["tests/fixtures/long-name/product.json", "square", { style: "premium", duration: 60 }],
  ["examples/tidewren-bottle/product.json", "portrait", { duration: 15 }],
  ["examples/tidewren-bottle/product.json", "square", { duration: 30 }],
  // v0.4: 4:5, Japanese, Korean, Traditional Chinese, photos on plain backgrounds
  ["examples/tidewren-bottle/product.json", "feed"],
  ["examples/brightquill-lamp-ar/product.json", "feed"],
  ["tests/fixtures/long-name/product.json", "feed", { duration: 60 }],
  ["tests/fixtures/long-zh/product.json", "feed"],
  ["tests/fixtures/minimal/product.json", "feed"],
  ["tests/fixtures/long-ja/product.json", "landscape"],
  ["tests/fixtures/long-ja/product.json", "portrait"],
  ["tests/fixtures/long-ja/product.json", "square"],
  ["tests/fixtures/long-ko/product.json", "landscape"],
  ["tests/fixtures/long-ko/product.json", "portrait"],
  ["tests/fixtures/long-ko/product.json", "feed"],
  ["tests/fixtures/zh-tw/product.json", "portrait"],
  ["tests/fixtures/zh-tw/product.json", "square"],
  ["tests/fixtures/opaque-photos/product.json", "landscape"],
  ["tests/fixtures/opaque-photos/product.json", "portrait"],
  ["tests/fixtures/opaque-photos/product.json", "feed"],
  ["tests/fixtures/opaque-photos/product.json", "square", { style: "classic" }],
  // v0.5: footage, variants, size drawing, steps, box, promo, QR, brand font and look
  ["examples/tidewren-bottle-plus/product.json", "landscape"],
  ["examples/tidewren-bottle-plus/product.json", "portrait"],
  ["examples/tidewren-bottle-plus/product.json", "square"],
  ["examples/tidewren-bottle-plus/product.json", "feed"],
  ["examples/tidewren-bottle-plus/product.json", "portrait", { lang: "zh-CN" }],
  ["examples/tidewren-bottle-plus/product.json", "square", { lang: "zh-CN" }],
  ["examples/tidewren-bottle-plus/product.json", "landscape", { style: "industrial" }],
  ["examples/tidewren-bottle-plus/product.json", "portrait", { style: "premium" }],
  ["tests/fixtures/long-v05/product.json", "landscape"],
  ["tests/fixtures/long-v05/product.json", "portrait"],
  ["tests/fixtures/long-v05/product.json", "square"],
  ["tests/fixtures/long-v05/product.json", "feed"],
  ["tests/fixtures/long-v05/product.json", "landscape", { style: "minimal" }],
  // v0.6: reviews, certs, model comparison, before/after, custom HTML scene, theme, QR logo, bumper
  ["examples/tidewren-bottle-pro/product.json", "landscape"],
  ["examples/tidewren-bottle-pro/product.json", "portrait"],
  ["examples/tidewren-bottle-pro/product.json", "square"],
  ["examples/tidewren-bottle-pro/product.json", "feed"],
  ["examples/tidewren-bottle-pro/product.json", "portrait", { lang: "zh-CN" }],
  ["examples/tidewren-bottle-pro/product.json", "feed", { lang: "zh-CN" }],
  // v0.7: theme, scene, bumper and music from a team template (examples/opm-templates/harbor)
  ["examples/tidewren-bottle-team/product.json", "landscape"],
  ["examples/tidewren-bottle-team/product.json", "portrait"],
];

for (const [rel, format, overrides] of cases) {
  test(`layout check: ${rel} ${format}${overrides ? " " + JSON.stringify(overrides) : ""}`, async (t) => {
    const g = gen(rel, format, overrides);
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

test("render smoke: Arabic right-to-left with looped, faded music", async () => {
  const g = gen("examples/brightquill-lamp-ar/product.json", "landscape", {
    music: { src: path.join(root, "examples/tidewren-bottle/assets/music.m4a"), volume: 0.8, fadeIn: 1, fadeOut: 2 },
    duration: 20,
  });
  const out = await renderProject(g.dir, { output: `${g.dir}.mp4`, quality: "draft", quiet: true });
  const v = probeVideo(out);
  assert.equal(v.width, 1920);
  assert.ok(Math.abs(v.duration - 20) < 0.1, `duration ${v.duration}`);
  const streams = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,duration", "-of", "csv=p=0", out], { encoding: "utf8" }).stdout;
  const audio = streams.split(/\r?\n/).find((l) => l.startsWith("audio"));
  assert.ok(audio, `no audio stream: ${streams}`);
  assert.ok(Math.abs(Number(audio.split(",")[1]) - 20) < 0.2, `audio ${audio}`);
  // fades: the first and last 0.2 s are much quieter than the middle
  const level = (ss: number, t: number) =>
    Number(/mean_volume: (-?[\d.]+) dB/.exec(spawnSync("ffmpeg", ["-hide_banner", "-ss", String(ss), "-t", String(t), "-i", out, "-vn", "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" }).stderr)?.[1]);
  const mid = level(8, 2);
  assert.ok(level(0, 0.2) < mid - 10, "fade-in");
  assert.ok(level(19.75, 0.2) < mid - 10, "fade-out");
});

test("render smoke: opm make writes a 4:5 MP4 and its cover image; preview needs no render", async () => {
  const out = path.join(work, "make-feed");
  const cli = path.join(root, "dist/cli.js");
  const r = spawnSync(process.execPath, [cli, "make", "tests/fixtures/long-ja/product.json", "--format", "feed", "--duration", "12", "--quality", "draft", "--out", out, "--force"], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr.slice(-3000));
  const v = probeVideo(`${out}.mp4`);
  assert.equal(v.width, 1080);
  assert.equal(v.height, 1350);
  assert.ok(Math.abs(v.duration - 12) < 0.1, `duration ${v.duration}`);
  const cover = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", `${out}-cover.png`], { encoding: "utf8" }).stdout.trim();
  assert.equal(cover, "1080,1350");
  const pv = spawnSync(process.execPath, [cli, "preview", out], { cwd: root, encoding: "utf8" });
  assert.equal(pv.status, 0, pv.stderr);
  assert.match(pv.stdout, /contact sheet: .*contact-sheet\.jpg/);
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

test("render smoke: footage plays, 60 fps, GIF export, cuts on the beat", async () => {
  const out = path.join(work, "make-footage");
  const cli = path.join(root, "dist/cli.js");
  const r = spawnSync(
    process.execPath,
    [cli, "make", "examples/tidewren-bottle-plus/product.json", "--format", "landscape", "--shots", "intro,clips,variants,outro", "--fps", "60", "--export", "gif", "--quality", "draft", "--out", out, "--force"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr.slice(-3000));
  assert.match(r.stdout, /beatSync: 12\d\.\d BPM; 3 of 3 cut\(s\) on the beat/);
  const v = probeVideo(`${out}.mp4`);
  assert.equal(v.fps, 60);
  assert.equal(v.width, 1920);
  // The footage moves: two frames inside the clip scene differ.
  const meta = JSON.parse(readFileSync(path.join(out, "meta.json"), "utf8"));
  const clip = meta.scenes.find((s: { id: string }) => s.id === "clip-1");
  const frame = (t: number) => spawnSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", `${out}.mp4`, "-frames:v", "1", "-vf", "scale=96:54", "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout as Buffer;
  const a = frame(clip.start + 0.8);
  const b = frame(clip.start + clip.duration - 0.8);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff += Math.abs(a[i]! - b[i]!);
  assert.ok(diff / a.length > 2, `footage looks frozen (mean difference ${diff / a.length})`);
  const gif = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,height", "-of", "csv=p=0", `${out}.gif`], { encoding: "utf8" }).stdout.trim();
  assert.equal(gif, "gif,540");
});

test("render smoke: MCP make_video previews, then renders with progress notifications", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const client = new Client({ name: "opm-test", version: "0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "dist/cli.js"), "mcp"], cwd: root, stderr: "pipe" }));
  try {
    const product = path.join(root, "examples/tidewren-bottle/product.json");
    const out = path.join(work, "mcp");
    type R = { content: { type: string; text?: string; mimeType?: string }[]; isError?: boolean };
    const pre = (await client.callTool({ name: "make_video", arguments: { product, out, format: "square", duration: 15, only: "preview", force: true } })) as R;
    assert.ok(!pre.isError, JSON.stringify(pre.content));
    const sheet = (await client.callTool({ name: "preview_project", arguments: { project: out } })) as R;
    assert.ok(sheet.content.some((c) => c.type === "image" && c.mimeType === "image/jpeg"), "contact sheet image returned");
    const progress: string[] = [];
    const made = (await client.callTool(
      { name: "make_video", arguments: { product, out, format: "square", duration: 15, quality: "draft", force: true } },
      undefined,
      { onprogress: (p) => progress.push(p.message ?? ""), resetTimeoutOnProgress: true, timeout: 120_000 },
    )) as R;
    const msg = made.content.map((c) => c.text).join("\n");
    assert.ok(!made.isError, msg);
    assert.ok(progress.length >= 3, `progress notifications: ${progress.length}`);
    const mp4 = msg.split("\n").find((l) => l.startsWith("- ") && l.endsWith(".mp4"))?.slice(2);
    assert.ok(mp4, msg);
    const v = probeVideo(mp4);
    assert.equal(v.width, 1080);
    assert.equal(v.height, 1080);
  } finally {
    await client.close();
  }
});

test("render smoke: v0.6 version at 4:5 4K, with the closing bumper video, the check after render and the post pack", async () => {
  const out = path.join(work, "pro-4k");
  const cli = path.join(root, "dist/cli.js");
  const r = spawnSync(process.execPath, [cli, "make", "examples/tidewren-bottle-pro/product.json", "--format", "feed", "--versions", "short", "--resolution", "4k", "--quality", "draft", "--out", out, "--force"], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, (r.stderr + r.stdout).slice(-3000));
  assert.match(r.stdout, /quality (ok|\d+ finding)/);
  const v = probeVideo(`${out}.mp4`);
  assert.equal(v.width, 2160);
  assert.equal(v.height, 2700);
  for (const ext of [".srt", ".vtt", "-post.txt"]) assert.ok(existsSync(`${out}${ext}`), ext);
  // The bumper is the last 2.5 s: its frame must show the logo, centered, not a blank or a shifted picture.
  // signalstats via stderr: a file path inside the filter string breaks on Windows (C:\...).
  const last = spawnSync("ffmpeg", ["-v", "info", "-hide_banner", "-nostats", "-sseof", "-0.3", "-i", `${out}.mp4`, "-frames:v", "1", "-vf", "crop=iw/2:ih/2:iw/4:ih/4,signalstats,metadata=print", "-f", "null", "-"], { encoding: "utf8" });
  const stats = last.stderr;
  const ymin = Number(/YMIN=([\d.]+)/.exec(stats)?.[1]);
  assert.ok(ymin < 120, `the middle of the last frame has dark logo pixels (YMIN ${ymin})`);
});
