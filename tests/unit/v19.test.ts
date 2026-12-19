import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v19-home-"));
const { DENOISE } = await import("../../src/match.ts");
const { addShortVersions, hookLine, localTitle } = await import("../../src/shorts.ts");
const { draftCopy } = await import("../../src/quotes.ts");
const { footageEngine } = await import("../../src/footage.ts");
const { loadProduct } = await import("../../src/schema.ts");
const { planScenes } = await import("../../src/plan.ts");
const { postText } = await import("../../src/publish.ts");
const { platformText } = await import("../../src/pack.ts");
const { assignSpeakers } = await import("../../src/speech.ts");
const { speakerRuns } = await import("../../src/template.ts");
const { activeFaces } = await import("../../src/face.ts");
const { readPeopleAll } = await import("../../src/recap.ts");
const { generateProject } = await import("../../src/project.ts");
const { addonStatus } = await import("../../src/addons.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v19-"));
const example = path.resolve("examples/brightquill-lamp");

function lampWith(extra: Record<string, unknown>): string {
  const dir = tmp();
  cpSync(example, dir, { recursive: true });
  const file = path.join(dir, "product.json");
  const raw = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...raw, ...extra }));
  return file;
}

function talk(dir: string, seconds = 12): string {
  const f = path.join(dir, "talk.mp4");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=s=640x360:r=30:d=${seconds}`, "-f", "lavfi", "-i", `sine=f=220:d=${seconds}`, "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", f]);
  return f;
}

test("denoise: talking clips get the voice cleaned before the loudness match; reaction clips and denoise false do not", needsFfmpeg, () => {
  assert.ok(DENOISE.some((f) => f.startsWith("afftdn")));
  const file = lampWith({});
  talk(path.dirname(file));
  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw.clips = [
    { src: "talk.mp4", duration: 4, sound: true, transcript: [{ start: 0.5, end: 3.5, text: "It lifts twenty kilos." }] },
    { src: "talk.mp4", start: 5, duration: 3, sound: true },
    { src: "talk.mp4", start: 8, duration: 3, sound: true, denoise: false, transcript: [{ start: 8.2, end: 10.5, text: "Quiet please." }] },
  ];
  writeFileSync(file, JSON.stringify(raw));
  const r = loadProduct(file);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const g = generateProject(r.product!, { outDir: path.join(path.dirname(file), "out"), format: "landscape" });
  const note = g.notes.find((n) => n.startsWith("denoise:"));
  assert.ok(note && /clip 1\)/.test(note), note);
});

test("hook: the strongest line goes before the opener and is not played again", () => {
  const p = planScenes({ shots: ["intro", "clips", "outro"], featureCount: 0, target: 40, clipLengths: [9, 3], clipsFull: true, hook: 1 });
  assert.deepEqual(p.scenes.map((s) => s.id), ["clip-2", "intro", "clip-1", "outro"]);
  const lines = [{ start: 0, end: 3, text: "Welcome everyone." }, { start: 3.2, end: 5.6, text: "The arm lifts twenty kilos." }, { start: 6, end: 13, text: "And that is a long sentence that runs on." }];
  assert.equal(hookLine(lines, ["kilos"])?.start, 3.2);
  assert.equal(hookLine(lines, [], true)?.start, 3.2, "the answered line is too long for a hook; then the best other one");
  assert.equal(hookLine([lines[0]!]), undefined, "one line: the hook would repeat it");
});

test("hook: a version's hook clip is added after keepClips and planned first", needsFfmpeg, () => {
  const file = lampWith({});
  talk(path.dirname(file));
  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw.clips = [{ src: "talk.mp4", duration: 3 }, { src: "talk.mp4", start: 3, duration: 6, sound: true }];
  raw.versions = [{ name: "short-1", layout: "footage", shots: ["intro", "clips", "outro"], keepClips: [2], hook: { src: "talk.mp4", start: 6, duration: 2.5, sound: true } }];
  writeFileSync(file, JSON.stringify(raw));
  const r = loadProduct(file, {}, { version: "short-1" });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.equal(r.product!.clips.length, 2);
  assert.equal(r.product!.hook, 1);
  assert.equal(r.product!.clips[1]!.start, 6);
});

test("post: a short's own title and description replace the product's lists, also in the platform pack", () => {
  const file = lampWith({ post: { title: "Twenty kilos, ten minutes", description: "“It lifts twenty kilos.”" } });
  const r = loadProduct(file);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const text = postText(r.product!);
  assert.match(text, /TITLE\nTwenty kilos, ten minutes/);
  assert.match(text, /“It lifts twenty kilos.”/);
  assert.doesNotMatch(text, /•/, "no selling points list");
  const pf = platformText({ name: "Lamp", title: "Twenty kilos, ten minutes", description: "“It lifts twenty kilos.”", language: "en", features: ["Folds flat"], specs: [{ label: "Power", value: "12 W" }], hashtags: ["lamp"] }, "tiktok");
  assert.match(pf.caption, /It lifts twenty kilos/);
  assert.doesNotMatch(pf.caption, /Folds flat/);
});

test("shorts: each version carries its hook, tagline, post and hashtags", () => {
  const raw: Record<string, unknown> = {};
  addShortVersions(raw, [{ clip: 2, hook: { src: "a.mp4", start: 1, duration: 3 }, tagline: "Big title", post: { title: "Big title", description: "Quote" }, hashtags: ["robots"] }]);
  assert.deepEqual(raw.versions, [{ name: "short-1", layout: "footage", shots: ["intro", "clips", "outro"], keepClips: [2], hook: { src: "a.mp4", start: 1, duration: 3 }, tagline: "Big title", post: { title: "Big title", description: "Quote" }, hashtags: ["robots"] }]);
  const t = localTitle("We built an arm that lifts twenty kilos and never ever gets tired at all, really", 40);
  assert.ok([...t].length <= 40 && t.endsWith("…") && !t.includes("  "), t);
  assert.equal(localTitle("Short line,", 40), "Short line");
});

test("shorts: the model drafts each title, description and hashtags from the quote alone", async () => {
  process.env.OPENAI_API_KEY ??= "test-key";
  let prompt = "";
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body);
      prompt = JSON.stringify(j.messages);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ shorts: [{ title: "Twenty kilos!", description: "It lifts twenty kilos.", hashtags: ["#robots", "factory floor"] }] }) } }] }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    const engine = footageEngine({ engine: "openai", model: "test", url: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/chat/completions` })!;
    const notes: string[] = [];
    const copy = await draftCopy(["It lifts twenty kilos."], "robot arm", "en", engine, notes);
    assert.deepEqual(copy, [{ title: "Twenty kilos!", description: "It lifts twenty kilos.", hashtags: ["robots", "factoryfloor"] }]);
    assert.match(prompt, /add no numbers, names, prices or claims/);
  } finally {
    server.close();
  }
});

test("speakers: each line gets the voice that covers most of it, numbered in the order heard", () => {
  const lines = assignSpeakers(
    [{ start: 0, end: 3, text: "a" }, { start: 3.5, end: 6, text: "b" }, { start: 6.5, end: 8, text: "c" }, { start: 20, end: 21, text: "d" }],
    [{ start: 0, end: 3.2, speaker: 7 }, { start: 3.3, end: 6.2, speaker: 2 }, { start: 6.4, end: 8, speaker: 7 }],
  );
  assert.deepEqual(lines.map((l) => l.who), [1, 2, 1, undefined]);
  assert.ok(addonStatus().some((l) => /^– speakers/.test(l)));
  const people = readPeopleAll("file,name,title\ntalk.mp4,Dana Lee,Host\ntalk.mp4,Li Wei,CTO\nother.mp4,Sam\n");
  assert.deepEqual(people.get("talk.mp4"), [{ name: "Dana Lee", title: "Host" }, { name: "Li Wei", title: "CTO" }]);
});

test("speakers: the name bar changes when someone else starts talking", () => {
  const runs = speakerRuns([{ who: 1, start: 0.5, end: 2 }, { who: 1, start: 2.4, end: 4 }, { who: 2, start: 4.6, end: 7 }, { who: 3, start: 7.5, end: 8 }], 2, 9);
  assert.deepEqual(runs, [{ who: 1, start: 0.5, end: 4.6 }, { who: 2, start: 4.6, end: 7 }]);
});

test("speakers: a project with two named people shows each one's bar while they talk", needsFfmpeg, () => {
  const file = lampWith({});
  talk(path.dirname(file), 10);
  const raw = JSON.parse(readFileSync(file, "utf8"));
  raw.clips = [{ src: "talk.mp4", duration: 9, sound: true, tighten: false, speakers: ["Dana Lee", { name: "Li Wei", title: "CTO" }], transcript: [{ start: 0.3, end: 3.5, text: "How much does it lift?", who: 1 }, { start: 4, end: 8.5, text: "Twenty kilos, all day.", who: 2 }] }];
  writeFileSync(file, JSON.stringify(raw));
  const r = loadProduct(file);
  assert.ok(r.ok, JSON.stringify(r.errors));
  const out = path.join(path.dirname(file), "out");
  generateProject(r.product!, { outDir: out, format: "portrait" });
  const comp = readdirSync(path.join(out, "compositions")).find((f) => f.includes("clip-1"))!;
  const html = readFileSync(path.join(out, "compositions", comp), "utf8");
  assert.match(html, /clip-speaker sp1/);
  assert.match(html, /clip-speaker sp2/);
  assert.match(html, /fromTo\(S\+" \.sp2",\{opacity:0,x:-30\}/);
});

test("faces: while each person talks, the face whose mouth moves is followed", () => {
  const A: [number, number, number, number, number] = [0.1, 0.2, 0.3, 0.6, 0.9];
  const B: [number, number, number, number, number] = [0.6, 0.2, 0.8, 0.6, 0.9];
  const faces = Array.from({ length: 16 }, () => [A, B]);
  // 4 fps: A's mouth moves in the first two seconds, B's in the last two
  const motion = Array.from({ length: 16 }, (_, i) => (i < 8 ? [9, 1] : [1, 9]));
  const pts = activeFaces(faces, motion, [{ who: 1, start: 0, end: 2 }, { who: 2, start: 2, end: 4 }], 4)!;
  assert.ok(pts[2]!.x < 0.3 && pts[12]!.x > 0.6, JSON.stringify([pts[2], pts[12]]));
  assert.equal(activeFaces([[A], [A]], [[0], [5]], [{ who: 1, start: 0, end: 1 }, { who: 2, start: 1, end: 2 }], 1), undefined, "one face: nothing to choose");
});
