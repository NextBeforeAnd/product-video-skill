import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-recap-home-"));
const { recapFootage, themeLanguage } = await import("../../src/recap.ts");
const { loadProduct } = await import("../../src/schema.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const cli = path.join(root, "dist/cli.js");

function footage(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "opm-recap-"));
  const f = path.join(dir, "footage");
  mkdirSync(f);
  const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
  for (const [name, src] of [["a.mp4", "testsrc2"], ["b.mp4", "testsrc"]] as const) {
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${src}=s=1280x720:d=4:r=30`, ...enc, path.join(f, name)], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  }
  return f;
}

test("recap: the theme's script picks the language", () => {
  assert.equal(themeLanguage("机器人展会现场速递"), "zh-CN");
  assert.equal(themeLanguage("Highlights from our booth"), "en");
  assert.equal(themeLanguage("ロボット展"), "ja");
});

test("recap: without a model the theme is the title, the clips have no captions, and the layout is full frame", needsFfmpeg, async () => {
  const f = footage();
  const r = await recapFootage(f, { theme: "Robotics expo highlights", engine: "none", log: () => {} });
  const raw = JSON.parse(readFileSync(r.product, "utf8"));
  assert.equal(raw.name, "Robotics expo highlights");
  assert.equal(raw.language, "en");
  assert.equal(raw.layout, "footage");
  assert.deepEqual(raw.shots, ["intro", "clips", "outro"]);
  assert.equal(raw.clips.length, 2);
  assert.ok(raw.clips.every((c: { caption?: string }) => c.caption === undefined));
  assert.ok(existsSync(path.join(f, raw.images.hero)));
  assert.equal(r.drafted.length, 0);
  const v = loadProduct(r.product);
  assert.ok(v.ok, JSON.stringify(v.errors));
  assert.equal(v.product!.layout, "footage");
  await assert.rejects(recapFootage(f, { theme: "again", engine: "none", log: () => {} }), /already exists/);
});

test("recap: the model checks the theme's subject, drafts captions and the title, and adds no facts of its own", needsFfmpeg, async () => {
  const f = footage();
  const bodies: { messages: { role: string; content: unknown }[]; response_format?: unknown }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body);
      bodies.push(j);
      const system = j.messages[0].content as string;
      const answer = /review one shot/.test(system)
        ? { description: "a robot arm sorts parts", product: 0.9, feature: null, quality: 8, defects: [], keepFrom: 0, keepTo: 1, caption: "机械臂分拣演示" }
        : { title: "机器人展会速递", tagline: "现场直击最新机器人", closing: "关注我们看更多", hashtags: ["#机器人", "robotics expo"] };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const port = (server.address() as { port: number }).port;
  try {
    const r = await recapFootage(f, { theme: "机器人展会现场速递", engine: "openai", model: "test-vision", url: `http://127.0.0.1:${port}/v1/chat/completions`, jobs: 1, speech: true, log: () => {} });
    const reviews = bodies.filter((b) => /review one shot/.test(b.messages[0]!.content as string));
    assert.equal(reviews.length, 2);
    assert.match(reviews[0]!.messages[0]!.content as string, /theme: 机器人展会现场速递/);
    assert.match(reviews[0]!.messages[0]!.content as string, /Simplified Chinese/);
    const copy = bodies.find((b) => !/review one shot/.test(b.messages[0]!.content as string))!;
    assert.match(copy.messages[0]!.content as string, /no made-up numbers/);
    assert.match(copy.messages[0]!.content as string, /a robot arm sorts parts/);
    const raw = JSON.parse(readFileSync(r.product, "utf8"));
    assert.equal(raw.name, "机器人展会速递");
    assert.equal(raw.tagline, "现场直击最新机器人");
    assert.deepEqual(raw.cta, { headline: "关注我们看更多" });
    assert.equal(raw.clips[0].caption, "机械臂分拣演示");
    assert.equal(raw.clips[0].speech, "zh-CN", "the spoken language, so translated versions read it right");
    assert.equal(raw.clips[0].sound, true);
    assert.ok(r.drafted.includes("title: 机器人展会速递"));
    assert.deepEqual(raw.hashtags, ["机器人", "roboticsexpo"]);
  } finally {
    server.close();
  }
});

test("recap: the CLI needs --theme, and --local sends nothing", needsFfmpeg, () => {
  const f = footage();
  const a = spawnSync(process.execPath, [cli, "recap", f], { encoding: "utf8" });
  assert.notEqual(a.status, 0);
  assert.match(a.stderr, /--theme is required/);
  const b = spawnSync(process.execPath, [cli, "recap", f, "--theme", "Factory tour", "--local", "--product", path.join(f, "..", "tour.json")], { encoding: "utf8", env: { ...process.env, ANTHROPIC_API_KEY: "" } });
  assert.equal(b.status, 0, b.stderr);
  assert.match(b.stdout, /full-frame opener and closer/);
  assert.equal(JSON.parse(readFileSync(path.join(f, "..", "tour.json"), "utf8")).clips[0].src, "footage/a.mp4");
});
