import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-v13-home-"));
const { downloadUrl, readLinks, fileName, fetchFootage } = await import("../../src/fetch.ts");
const { recapFootage, recapEach } = await import("../../src/recap.ts");
const { writeTranscripts, SpeechError } = await import("../../src/speech.ts");
const { configuredEngines, checkModels } = await import("../../src/modelcheck.ts");
const { loadProduct } = await import("../../src/schema.ts");
const { generateProject } = await import("../../src/project.ts");
const { startStudio } = await import("../../src/studio.ts");
const { collectTexts } = await import("../../src/translate.ts");

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const needsFfmpeg = { skip: !hasFfmpeg && "ffmpeg not installed" };
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v13-"));
const enc = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast"];
function video(file: string, src = "testsrc2", sound = false) {
  mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${src}=s=640x360:d=4:r=25`, ...(sound ? ["-f", "lavfi", "-i", "sine=f=300:d=4", "-shortest", "-c:a", "aac"] : []), ...enc, file], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}

// --- 1 links --------------------------------------------------------------------------------------

test("fetch: share links become download links; drives that need a sign-in are named", () => {
  assert.equal(downloadUrl("https://drive.google.com/file/d/AbC_1-2/view?usp=sharing"), "https://drive.usercontent.google.com/download?id=AbC_1-2&export=download&confirm=t");
  assert.match(downloadUrl("https://www.dropbox.com/scl/fi/x/clip.mp4?rlkey=k&dl=0"), /dl=1/);
  assert.throws(() => downloadUrl("https://pan.baidu.com/s/1abc?pwd=x"), /Baidu Netdisk share links need a sign-in/);
  assert.throws(() => downloadUrl("https://www.alipan.com/s/xyz"), /Aliyun Drive/);
  assert.throws(() => downloadUrl("ftp://x/y.mp4"), /only http/);
  assert.equal(fileName('attachment; filename*=UTF-8\'\'%E5%B1%95%E4%BC%9A.mp4', "https://x/dl", "video/mp4"), "展会.mp4");
  assert.equal(fileName(null, "https://x/a/b/clip%201.mov?x=1", null), "clip 1.mov");
  assert.equal(fileName(null, "https://x/download", "video/quicktime"), "download.mov");
  const list = path.join(tmp(), "links.txt");
  writeFileSync(list, "# expo\nhttps://a.example/1.mp4\n see https://a.example/2.mp4 here\nhttps://a.example/1.mp4\n");
  assert.deepEqual(readLinks([list, "https://b.example/3.mp4"]), ["https://a.example/1.mp4", "https://a.example/2.mp4", "https://b.example/3.mp4"]);
});

test("fetch: videos are saved under their own names; a web page or a non-video is refused and the rest go on", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/a.mp4") return res.writeHead(200, { "content-type": "video/mp4" }).end(Buffer.alloc(2048, 1));
    if (req.url === "/dl") return res.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="booth.mov"' }).end(Buffer.alloc(100));
    if (req.url === "/page") return res.writeHead(200, { "content-type": "text/html" }).end("<html>sign in</html>");
    if (req.url === "/doc.pdf") return res.writeHead(200, { "content-type": "application/pdf" }).end("x");
    res.writeHead(404).end();
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = tmp();
  try {
    const r = await fetchFootage([`${base}/a.mp4`, `${base}/dl`, `${base}/page`, `${base}/doc.pdf`, `${base}/missing.mp4`, `${base}/a.mp4`], dir, () => {});
    assert.deepEqual(r.map((x) => (x.file ? path.basename(x.file) : "✗")), ["a.mp4", "booth.mov", "✗", "✗", "✗", "a-2.mp4"]);
    assert.match(r[2]!.error!, /web page/);
    assert.match(r[3]!.error!, /not a video/);
    assert.equal(readFileSync(path.join(dir, "a.mp4")).length, 2048);
    assert.equal(existsSync(path.join(dir, "a.mp4.part")), false);
  } finally {
    server.close();
  }
});

// --- 2 transcripts ---------------------------------------------------------------------------------

test("transcript: what is said is written into the clip, translated with the product, and shown as subtitles", needsFfmpeg, async () => {
  const dir = tmp();
  video(path.join(dir, "a", "talk.mp4"), "testsrc2", true);
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=orange:s=1200x1200", "-frames:v", "1", path.join(dir, "a", "hero.jpg")]);
  const file = path.join(dir, "product.json");
  const raw = {
    name: "展会",
    language: "zh-CN",
    images: { hero: "a/hero.jpg" },
    layout: "footage",
    shots: ["intro", "clips", "outro"],
    soundtrack: false,
    sfx: false,
    clips: [{ src: "a/talk.mp4", sound: true, speech: "zh-CN", transcript: [{ start: 0.5, end: 2, text: "欢迎来到展台" }, { start: 2.5, end: 3.6, text: "这是新机型" }] }],
    translations: { en: { name: "Expo", clips: [{ transcript: [{ text: "Welcome to the booth" }, { text: "This is the new model" }] }] } },
  };
  writeFileSync(file, JSON.stringify(raw));
  assert.ok(collectTexts(raw as never)["clips.0.transcript.0.text"], "opm translate translates the transcript");
  const en = loadProduct(file, undefined, { lang: "en" });
  assert.ok(en.ok, JSON.stringify(en.errors));
  assert.equal(en.product!.clips[0]!.transcript![0]!.text, "Welcome to the booth");
  assert.equal(en.product!.clips[0]!.transcript![0]!.start, 0.5, "times stay as written once");
  const out = path.join(dir, "out");
  generateProject(en.product!, { format: "landscape", outDir: out });
  const srt = readFileSync(path.join(out, "captions.srt"), "utf8");
  assert.match(srt, /Welcome to the booth/);
  assert.doesNotMatch(srt, /欢迎/);
  assert.ok(!loadProduct((writeFileSync(file, JSON.stringify({ ...raw, clips: [{ src: "a/talk.mp4", transcript: [{ start: 2, end: 1, text: "x" }] }] })), file)).ok);
});

test("transcript: writing it needs the speech add-on, and says how to get it", needsFfmpeg, () => {
  const dir = tmp();
  video(path.join(dir, "talk.mp4"), "testsrc2", true);
  writeFileSync(path.join(dir, "product.json"), JSON.stringify({ name: "x", clips: [{ src: "talk.mp4", speech: true }, { src: "talk.mp4" }] }));
  assert.throws(() => writeTranscripts(path.join(dir, "product.json")), (e: unknown) => e instanceof SpeechError && /opm setup speech/.test((e as Error).message));
  writeFileSync(path.join(dir, "p2.json"), JSON.stringify({ name: "x", clips: [{ src: "talk.mp4" }] }));
  assert.equal(writeTranscripts(path.join(dir, "p2.json")).clips, 0, "only clips with speech");
});

// --- 3 models -------------------------------------------------------------------------------------

test("models: engines with a key are listed; the check asks for the color of a red picture", needsFfmpeg, async () => {
  assert.deepEqual(configuredEngines({ ARK_API_KEY: "k", GEMINI_API_KEY: "g" }), ["doubao", "gemini"]);
  assert.deepEqual(configuredEngines({}), []);
  let images = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const j = JSON.parse(body);
      images += (j.messages[1].content as { type: string }[]).filter((c) => c.type === "image_url").length;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: '{"color": "Red"}' } }] }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/chat/completions`;
    const r = await checkModels(["openai"], { url, model: "test-vision" });
    assert.equal(r[0]!.ok, true, JSON.stringify(r));
    assert.equal(images, 1);
    const none = await checkModels(["doubao"]);
    assert.match(none[0]!.error!, /ARK_API_KEY/);
  } finally {
    server.close();
  }
});

// --- 4 batches, 5 brand -----------------------------------------------------------------------------

test("recap --each: one product.json per folder of footage, themes from themes.csv or the folder name", needsFfmpeg, async () => {
  const root = tmp();
  video(path.join(root, "shanghai-expo", "a.mp4"));
  video(path.join(root, "factory", "b.mp4"), "testsrc");
  mkdirSync(path.join(root, "empty"));
  writeFileSync(path.join(root, "themes.csv"), "folder,theme\nshanghai-expo,上海机器人展现场\n");
  const r = await recapEach(root, { engine: "none", log: () => {} });
  assert.deepEqual(r.map((x) => [x.folder, x.theme, !!x.result]), [["factory", "factory", true], ["shanghai-expo", "上海机器人展现场", true]]);
  const p = JSON.parse(readFileSync(path.join(root, "shanghai-expo", "product.json"), "utf8"));
  assert.equal(p.name, "上海机器人展现场");
  assert.equal(p.language, "zh-CN");
  const again = await recapEach(root, { theme: "{folder} highlights", engine: "none", force: true, log: () => {} });
  assert.equal(again[0]!.theme, "factory highlights");
});

test("recap: a brand.json next to the footage gives the logo and colors, its bumpers frame the video, its link stays", needsFfmpeg, async () => {
  const root = tmp();
  video(path.join(root, "expo", "a.mp4"));
  video(path.join(root, "bumper.mp4"));
  spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=200x200", "-frames:v", "1", path.join(root, "logo.png")]);
  writeFileSync(path.join(root, "brand.json"), JSON.stringify({ brand: { name: "Acme", logo: "logo.png", colors: { primary: "#123456" } }, bumpers: { open: "bumper.mp4" }, cta: { headline: "Visit us", url: "https://acme.example" } }));
  const r = await recapFootage(path.join(root, "expo"), { theme: "Robot expo", engine: "none", log: () => {} });
  const raw = JSON.parse(readFileSync(r.product, "utf8"));
  assert.equal(raw.brandKit, "../brand.json");
  assert.deepEqual(raw.shots, ["brand-in", "intro", "clips", "outro"]);
  assert.equal(raw.bumpers, undefined, "the kit holds them");
  assert.deepEqual(raw.cta, { headline: "Visit us", url: "https://acme.example" });
  const v = loadProduct(r.product);
  assert.ok(v.ok, JSON.stringify(v.errors));
  assert.equal(v.product!.brand.name, "Acme");
});

// --- 6 studio --------------------------------------------------------------------------------------

test("studio: the page makes a shot list and a video from a footage folder inside the product's folder", needsFfmpeg, async () => {
  const dir = tmp();
  video(path.join(dir, "footage", "a.mp4"));
  const file = path.join(dir, "product.json");
  writeFileSync(file, JSON.stringify({ name: "start" }));
  const s = await startStudio(file, { port: 0, noPlayer: true });
  const post = (p: string, body: unknown, token: string) =>
    new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
      const u = new URL(p, s.url);
      const q = http.request({ host: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { host: u.host, "x-opm-token": token } }, (r) => {
        let b = "";
        r.on("data", (c) => (b += c));
        r.on("end", () => resolve({ status: r.statusCode ?? 0, json: JSON.parse(b || "{}") }));
      });
      q.on("error", reject);
      q.end(JSON.stringify(body));
    });
  try {
    const page = await (await fetch(s.url)).text();
    const token = page.match(/const TOKEN = "([0-9a-f]+)"/)![1]!;
    assert.equal((await post("/api/recap", { folder: "../", theme: "x", local: true }, token)).status, 400);
    assert.equal((await post("/api/recap", { folder: "footage", theme: "", local: true }, token)).status, 400);
    const sl = await post("/api/shotlist", { folder: "plan", theme: "Factory tour", local: true }, token);
    assert.equal(sl.json.ok, true);
    assert.ok(existsSync(path.join(dir, "plan", "prompts.csv")));
    const rc = await post("/api/recap", { folder: "footage", theme: "Factory tour", local: true }, token);
    assert.equal(rc.json.ok, true, JSON.stringify(rc.json));
    assert.equal((rc.json.raw as { name: string }).name, "Factory tour");
    assert.equal(JSON.parse(readFileSync(file, "utf8")).layout, "footage");
    assert.ok(existsSync(`${file}.recap-backup`));
    assert.match(page, /recapBtn/);
  } finally {
    await s.close();
  }
});
