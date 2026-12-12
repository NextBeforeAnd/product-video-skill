import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { scanFolder, serveView, viewHtml, writeView } from "../../src/view.ts";

function fakeOutput(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "opm-view-"));
  for (const [lang, format] of [["en", "portrait"], ["zh-CN", "square"]] as const) {
    const p = path.join(dir, lang, format);
    mkdirSync(path.join(p, "assets"), { recursive: true });
    writeFileSync(path.join(p, "assets", "stray.mp4"), "not an output");
    writeFileSync(path.join(p, "meta.json"), JSON.stringify({ name: `Bottle </script><b>x</b>`, format, style: "classic", language: lang, duration: 9, coverAt: 1, scenes: [{ id: "intro", shot: "intro", start: 0, duration: 4 }, { id: "outro", shot: "outro", start: 4, duration: 5 }] }));
  }
  writeFileSync(path.join(dir, "en", "portrait.mp4"), Buffer.from("0123456789abcdef"));
  writeFileSync(path.join(dir, "en", "portrait-cover.png"), "png");
  writeFileSync(path.join(dir, "en", "portrait.gif"), "gif");
  mkdirSync(path.join(dir, "en", "portrait-preview"));
  writeFileSync(path.join(dir, "en", "portrait-preview", "frame-00-at-2s.png"), "png");
  writeFileSync(path.join(dir, "en", "portrait-preview", "contact-sheet.jpg"), "jpg");
  writeFileSync(path.join(dir, "batch-report.json"), JSON.stringify({ products: [{ folder: "a", name: "A", ok: false, error: "no hero", files: [] }] }));
  writeFileSync(path.join(dir, "secret.txt"), "not served");
  return dir;
}

test("view: finds projects, videos, covers, exports, preview frames and the batch report", () => {
  const dir = fakeOutput();
  const d = scanFolder(dir);
  assert.deepEqual(d.items.map((i) => i.key), ["en/portrait", "zh-CN/square"]);
  const [en, zh] = d.items;
  assert.equal(en!.video, "en/portrait.mp4");
  assert.equal(en!.cover, "en/portrait-cover.png");
  assert.deepEqual(en!.extras, ["en/portrait.gif"]);
  assert.deepEqual(en!.frames, ["en/portrait-preview/frame-00-at-2s.png"]);
  assert.deepEqual(en!.sheets, ["en/portrait-preview/contact-sheet.jpg"]);
  assert.equal(en!.scenes.length, 2);
  assert.equal(zh!.video, undefined, "a project that is not rendered yet still shows");
  assert.equal(d.batch?.[0]?.error, "no hero");
  // Text from the product cannot break out of the embedded data.
  const html = viewHtml(d);
  assert.equal(html.match(/<\/script>/g)?.length, 2);
  const { file } = writeView(dir);
  assert.equal(readFileSync(file, "utf8"), html);
});

test("view: the local server is read-only, stays inside the folder and serves byte ranges", async () => {
  const dir = fakeOutput();
  const { server, url } = await serveView(dir, 0);
  try {
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /en\/portrait\.mp4/);
    const part = await fetch(`${url}en/portrait.mp4`, { headers: { Range: "bytes=4-7" } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), "bytes 4-7/16");
    assert.equal(await part.text(), "4567");
    assert.equal((await fetch(`${url}secret.txt`)).status, 404, "only media, images, subtitles, post text and pages");
    writeFileSync(path.join(dir, "en", "portrait-post.txt"), "TITLE\nx");
    assert.equal((await fetch(`${url}en/portrait-post.txt`)).status, 200);
    assert.equal((await fetch(`${url}..%2F..%2Fetc%2Fpasswd`)).status, 404);
    assert.equal((await fetch(`${url}%2e%2e/%2e%2e/etc/hostname.json`)).status, 404);
    assert.equal((await fetch(url, { method: "POST", body: "x" })).status, 405);
  } finally {
    server.close();
  }
});

test("view: shows version, theme, subtitles and post text, and offers side-by-side comparison", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "opm-view-v-"));
  for (const v of ["main", "short"]) {
    const p = path.join(dir, v, "en", "feed");
    mkdirSync(p, { recursive: true });
    writeFileSync(path.join(p, "meta.json"), JSON.stringify({ name: "Bottle", format: "feed", style: "minimal", theme: "Harbor", language: "en", version: v, duration: 9, scenes: [] }));
    writeFileSync(path.join(p, "captions.vtt"), "WEBVTT\n");
    writeFileSync(path.join(p, "captions.srt"), "1\n");
    writeFileSync(path.join(p, "post.txt"), "TITLE\n");
    writeFileSync(path.join(dir, v, "en", "feed.mp4"), "mp4");
    writeFileSync(path.join(dir, v, "en", "feed.vtt"), "WEBVTT\n");
    writeFileSync(path.join(dir, v, "en", "feed-post.txt"), "TITLE\n");
  }
  const d = scanFolder(dir);
  assert.deepEqual(d.items.map((i) => [i.key, i.version, i.theme]), [["main/en/feed", "main", "Harbor"], ["short/en/feed", "short", "Harbor"]]);
  const it = d.items[0]!;
  assert.equal(it.vtt, "main/en/feed.vtt", "the file next to the video comes first");
  assert.equal(it.srt, "main/en/feed/captions.srt", "else the project's own");
  assert.equal(it.post, "main/en/feed-post.txt");
  const html = viewHtml(d);
  assert.match(html, /Compare side by side/);
  assert.match(html, /chips\("version", "Version"\)/);
  assert.match(html, /kind: "subtitles"/);
});
