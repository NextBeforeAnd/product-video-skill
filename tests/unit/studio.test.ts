import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

process.env.OPM_HOME = mkdtempSync(path.join(tmpdir(), "opm-studio-home-"));
const { startStudio, safeName, studioHtml } = await import("../../src/studio.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function call(url: string, opts: { method?: string; host?: string; token?: string; body?: Buffer | string } = {}): Promise<{ status: number; body: string; type?: string }> {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {};
    if (opts.host) headers.host = opts.host;
    if (opts.token) headers["x-opm-token"] = opts.token;
    const q = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: opts.method ?? "GET", headers }, (r) => {
      const parts: Buffer[] = [];
      r.on("data", (c) => parts.push(c));
      r.on("end", () => resolve({ status: r.statusCode ?? 0, body: Buffer.concat(parts).toString("utf8"), type: r.headers["content-type"] }));
    });
    q.on("error", reject);
    q.end(opts.body);
  });
}

test("studio: safe asset names", () => {
  assert.equal(safeName("My Photo (1).PNG"), "My-Photo-1.png");
  assert.equal(safeName("../../etc/passwd.png"), "passwd.png");
  assert.equal(safeName("产品图.jpg"), "file.jpg");
  assert.match(studioHtml("abc123"), /const TOKEN = "abc123"/);
});

test("studio: previews edits, saves product.json with a backup, takes uploads, and guards its files", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "opm-studio-"));
  cpSync(path.join(root, "examples/tidewren-bottle"), dir, { recursive: true });
  const file = path.join(dir, "product.json");
  const s = await startStudio(file, { port: 0, format: "square", noPlayer: true });
  try {
    const u = (p: string) => new URL(p, s.url).toString();
    // Pages from other sites can't use it.
    assert.equal((await call(u("/api/state"), { host: "evil.example" })).status, 421);
    assert.equal((await call(u("/api/save"), { method: "POST", body: "{}" })).status, 403);

    const state = JSON.parse((await call(u("/api/state"))).body);
    assert.equal(state.raw.name, "Trailflask 750 Insulated Steel Bottle");
    assert.ok(state.shots.some((x: { id: string }) => x.id === "specs"));
    assert.match((await call(u("/"))).body, new RegExp(s.token));

    const raw = { ...state.raw, tagline: "Cold for a whole day", shots: ["intro", "specs", "outro"], music: undefined };
    const pv = JSON.parse((await call(u("/api/preview"), { method: "POST", token: s.token, body: JSON.stringify({ raw, format: "portrait" }) })).body);
    assert.equal(pv.ok, true, JSON.stringify(pv));
    assert.deepEqual(pv.shots, ["intro", "specs", "outro"]);
    assert.equal(pv.format, "portrait");
    assert.match(readFileSync(path.join(s.previewDir, "compositions", "01-intro.html"), "utf8"), /Cold for a whole day/);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).tagline, "Double-wall bottle for long days outdoors", "preview does not write product.json");

    const bad = JSON.parse((await call(u("/api/preview"), { method: "POST", token: s.token, body: JSON.stringify({ raw: { ...raw, name: "" } }) })).body);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e: { path: string }) => e.path === "name"));
    const notSaved = JSON.parse((await call(u("/api/save"), { method: "POST", token: s.token, body: JSON.stringify({ raw: { ...raw, name: "" } }) })).body);
    assert.equal(notSaved.saved, undefined, "an invalid product is not saved");

    const saved = JSON.parse((await call(u("/api/save"), { method: "POST", token: s.token, body: JSON.stringify({ raw }) })).body);
    assert.equal(saved.saved, true);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).tagline, "Cold for a whole day");
    assert.equal(JSON.parse(readFileSync(`${file}.studio-backup`, "utf8")).tagline, "Double-wall bottle for long days outdoors");

    const png = readFileSync(path.join(dir, "assets/hero.png"));
    const up = JSON.parse((await call(u("/api/upload?name=" + encodeURIComponent("New hero.png")), { method: "POST", token: s.token, body: png })).body);
    assert.equal(up.path, "assets/New-hero.png");
    const again = JSON.parse((await call(u("/api/upload?name=New%20hero.png"), { method: "POST", token: s.token, body: png })).body);
    assert.equal(again.path, "assets/New-hero.png", "the same file is not copied twice");
    const other = JSON.parse((await call(u("/api/upload?name=New%20hero.png"), { method: "POST", token: s.token, body: readFileSync(path.join(dir, "assets/logo.png")) })).body);
    assert.equal(other.path, "assets/New-hero-2.png");
    assert.equal((await call(u("/api/upload?name=run.sh"), { method: "POST", token: s.token, body: "echo" })).status, 400);
    assert.ok(!existsSync(path.join(dir, "assets/run.sh")));

    const img = await call(u("/files/assets/New-hero.png"));
    assert.equal(img.status, 200);
    assert.equal(img.type, "image/png");
    assert.equal((await call(u("/files/product.json"))).status, 404, "only photos and videos are served");
    assert.equal((await call(u("/files/..%2F..%2Fetc%2Fhosts"))).status, 404);
  } finally {
    await s.close();
  }
});
