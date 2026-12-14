import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { zipSync, unzipSync } from "fflate";
import { loadProduct, validateProduct } from "../../src/schema.ts";
import { generateProject } from "../../src/project.ts";
import { pullShop, readShopConfig, storeBase, parseEvery, draftFromShopify } from "../../src/shopapi.ts";
import { buildPack, platformText, hashtag, PACK_PLATFORMS } from "../../src/pack.ts";
import { addTemplate, newTemplate, resolveTemplateRef, updateTemplates, removeTemplate, listTemplates, checkFiles, readManifest, LOCK_FILE } from "../../src/templates.ts";
import { postData } from "../../src/publish.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tmp = () => mkdtempSync(path.join(tmpdir(), "opm-v07-"));
const cli = path.join(root, "dist/cli.js");
const opm = (cwd: string, ...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8", env: { ...process.env, OPM_HOME: path.join(cwd, ".opm-home") } });
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const hasGit = spawnSync("git", ["--version"]).status === 0;
const hero = path.join(root, "examples/tidewren-bottle/assets/hero.png");
const pro = path.join(root, "examples/tidewren-bottle-pro/product.json");

/** opm in a child process without blocking this one (the mock store answers from here). */
function opmAsync(cwd: string, args: string[], env: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [cli, ...args], { cwd, env: { ...process.env, ...env } });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => resolve({ code: code ?? 1, out }));
  });
}

// --- a mock store ------------------------------------------------------------------------------

interface Mock {
  url: string;
  close: () => Promise<void>;
  calls: string[];
  shopify: Record<string, unknown>[];
  woo: Record<string, unknown>[];
  variations: Record<string, Record<string, unknown>[]>;
}

async function mockStore(): Promise<Mock> {
  const png = readFileSync(hero);
  const m = { calls: [] as string[], shopify: [] as Record<string, unknown>[], woo: [] as Record<string, unknown>[], variations: {} as Record<string, Record<string, unknown>[]> };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const u = new URL(req.url!, "http://x");
      m.calls.push(`${req.method} ${u.pathname}`);
      const json = (status: number, v: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify(v));
      };
      if (u.pathname.startsWith("/img/")) {
        res.writeHead(200, { "content-type": "image/png" });
        return res.end(png);
      }
      if (u.pathname === "/admin/oauth/access_token") {
        const f = new URLSearchParams(body);
        if (f.get("grant_type") === "client_credentials" && f.get("client_id") === "cid" && f.get("client_secret") === "csecret") return json(200, { access_token: "from-grant", scope: "read_products", expires_in: 86399 });
        if (f.get("client_id") === "not-installed") return json(400, { error: "app_not_installed", error_description: "The application is not installed on this shop." });
        return json(400, { error: "invalid_client" });
      }
      if (u.pathname === "/admin/api/2026-10/graphql.json") {
        const tok = req.headers["x-shopify-access-token"];
        if (tok !== "shpat_test" && tok !== "from-grant") return json(401, { errors: "[API] Invalid API key or access token" });
        const vars = JSON.parse(body).variables as { after: string | null; query: string };
        const page = vars.after === null ? 0 : Number(vars.after);
        const nodes = m.shopify.slice(page, page + 1);
        return json(200, { data: { products: { pageInfo: { hasNextPage: page + 1 < m.shopify.length, endCursor: String(page + 1) }, nodes } } });
      }
      if (u.pathname.startsWith("/wp-json/wc/v3/")) {
        if (req.headers.authorization !== "Basic " + Buffer.from("ck_test:cs_test").toString("base64")) return json(401, { code: "woocommerce_rest_cannot_view" });
        if (u.pathname.endsWith("/settings/products")) return json(200, [{ id: "woocommerce_weight_unit", value: "g" }, { id: "woocommerce_dimension_unit", value: "mm" }]);
        const v = /\/products\/(\d+)\/variations$/.exec(u.pathname);
        if (v) return json(200, m.variations[v[1]!] ?? []);
        if (u.pathname.endsWith("/products")) {
          const page = Number(u.searchParams.get("page"));
          return json(200, m.woo.slice(page - 1, page), { "x-wp-totalpages": String(m.woo.length), "x-wp-total": String(m.woo.length) });
        }
      }
      json(404, { error: "not found" });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { ...m, url, close: () => new Promise<void>((r) => server.close(() => r())) } as Mock;
}

function shopifyProduct(url: string, over: Record<string, unknown> = {}) {
  return {
    id: "gid://shopify/Product/1001",
    handle: "trail-bottle",
    title: "Trail Bottle 750",
    vendor: "Tidewren",
    status: "ACTIVE",
    updatedAt: "2026-12-01T10:00:00Z",
    descriptionHtml: "<p>Keeps drinks cold for a long day.</p><ul><li>Double-wall steel</li><li>Fits cup holders</li></ul>",
    seo: { description: null },
    options: [{ name: "Color", optionValues: [{ name: "Teal" }, { name: "Sand" }] }, { name: "Size", optionValues: [{ name: "750 ml" }] }],
    media: { nodes: [{ image: { url: `${url}/img/hero.png` } }, { image: { url: `${url}/img/back.png` } }] },
    variants: {
      nodes: [
        { sku: "TB-T", selectedOptions: [{ name: "Color", value: "Teal" }, { name: "Size", value: "750 ml" }], media: { nodes: [{ image: { url: `${url}/img/teal.png` } }] }, inventoryItem: { measurement: { weight: { unit: "GRAMS", value: 410 } } } },
        { sku: "TB-S", selectedOptions: [{ name: "Color", value: "Sand" }, { name: "Size", value: "750 ml" }], media: { nodes: [{ image: { url: `${url}/img/sand.png` } }] }, inventoryItem: { measurement: { weight: { unit: "GRAMS", value: 410 } } } },
      ],
    },
    ...over,
  };
}

function shopConfig(dir: string, c: Record<string, unknown>): string {
  const f = path.join(dir, "shop.json");
  writeFileSync(f, JSON.stringify(c, null, 2));
  return f;
}

test("shop API: Shopify products in pages, with variants, specs and weight, then only changes", async () => {
  const s = await mockStore();
  const dir = tmp();
  const prev = process.env.SHOPIFY_ACCESS_TOKEN;
  process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
  try {
    s.shopify.push(shopifyProduct(s.url), shopifyProduct(s.url, { id: "gid://shopify/Product/1002", handle: "desk-lamp", title: "Desk Lamp", options: [{ name: "Title", optionValues: [{ name: "Default Title" }] }], media: { nodes: [{ image: { url: `${s.url}/img/lamp.png` } }] }, variants: { nodes: [{ sku: "DL-1", selectedOptions: [], media: { nodes: [] }, inventoryItem: null }] } }));
    const cfg = shopConfig(dir, { platform: "shopify", store: s.url, out: "products" });
    const r = await pullShop(cfg);
    assert.deepEqual(r.added.sort(), ["desk-lamp", "trail-bottle"]);
    const p = JSON.parse(readFileSync(path.join(dir, "products/trail-bottle/product.json"), "utf8"));
    assert.equal(p.name, "Trail Bottle 750");
    assert.equal(p.tagline, "Keeps drinks cold for a long day.");
    assert.deepEqual(p.features, ["Double-wall steel", "Fits cup holders"]);
    assert.deepEqual(p.variants.map((v: { name: string }) => v.name), ["Teal", "Sand"]);
    assert.deepEqual(p.specs, [{ label: "Size", value: "750 ml" }, { label: "Weight", value: "410 g" }]);
    assert.equal(p.brand.name, "Tidewren");
    assert.equal(p.sku, undefined, "two SKUs: no single sku");
    const lamp = JSON.parse(readFileSync(path.join(dir, "products/desk-lamp/product.json"), "utf8"));
    assert.equal(lamp.sku, "DL-1");
    assert.equal(lamp.specs, undefined, "the default Title option is not a spec");
    assert.ok(loadProduct(path.join(dir, "products/trail-bottle/product.json")).ok);
    assert.ok(existsSync(path.join(dir, "products/trail-bottle/images/hero.png")));

    // nothing changed: nothing written
    const r2 = await pullShop(cfg);
    assert.deepEqual(r2.unchanged.sort(), ["desk-lamp", "trail-bottle"]);
    assert.equal(r2.added.length + r2.updated.length, 0);

    // a change in the store, a hero photo swapped, and the team's own edit
    s.shopify[0] = shopifyProduct(s.url, { title: "Trail Bottle 750 Pro", media: { nodes: [{ image: { url: `${s.url}/img/hero-new.png` } }] } });
    writeFileSync(path.join(dir, "products/desk-lamp/product.edits.json"), JSON.stringify({ tagline: "Light where you need it", brand: { colors: { primary: "#1F3A5F" } } }));
    const r3 = await pullShop(cfg);
    assert.deepEqual(r3.updated.sort(), ["desk-lamp", "trail-bottle"]);
    assert.equal(JSON.parse(readFileSync(path.join(dir, "products/trail-bottle/product.json"), "utf8")).name, "Trail Bottle 750 Pro");
    const edited = JSON.parse(readFileSync(path.join(dir, "products/desk-lamp/product.json"), "utf8"));
    assert.equal(edited.tagline, "Light where you need it");
    assert.equal(edited.brand.name, "Tidewren", "edits merge into the store's brand");
    assert.equal(edited.brand.colors.primary, "#1F3A5F");
    assert.ok(s.calls.filter((c) => c === "GET /img/hero-new.png").length === 1, "the new hero photo is downloaded");

    // product.json edited by hand: kept, the store's version goes next to it
    const f = path.join(dir, "products/trail-bottle/product.json");
    writeFileSync(f, readFileSync(f, "utf8").replace("Trail Bottle 750 Pro", "My own name"));
    s.shopify[0] = shopifyProduct(s.url, { title: "Trail Bottle 750 Pro 2" });
    const r4 = await pullShop(cfg);
    assert.deepEqual(r4.conflicts, ["trail-bottle"]);
    assert.match(readFileSync(f, "utf8"), /My own name/);
    assert.match(readFileSync(path.join(dir, "products/trail-bottle/product.shop.json"), "utf8"), /Trail Bottle 750 Pro 2/);

    // gone from the store: reported, folder kept
    s.shopify.pop();
    const r5 = await pullShop(cfg);
    assert.deepEqual(r5.removed, ["desk-lamp"]);
    assert.ok(existsSync(path.join(dir, "products/desk-lamp/product.json")));
  } finally {
    if (prev === undefined) delete process.env.SHOPIFY_ACCESS_TOKEN;
    else process.env.SHOPIFY_ACCESS_TOKEN = prev;
    await s.close();
  }
});

test("shop API: Shopify client credentials grant, and a refused token", async () => {
  const s = await mockStore();
  const dir = tmp();
  const saved = { t: process.env.SHOPIFY_ACCESS_TOKEN, i: process.env.SHOPIFY_CLIENT_ID, c: process.env.SHOPIFY_CLIENT_SECRET };
  try {
    delete process.env.SHOPIFY_ACCESS_TOKEN;
    process.env.SHOPIFY_CLIENT_ID = "cid";
    process.env.SHOPIFY_CLIENT_SECRET = "csecret";
    s.shopify.push(shopifyProduct(s.url));
    const r = await pullShop(shopConfig(dir, { platform: "shopify", store: s.url }));
    assert.deepEqual(r.added, ["trail-bottle"]);
    assert.ok(s.calls.includes("POST /admin/oauth/access_token"));
    assert.ok(existsSync(path.join(dir, "products/trail-bottle/product.json")), "default out folder: products/");
    process.env.SHOPIFY_ACCESS_TOKEN = "wrong";
    await assert.rejects(pullShop(shopConfig(dir, { platform: "shopify", store: s.url })), /refused the credentials \(HTTP 401\)/);
    delete process.env.SHOPIFY_ACCESS_TOKEN;
    process.env.SHOPIFY_CLIENT_ID = "not-installed";
    await assert.rejects(pullShop(shopConfig(dir, { platform: "shopify", store: s.url })), /app_not_installed[\s\S]*click "Install app"/);
    // From the command line: the message, exit code 1, and no crash on the way out.
    const cfg = shopConfig(dir, { platform: "shopify", store: s.url });
    const cliRun = await opmAsync(dir, ["shop", "pull", cfg], { SHOPIFY_CLIENT_ID: "not-installed", SHOPIFY_CLIENT_SECRET: "x" });
    assert.equal(cliRun.code, 1, cliRun.out);
    assert.match(cliRun.out, /^opm: Shopify access token: HTTP 400 .*app_not_installed[\s\S]*Install app/);
    assert.doesNotMatch(cliRun.out, /Assertion failed/);
    delete process.env.SHOPIFY_CLIENT_ID;
    await assert.rejects(pullShop(shopConfig(dir, { platform: "shopify", store: s.url })), /no Shopify credentials/);
  } finally {
    for (const [k, v] of [["SHOPIFY_ACCESS_TOKEN", saved.t], ["SHOPIFY_CLIENT_ID", saved.i], ["SHOPIFY_CLIENT_SECRET", saved.c]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await s.close();
  }
});

test("shop API: WooCommerce products, variations with photos, store units and dimensions", async () => {
  const s = await mockStore();
  const dir = tmp();
  process.env.WOOCOMMERCE_CONSUMER_KEY = "ck_test";
  process.env.WOOCOMMERCE_CONSUMER_SECRET = "cs_test";
  try {
    s.woo.push(
      {
        id: 31, name: "Canvas Tote", slug: "canvas-tote", sku: "CT-1", type: "variable", status: "publish", date_modified_gmt: "2026-12-01T00:00:00",
        description: "<p>Heavy canvas tote.</p><ul><li>Inside zip pocket</li></ul>", short_description: "<p>Carries a laptop and lunch</p>",
        images: [{ src: `${s.url}/img/tote.png` }], attributes: [{ name: "Color", options: ["Navy", "Olive"], variation: true }, { name: "Material", options: ["Cotton canvas"], variation: false }],
        dimensions: { length: "120", width: "380", height: "420" }, weight: "650", brands: [{ name: "Packwell" }],
      },
      { id: 32, name: "Plain Mug", slug: "plain-mug", sku: "PM-1", type: "simple", status: "publish", description: "", short_description: "", images: [{ src: `${s.url}/img/mug.png` }], attributes: [], dimensions: { length: "", width: "", height: "" }, weight: "320" },
    );
    s.variations["31"] = [
      { sku: "CT-N", image: { src: `${s.url}/img/navy.png` }, attributes: [{ name: "Color", option: "Navy" }] },
      { sku: "CT-O", image: { src: `${s.url}/img/olive.png` }, attributes: [{ name: "Color", option: "Olive" }] },
    ];
    const r = await pullShop(shopConfig(dir, { platform: "woocommerce", store: s.url, out: "woo" }));
    assert.deepEqual(r.added, ["canvas-tote", "plain-mug"]);
    const p = JSON.parse(readFileSync(path.join(dir, "woo/canvas-tote/product.json"), "utf8"));
    assert.equal(p.tagline, "Carries a laptop and lunch");
    assert.deepEqual(p.features, ["Inside zip pocket"]);
    assert.deepEqual(p.variants.map((v: { name: string }) => v.name), ["Navy", "Olive"]);
    assert.deepEqual(p.dimensions, { width: "380 mm", height: "420 mm", depth: "120 mm", weight: "650 g" });
    assert.deepEqual(p.specs, [{ label: "Material", value: "Cotton canvas" }]);
    assert.equal(p.brand.name, "Packwell");
    const mug = JSON.parse(readFileSync(path.join(dir, "woo/plain-mug/product.json"), "utf8"));
    assert.deepEqual(mug.specs, [{ label: "Weight", value: "320 g" }]);
    assert.ok(s.calls.includes("GET /wp-json/wc/v3/products/31/variations"));
    assert.ok(!s.calls.includes("GET /wp-json/wc/v3/products/32/variations"), "simple products have no variations to ask for");
  } finally {
    delete process.env.WOOCOMMERCE_CONSUMER_KEY;
    delete process.env.WOOCOMMERCE_CONSUMER_SECRET;
    await s.close();
  }
});

test("shop API: credentials stay out of files, HTTPS only, --every bounds", () => {
  const dir = tmp();
  assert.throws(() => readShopConfig(shopConfig(dir, { platform: "shopify", store: "acme", accessToken: "shpat_x" })), /looks like a credential/);
  assert.throws(() => readShopConfig(shopConfig(dir, { platform: "etsy", store: "acme" })), /"platform" must be/);
  assert.equal(storeBase({ platform: "shopify", store: "acme" }), "https://acme.myshopify.com");
  assert.equal(storeBase({ platform: "woocommerce", store: "shop.example.com/" }), "https://shop.example.com");
  assert.throws(() => storeBase({ platform: "woocommerce", store: "http://shop.example.com" }), /https/);
  assert.equal(parseEvery("15m"), 900);
  assert.equal(parseEvery("1h"), 3600);
  assert.throws(() => parseEvery("10s"), /at least 60/);
  // A product with nothing but a title still drafts (the photo check happens when writing).
  assert.equal(draftFromShopify({ id: "1", handle: "x", title: "X" }).name, "X");
});

test("shop sync: pull, then make only what changed (CLI, generate only)", async () => {
  const s = await mockStore();
  const dir = tmp();
  try {
    s.shopify.push(shopifyProduct(s.url));
    const cfg = shopConfig(dir, { platform: "shopify", store: s.url, out: "products" });
    const env = { SHOPIFY_ACCESS_TOKEN: "shpat_test" };
    const a = await opmAsync(dir, ["shop", "sync", cfg, "--generate-only", "--format", "landscape", "--out", "out"], env);
    assert.equal(a.code, 0, a.out);
    assert.match(a.out, /\+ products[\\/]trail-bottle  \(new\)/);
    assert.ok(existsSync(path.join(dir, "out/trail-bottle/index.html")));
    const b = await opmAsync(dir, ["shop", "sync", cfg, "--generate-only", "--format", "landscape", "--out", "out"], env);
    assert.equal(b.code, 0, b.out);
    assert.match(b.out, /unchanged since the last run, skipped/);
    s.shopify[0] = shopifyProduct(s.url, { title: "Trail Bottle 1 L" });
    const c = await opmAsync(dir, ["shop", "sync", cfg, "--generate-only", "--format", "landscape", "--out", "out"], env);
    assert.match(c.out, /~ products[\\/]trail-bottle  \(changed in the store\)/);
    assert.doesNotMatch(c.out, /unchanged since the last run/);
    assert.match(readFileSync(path.join(dir, "out/trail-bottle/meta.json"), "utf8"), /Trail Bottle 1 L/);
  } finally {
    await s.close();
  }
});

// --- watch folder ------------------------------------------------------------------------------

test("watch --once: product folders and spreadsheets in the folder are made, unchanged ones skipped", () => {
  const dir = tmp();
  const inbox = path.join(dir, "inbox");
  mkdirSync(path.join(inbox, "bottle"), { recursive: true });
  writeFileSync(path.join(inbox, "bottle/product.json"), JSON.stringify({ name: "Watch Bottle", images: { hero } }));
  mkdirSync(path.join(inbox, "photos-only"));
  cpSync(hero, path.join(inbox, "photos-only/hero.png"));
  writeFileSync(path.join(inbox, "list.csv"), `folder,name,hero\nmug,Watch Mug,${hero.split(path.sep).join("/")}\n`);
  const a = opm(dir, "watch", "inbox", "--once", "--generate-only", "--format", "landscape", "--out", "out");
  assert.equal(a.status, 0, a.stderr + a.stdout);
  assert.match(a.stdout, /list\.csv: 1 product\(s\)/);
  assert.match(a.stdout, /photos-only: photos but no product\.json yet/);
  assert.ok(existsSync(path.join(dir, "out/bottle/index.html")));
  assert.ok(existsSync(path.join(dir, "out/mug/index.html")));
  const b = opm(dir, "watch", "inbox", "--once", "--generate-only", "--format", "landscape", "--out", "out");
  assert.equal((b.stdout.match(/unchanged since the last run/g) ?? []).length, 2, b.stdout);
  assert.doesNotMatch(b.stdout, /list\.csv/, "an unchanged spreadsheet is not imported again");
  // A changed spreadsheet writes its own products again; other folders are left alone.
  writeFileSync(path.join(inbox, "list.csv"), `folder,name,hero\nmug,Watch Mug Large,${hero.split(path.sep).join("/")}\n`);
  const c = opm(dir, "watch", "inbox", "--once", "--generate-only", "--format", "landscape", "--out", "out");
  assert.match(c.stdout, /list\.csv: 1 product\(s\)/);
  assert.equal((c.stdout.match(/unchanged since the last run/g) ?? []).length, 1, c.stdout);
  assert.match(readFileSync(path.join(dir, "out/mug/meta.json"), "utf8"), /Watch Mug Large/);
});

// --- distribution pack -------------------------------------------------------------------------

test("pack text: titles and captions fit each platform; hashtags cleaned and capped", () => {
  const post = {
    name: "Trail Bottle 750",
    tagline: "Cold all day",
    language: "en",
    features: ["Double-wall steel", "Fits cup holders"],
    specs: [{ label: "Capacity", value: "750 ml" }],
    cta: { headline: "Shop now", url: "https://example.com/p" },
    hashtags: ["#trail bottle", "outdoors", "hydrate", "steel", "camping", "hiking"],
  };
  const tt = platformText(post, "tiktok");
  assert.equal(tt.title, undefined);
  assert.match(tt.caption, /^Trail Bottle 750: Cold all day\n\n• Double-wall steel/);
  assert.doesNotMatch(tt.caption, /Capacity/, "short social captions leave specs out");
  assert.deepEqual(tt.hashtags, ["trailbottle", "outdoors", "hydrate", "steel", "camping"]);
  assert.match(tt.notes.join(), /1 hashtag\(s\) left out/);
  const yt = platformText(post, "youtube");
  assert.equal(yt.title, "Trail Bottle 750: Cold all day");
  assert.match(yt.caption, /Capacity: 750 ml/);
  assert.match(yt.caption, /https:\/\/example\.com\/p/);
  const az = platformText(post, "amazon");
  assert.equal(az.caption, "");
  assert.deepEqual(az.hashtags, []);
  assert.equal(hashtag("#Café Noir!"), "CaféNoir");
  // Too long for the caption: specs go first, then selling points from the end.
  const long = { ...post, features: Array.from({ length: 6 }, (_, i) => `Selling point number ${i + 1} `.repeat(30)) };
  const ig = platformText(long, "reels");
  assert.ok([...ig.caption].length <= PACK_PLATFORMS.reels!.caption);
  assert.match(ig.notes.join(), /selling point\(s\) left out/);
  const longTitle = platformText({ ...post, name: "N".repeat(150) }, "youtube");
  assert.ok([...longTitle.title!].length <= 100);
});

test("pack: per-platform folders with video, cover at the platform's size, captions, subtitles and upload sheets", { skip: !hasFfmpeg && "needs ffmpeg" }, () => {
  const dir = tmp();
  const out = path.join(dir, "out");
  const p = loadProduct(pro).product!;
  for (const format of ["landscape", "portrait"] as const) {
    const g = generateProject(p, { outDir: path.join(out, "bottle", format), format, force: true });
    const [w, h] = format === "landscape" ? [320, 180] : [180, 320];
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=size=${w}x${h}:rate=30:duration=2`, "-pix_fmt", "yuv420p", `${g.dir}.mp4`]);
    assert.equal(r.status, 0);
  }
  const r = buildPack(out, { platforms: ["tiktok", "youtube", "facebook", "amazon", "instagram"], zip: true });
  // One product rendered straight into its folder: items are named after that folder.
  const single = path.join(dir, "single");
  cpSync(path.join(out, "bottle"), single, { recursive: true });
  assert.deepEqual(buildPack(single, { platforms: ["tiktok"] }).items.map((i) => i.item), ["single"]);
  assert.deepEqual(r.missing, [{ platform: "instagram", formats: ["feed", "square"] }]);
  const tk = path.join(out, "pack/tiktok/bottle");
  assert.deepEqual(readdirSync(tk).sort(), ["caption.txt", "cover.jpg", "upload.json", "video.mp4"]);
  const size = (f: string) => spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim();
  assert.equal(size(path.join(tk, "cover.jpg")), "1080,1920");
  assert.equal(size(path.join(out, "pack/youtube/bottle/cover.jpg")), "1280,720");
  assert.ok(statSync(path.join(out, "pack/youtube/bottle/cover.jpg")).size <= 2 * 1024 ** 2);
  assert.ok(existsSync(path.join(out, "pack/youtube/bottle/subtitles.srt")));
  assert.ok(existsSync(path.join(out, "pack/facebook/bottle/video.en_US.srt")), "Facebook reads the language from the file name");
  assert.equal(size(path.join(out, "pack/facebook/bottle/video.mp4")).split("\n")[0], "180,320", "Facebook takes 9:16 when there is no 4:5 or 1:1");
  assert.match(readFileSync(path.join(out, "pack/amazon/bottle/title.txt"), "utf8"), /Trailflask/);
  assert.ok(!existsSync(path.join(out, "pack/amazon/bottle/caption.txt")));
  const csv = readFileSync(path.join(out, "pack/tiktok/uploads.csv"), "utf8");
  assert.ok(csv.startsWith("﻿item,product,"));
  assert.match(csv, /bottle\/video\.mp4/);
  const up = JSON.parse(readFileSync(path.join(tk, "upload.json"), "utf8"));
  assert.equal(up.format, "portrait");
  assert.deepEqual(up.hashtags, postData(p).hashtags.slice(0, 5));
  assert.match(readFileSync(path.join(out, "pack/README.md"), "utf8"), /- \[ \] `tiktok\/bottle\/`/);
  const z = unzipSync(readFileSync(path.join(out, "pack/tiktok.zip")));
  assert.ok(z["tiktok/bottle/video.mp4"] && z["tiktok/uploads.csv"]);
  // Packing again replaces the platform folders, and does not pack the pack.
  const again = buildPack(out, { platforms: ["tiktok"] });
  assert.equal(again.items.length, 1);
  assert.throws(() => buildPack(tmp()), /no rendered videos/);
});

// --- team templates ----------------------------------------------------------------------------

test("templates: make one from a product, install from a folder and a zip, use @refs, update and remove", () => {
  const dir = tmp();
  const src = path.join(dir, "harbor-src");
  const made = newTemplate(src, "harbor", { file: pro, product: JSON.parse(readFileSync(pro, "utf8")) });
  assert.deepEqual(Object.keys(made.manifest.themes!), ["harbor"]);
  assert.deepEqual(Object.keys(made.manifest.scenes!), ["warranty"]);
  assert.deepEqual(Object.keys(made.manifest.bumpers!), ["close"]);
  assert.match(readFileSync(path.join(src, "scenes/warranty/warranty.html"), "utf8"), /src="files\/shield\.png"/, "files outside the scene's folder come along");
  assert.ok(existsSync(path.join(src, "themes/harbor.css")));
  assert.deepEqual(checkFiles(src, readManifest(src)), []);

  const proj = path.join(dir, "proj");
  mkdirSync(path.join(proj, "items/bottle"), { recursive: true });
  const a = addTemplate(src, { cwd: proj });
  assert.equal(a.name, "harbor");
  assert.ok(existsSync(path.join(proj, "opm-templates/harbor/opm-template.json")));
  const lock = JSON.parse(readFileSync(path.join(proj, "opm-templates", LOCK_FILE), "utf8"));
  assert.equal(lock.harbor.version, "1.0.0");
  assert.equal(lock.harbor.hash, a.hash);

  // A product deeper in the project finds the template by walking up.
  const raw = JSON.parse(readFileSync(pro, "utf8"));
  const product = {
    ...raw,
    images: { hero, details: raw.images.details.map((d: { src: string; caption?: string }) => ({ ...d, src: path.resolve(path.dirname(pro), d.src) })) },
    brand: { ...raw.brand, logo: path.resolve(path.dirname(pro), raw.brand.logo) },
    beforeAfter: { ...raw.beforeAfter, before: path.resolve(path.dirname(pro), raw.beforeAfter.before), after: path.resolve(path.dirname(pro), raw.beforeAfter.after) },
    certs: raw.certs.map((c: { image?: string }) => (c.image ? { ...c, image: path.resolve(path.dirname(pro), c.image) } : c)),
    music: { ...raw.music, src: "@harbor/music" },
    theme: "@harbor/harbor",
    customScenes: [{ ...raw.customScenes[0], file: "@harbor/warranty" }],
    // Video bumpers are measured with ffprobe.
    bumpers: hasFfmpeg ? { close: { src: "@harbor/close", duration: 2.5 } } : undefined,
  };
  const v = validateProduct(product, path.join(proj, "items/bottle"));
  assert.ok(v.ok, JSON.stringify(v.errors));
  assert.equal(v.product!.theme!.name, "Harbor");
  assert.ok(v.product!.customScenes[0]!.file.absPath.startsWith(path.join(proj, "opm-templates", "harbor")));
  const g = generateProject(v.product!, { outDir: path.join(dir, "gen"), format: "landscape", force: true });
  assert.ok(g.scenes.some((s) => s.startsWith("custom")));
  assert.ok(existsSync(path.join(g.dir, "assets/custom-warranty/1-shield.png")));

  // Clear errors for a missing template or item.
  const missing = validateProduct({ name: "X", images: { hero }, theme: "@nope/x" }, path.join(proj, "items/bottle"));
  assert.match(missing.errors[0]!.message, /template "nope" is not installed\. Add it with: opm template add/);
  const noItem = validateProduct({ name: "X", images: { hero }, theme: "@harbor/missing" }, path.join(proj, "items/bottle"));
  assert.match(noItem.errors[0]!.message, /has no "missing"\. It has: .*@harbor\/harbor/);
  assert.throws(() => resolveTemplateRef("@harbor", proj), /has no brand kit/);

  // A brand kit inside the template, with a shared scene, used as "brandKit": "@name".
  writeFileSync(path.join(src, "brand.json"), JSON.stringify({ brand: { name: "Harbor Co", colors: { primary: "#12355B" } }, theme: "themes/harbor.json", customScenes: [{ id: "warranty", file: "scenes/warranty/warranty.html", text: { years: "2 years", headline: "Two-year warranty", note: "Shared by the team" } }] }));
  const m = readManifest(src);
  writeFileSync(path.join(src, "opm-template.json"), JSON.stringify({ ...m, version: "1.1.0", brandKit: "brand.json" }));
  const u = updateTemplates([], { cwd: proj });
  assert.equal(u[0]!.changed, true);
  assert.equal(u[0]!.previous!.version, "1.0.0");
  const k = validateProduct({ name: "Kit user", images: { hero }, brandKit: "@harbor" }, path.join(proj, "items/bottle"));
  assert.ok(k.ok, JSON.stringify(k.errors));
  assert.equal(k.product!.brand.name, "Harbor Co");
  assert.equal(k.product!.customScenes.length, 1);
  assert.equal(updateTemplates(["harbor"], { cwd: proj })[0]!.changed, false);

  // From a .zip that wraps one folder.
  const files: Record<string, Uint8Array> = {};
  const walk = (d: string, rel: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name), `${rel}${e.name}/`);
      else files[`${rel}${e.name}`] = readFileSync(path.join(d, e.name));
    }
  };
  walk(src, "harbor-main/");
  const zip = path.join(dir, "harbor.zip");
  writeFileSync(zip, zipSync(files));
  const proj2 = path.join(dir, "proj2");
  mkdirSync(proj2);
  assert.equal(addTemplate(zip, { cwd: proj2 }).name, "harbor");
  assert.equal(listTemplates(proj2)[0]!.manifest.version, "1.1.0");
  removeTemplate("harbor", { cwd: proj2 });
  assert.equal(listTemplates(proj2).filter((t) => t.scope === "project").length, 0);

  // A template that lists a file it does not have is refused.
  const bad = path.join(dir, "bad");
  mkdirSync(bad);
  writeFileSync(path.join(bad, "opm-template.json"), JSON.stringify({ name: "bad", themes: { x: "themes/x.json" }, scenes: { y: "../outside.html" } }));
  assert.throws(() => addTemplate(bad, { cwd: proj2 }), /not complete:[\s\S]*themes\.x: file not found[\s\S]*points outside/);
});

test("templates CLI: add from a git repository, list, check; --global goes to OPM_HOME", { skip: !hasGit && "needs git" }, () => {
  const dir = tmp();
  const src = path.join(dir, "team-templates");
  newTemplate(src, "acme", { file: pro, product: JSON.parse(readFileSync(pro, "utf8")) });
  const git = (...a: string[]) => spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "-c", "init.defaultBranch=main", ...a], { cwd: src, encoding: "utf8" });
  assert.equal(git("init", "-q").status, 0);
  git("add", ".");
  assert.equal(git("commit", "-qm", "templates").status, 0);
  git("tag", "v1");
  const url = "file://" + src.split(path.sep).join("/").replace(/^([A-Za-z]):/, "/$1:");
  const r = opm(dir, "template", "add", url, "--ref", "v1");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /"@acme\/harbor"  themes/);
  const lock = JSON.parse(readFileSync(path.join(dir, "opm-templates", LOCK_FILE), "utf8"));
  assert.match(lock.acme.commit, /^[0-9a-f]{40}$/);
  assert.equal(lock.acme.ref, "v1");
  assert.match(opm(dir, "template", "list").stdout, /acme 1\.0\.0  \(project:/);
  assert.equal(opm(dir, "template", "check", path.join(dir, "opm-templates/acme")).status, 0);
  const g = opm(dir, "template", "add", src, "--global");
  assert.equal(g.status, 0, g.stderr);
  assert.ok(existsSync(path.join(dir, ".opm-home/templates/acme/opm-template.json")));
  rmSync(path.join(dir, "opm-templates/acme/themes/harbor.css"));
  const bad = opm(dir, "template", "check", path.join(dir, "opm-templates/acme"));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /harbor\.css/);
});

test("JSON files saved with a byte order mark (Windows Notepad, PowerShell 5) are read", () => {
  const d = tmp();
  const bom = String.fromCharCode(0xfeff);
  writeFileSync(path.join(d, "shop.json"), bom + JSON.stringify({ platform: "shopify", store: "acme" }));
  assert.equal(readShopConfig(path.join(d, "shop.json")).config.store, "acme");
  // A product without video bumpers: unit tests run without FFmpeg.
  const plain = path.join(root, "examples/tidewren-bottle/product.json");
  const p = readFileSync(plain, "utf8");
  const dir = path.dirname(plain);
  const copy = path.join(dir, "product.bom-test.json");
  writeFileSync(copy, bom + p);
  try {
    const r = loadProduct(copy);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
  } finally {
    rmSync(copy, { force: true });
  }
  rmSync(d, { recursive: true, force: true });
});

test("Shopify: a long 'heading<br>explanation' bullet keeps its heading as the selling point", () => {
  const long = "Effectively reduces acne-causing bacteria and calms the skin, used a few minutes a day for a clearer look over the following weeks.";
  const d = draftFromShopify({
    id: "gid://shopify/Product/1",
    handle: "light-device",
    title: "Light Therapy Device",
    descriptionHtml: `<p>Light therapy at home.</p><ul><li><strong>Blue light (415 nm)</strong><br>${long}</li><li>Red light: ${long}</li><li>${long}</li><li>Short point</li></ul>`,
  });
  assert.deepEqual(d.features, ["Blue light (415 nm)", "Red light", "Short point"]);
  assert.ok(d.notes.some((n) => n.includes('shortened to its first line: "Blue light (415 nm)"')), d.notes.join("\n"));
  assert.ok(d.notes.some((n) => n.includes("left out")), "a long bullet with no heading is still left out");
});

test("render: a missing FFmpeg is reported before the render starts, with how to install it", async () => {
  const { requireFfmpeg } = await import("../../src/render.ts");
  const saved = process.env.HYPERFRAMES_FFMPEG_PATH;
  process.env.HYPERFRAMES_FFMPEG_PATH = path.join(tmpdir(), "no-such-ffmpeg-here");
  try {
    assert.throws(() => requireFfmpeg(), /ffmpeg[\s\S]*not found[\s\S]*Install it with/);
  } finally {
    if (saved === undefined) delete process.env.HYPERFRAMES_FFMPEG_PATH;
    else process.env.HYPERFRAMES_FFMPEG_PATH = saved;
  }
});
