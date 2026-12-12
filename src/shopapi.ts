// Shop API import: products straight from a Shopify store (GraphQL Admin API) or a WooCommerce store
// (REST API v3), one folder per product, kept in step with the store. A later pull rewrites only the
// products that changed in the store, so `opm shop sync` (pull, then batch --changed-only) makes
// videos again for exactly those. Credentials come from environment variables, never from files.
import { createHash } from "node:crypto";
import { readJson } from "./json.ts";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { LIMITS } from "./schema.ts";
import { addSpec, shorten, slug, texts, writeDraft, type Draft } from "./shop.ts";

export const SHOP_STATE = ".opm-shop.json";
export const SHOPIFY_API_VERSION = "2026-10";

export interface ShopConfig {
  platform: "shopify" | "woocommerce";
  /** Shopify: "acme" or "acme.myshopify.com". WooCommerce: the site's address, "https://shop.example.com". */
  store: string;
  /** Product folders go here (relative to the config file). Default: the config file's folder + "/products". */
  out?: string;
  brandKit?: string;
  /** Shopify: product search ("status:active tag:video"). Default "status:active". */
  query?: string;
  /** WooCommerce filters. */
  status?: string;
  category?: number | string;
  tag?: number | string;
  /** Shopify API version (default 2026-10). */
  apiVersion?: string;
  /** Names of the environment variables to read, for more than one store. */
  env?: { token?: string; clientId?: string; clientSecret?: string; key?: string; secret?: string };
  /** WooCommerce units when the store's settings cannot be read. */
  units?: { weight?: string; dimension?: string };
  /** At most this many products (for a first try). */
  limit?: number;
}

const SECRET_KEYS = /token|secret|password|key$/i;

export function readShopConfig(file: string): { config: ShopConfig; dir: string } {
  const abs = path.resolve(file);
  if (!existsSync(abs)) throw new Error(`shop config not found: ${abs}`);
  let raw: unknown;
  try {
    raw = readJson(abs);
  } catch (e) {
    throw new Error(`${abs} is not valid JSON: ${(e as Error).message}`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${abs} must contain a JSON object`);
  const c = raw as Record<string, unknown>;
  for (const k of Object.keys(c)) {
    if (k !== "env" && SECRET_KEYS.test(k)) throw new Error(`${abs}: "${k}" looks like a credential. Keep credentials out of files: set them as environment variables (see "opm shop --help")`);
  }
  if (c.platform !== "shopify" && c.platform !== "woocommerce") throw new Error(`${abs}: "platform" must be "shopify" or "woocommerce"`);
  if (typeof c.store !== "string" || !c.store.trim()) throw new Error(`${abs}: "store" is required (Shopify: "your-store.myshopify.com"; WooCommerce: "https://your-site.com")`);
  return { config: c as unknown as ShopConfig, dir: path.dirname(abs) };
}

/** The store's base URL. HTTPS only, except for this computer (tests and local stores). */
export function storeBase(c: ShopConfig): string {
  let s = c.store.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(s)) {
    if (c.platform === "shopify" && !s.includes(".")) s = `${s}.myshopify.com`;
    s = `https://${s}`;
  }
  const u = new URL(s);
  if (u.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) throw new Error(`store address must start with https:// (credentials are sent to it): ${s}`);
  return s;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch with a timeout, and waits on 429 and 5xx (Retry-After or a growing pause), up to 5 tries. */
async function request(url: string, init: RequestInit, what: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60_000);
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: ctrl.signal });
    } catch (e) {
      clearTimeout(timer);
      if (attempt >= 5) throw new Error(`${what}: ${(e as Error).message}`);
      await sleep(500 * 2 ** attempt);
      continue;
    }
    clearTimeout(timer);
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      const after = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 30) * 1000 : 500 * 2 ** attempt);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      const body = (await res.text()).slice(0, 200);
      throw new Error(`${what}: the store refused the credentials (HTTP ${res.status}). ${body}`);
    }
    if (!res.ok) throw new Error(`${what}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  }
}

function env(name: string | undefined, fallback: string): string | undefined {
  return process.env[name ?? fallback]?.trim() || undefined;
}

// --- Shopify -------------------------------------------------------------------------------------

/** An Admin API token: SHOPIFY_ACCESS_TOKEN, or one asked for with the client credentials grant. */
async function shopifyToken(c: ShopConfig, base: string): Promise<string> {
  const token = env(c.env?.token, "SHOPIFY_ACCESS_TOKEN");
  if (token) return token;
  const id = env(c.env?.clientId, "SHOPIFY_CLIENT_ID");
  const secret = env(c.env?.clientSecret, "SHOPIFY_CLIENT_SECRET");
  if (!id || !secret) {
    throw new Error(`no Shopify credentials: set ${c.env?.token ?? "SHOPIFY_ACCESS_TOKEN"}, or ${c.env?.clientId ?? "SHOPIFY_CLIENT_ID"} and ${c.env?.clientSecret ?? "SHOPIFY_CLIENT_SECRET"} of an app in your store's organization with the read_products scope`);
  }
  let res: Response;
  try {
    res = await request(`${base}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }).toString(),
    }, "Shopify access token");
  } catch (e) {
    const m = (e as Error).message;
    const hint = /app_not_installed/.test(m)
      ? `the app is not installed on ${new URL(base).hostname}: in the Dev Dashboard, open the app, click "Install app" and pick this store`
      : /shop_not_permitted/.test(m)
        ? "the app and the store are in different organizations: create the app from this store's admin (Settings > Apps > Develop apps), or use an Admin API access token (SHOPIFY_ACCESS_TOKEN)"
        : /invalid_client|unauthorized_client/.test(m)
          ? "check the Client ID and Client secret (Dev Dashboard > the app > Settings)"
          : "";
    throw new Error(hint ? `${m}\n  ${hint}` : m);
  }
  const j = (await res.json()) as { access_token?: string };
  if (!j.access_token) throw new Error("Shopify access token: no access_token in the answer");
  return j.access_token;
}

const SHOPIFY_QUERY = `query Products($first: Int!, $after: String, $query: String) {
  products(first: $first, after: $after, query: $query, sortKey: ID) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id handle title vendor status updatedAt descriptionHtml
      seo { description }
      options { name optionValues { name } }
      media(first: 10) { nodes { ... on MediaImage { image { url } } } }
      variants(first: 50) {
        nodes {
          sku
          selectedOptions { name value }
          media(first: 1) { nodes { ... on MediaImage { image { url } } } }
          inventoryItem { measurement { weight { unit value } } }
        }
      }
    }
  }
}`;

interface ShopifyNode {
  id: string;
  handle: string;
  title: string;
  vendor?: string;
  status?: string;
  updatedAt?: string;
  descriptionHtml?: string;
  seo?: { description?: string | null };
  options?: { name: string; optionValues?: { name: string }[] }[];
  media?: { nodes: { image?: { url: string } }[] };
  variants?: {
    nodes: {
      sku?: string | null;
      selectedOptions?: { name: string; value: string }[];
      media?: { nodes: { image?: { url: string } }[] };
      inventoryItem?: { measurement?: { weight?: { unit: string; value: number } | null } | null } | null;
    }[];
  };
}

export async function fetchShopify(c: ShopConfig): Promise<ShopifyNode[]> {
  const base = storeBase(c);
  const token = await shopifyToken(c, base);
  const url = `${base}/admin/api/${c.apiVersion ?? SHOPIFY_API_VERSION}/graphql.json`;
  const out: ShopifyNode[] = [];
  let after: string | null = null;
  for (;;) {
    let body: { data?: { products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: ShopifyNode[] } }; errors?: { message: string; extensions?: { code?: string } }[] };
    for (let tries = 0; ; tries++) {
      const res = await request(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "X-Shopify-Access-Token": token },
        body: JSON.stringify({ query: SHOPIFY_QUERY, variables: { first: 25, after, query: c.query ?? "status:active" } }),
      }, "Shopify products");
      body = (await res.json()) as typeof body;
      // Over the query cost budget: wait for it to refill.
      if (body.errors?.some((e) => e.extensions?.code === "THROTTLED") && tries < 5) {
        await sleep(2000 * (tries + 1));
        continue;
      }
      break;
    }
    if (body.errors?.length) throw new Error(`Shopify products: ${body.errors.map((e) => e.message).join("; ")}`);
    const page = body.data?.products;
    if (!page) throw new Error("Shopify products: no products in the answer");
    out.push(...page.nodes);
    if (c.limit && out.length >= c.limit) return out.slice(0, c.limit);
    if (!page.pageInfo.hasNextPage || !page.pageInfo.endCursor) return out;
    after = page.pageInfo.endCursor;
  }
}

const GRAMS: Record<string, number> = { GRAMS: 1, KILOGRAMS: 1000, OUNCES: 28.3495, POUNDS: 453.592 };

export function draftFromShopify(n: ShopifyNode): Draft {
  const d: Draft = { folder: slug(n.handle || n.title), row: 0, name: "", features: [], specs: [], images: [], variants: [], notes: [] };
  texts(d, n.title ?? "", n.descriptionHtml ?? "", n.seo?.description ?? "");
  const variants = n.variants?.nodes ?? [];
  const skus = variants.map((v) => v.sku).filter((s): s is string => Boolean(s));
  if (skus.length === 1) d.sku = shorten(skus[0]!, LIMITS.sku);
  if (n.vendor) d.brand = shorten(n.vendor, LIMITS.brandName);
  for (const m of n.media?.nodes ?? []) if (m.image?.url && !d.images.includes(m.image.url)) d.images.push(m.image.url);
  for (const o of n.options ?? []) {
    const values = (o.optionValues ?? []).map((v) => v.name);
    if (/^title$/i.test(o.name) && values.length <= 1) continue;
    const withImage: { image: string; name: string }[] = [];
    for (const v of variants) {
      const value = v.selectedOptions?.find((s) => s.name === o.name)?.value;
      const img = v.media?.nodes.find((m) => m.image?.url)?.image?.url;
      if (value && img && !withImage.some((w) => w.name === value || w.image === img)) withImage.push({ image: img, name: shorten(value, LIMITS.variantName) ?? value });
    }
    if (d.variants.length === 0 && withImage.length >= 2) d.variants = withImage.slice(0, LIMITS.variants);
    else if (values.length) addSpec(d, o.name, values.join(" / "));
  }
  const w = variants.find((v) => v.inventoryItem?.measurement?.weight?.value)?.inventoryItem?.measurement?.weight;
  if (w && w.value > 0) {
    const label = w.unit === "KILOGRAMS" ? "kg" : w.unit === "POUNDS" ? "lb" : w.unit === "OUNCES" ? "oz" : "g";
    addSpec(d, "Weight", `${+w.value.toFixed(2)} ${label}`);
    if (!GRAMS[w.unit]) d.notes.push(`weight unit "${w.unit}" shown as grams`);
  }
  if (!n.title) d.notes.push("the product has no title");
  return d;
}

// --- WooCommerce ---------------------------------------------------------------------------------

interface WooProduct {
  id: number;
  name: string;
  slug?: string;
  sku?: string;
  type?: string;
  status?: string;
  date_modified_gmt?: string;
  description?: string;
  short_description?: string;
  images?: { src: string }[];
  attributes?: { name: string; options?: string[]; variation?: boolean }[];
  dimensions?: { length?: string; width?: string; height?: string };
  weight?: string;
  brands?: { name: string }[];
  /** Filled in here from /products/<id>/variations. */
  variationList?: { sku?: string; image?: { src: string } | null; attributes?: { name: string; option: string }[] }[];
}

function wooAuth(c: ShopConfig): string {
  const key = env(c.env?.key, "WOOCOMMERCE_CONSUMER_KEY");
  const secret = env(c.env?.secret, "WOOCOMMERCE_CONSUMER_SECRET");
  if (!key || !secret) throw new Error(`no WooCommerce credentials: set ${c.env?.key ?? "WOOCOMMERCE_CONSUMER_KEY"} and ${c.env?.secret ?? "WOOCOMMERCE_CONSUMER_SECRET"} (WooCommerce > Settings > Advanced > REST API, Read access)`);
  return "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
}

export async function fetchWoo(c: ShopConfig): Promise<{ products: WooProduct[]; units: { weight: string; dimension: string }; notes: string[] }> {
  const base = `${storeBase(c)}/wp-json/wc/v3`;
  const headers = { authorization: wooAuth(c), accept: "application/json" };
  const notes: string[] = [];
  const units = { weight: c.units?.weight ?? "kg", dimension: c.units?.dimension ?? "cm" };
  try {
    const res = await request(`${base}/settings/products`, { headers }, "WooCommerce settings");
    const s = (await res.json()) as { id: string; value: string }[];
    units.weight = s.find((x) => x.id === "woocommerce_weight_unit")?.value || units.weight;
    units.dimension = s.find((x) => x.id === "woocommerce_dimension_unit")?.value || units.dimension;
  } catch {
    notes.push(`store units not readable with these credentials; using ${units.weight} and ${units.dimension} ("units" in the shop config)`);
  }
  const products: WooProduct[] = [];
  const q = new URLSearchParams({ per_page: "100", status: c.status ?? "publish", orderby: "id", order: "asc" });
  if (c.category !== undefined) q.set("category", String(c.category));
  if (c.tag !== undefined) q.set("tag", String(c.tag));
  for (let page = 1; ; page++) {
    q.set("page", String(page));
    const res = await request(`${base}/products?${q}`, { headers }, "WooCommerce products");
    const list = (await res.json()) as WooProduct[];
    products.push(...list);
    const pages = Number(res.headers.get("x-wp-totalpages") ?? "1");
    if (c.limit && products.length >= c.limit) {
      products.length = c.limit;
      break;
    }
    if (page >= pages || list.length === 0) break;
  }
  for (const p of products) {
    if (p.type !== "variable") continue;
    const res = await request(`${base}/products/${p.id}/variations?per_page=100`, { headers }, `WooCommerce variations of ${p.id}`);
    p.variationList = (await res.json()) as WooProduct["variationList"];
  }
  return { products, units, notes };
}

export function draftFromWoo(p: WooProduct, units: { weight: string; dimension: string }): Draft {
  const d: Draft = { folder: slug(p.slug || p.sku || p.name), row: 0, name: "", features: [], specs: [], images: [], variants: [], notes: [] };
  texts(d, p.name, p.description ?? "", (p.short_description ?? "").replace(/<[^>]+>/g, " ").trim());
  if (p.sku) d.sku = shorten(p.sku, LIMITS.sku);
  if (p.brands?.[0]?.name) d.brand = shorten(p.brands[0].name, LIMITS.brandName);
  d.images = (p.images ?? []).map((i) => i.src).filter(Boolean);
  for (const a of p.attributes ?? []) if (!a.variation && a.options?.length) addSpec(d, a.name, a.options.join(" / "));
  const dim = (v?: string) => (v && v.trim() ? `${v.trim()} ${units.dimension}` : undefined);
  const dm = { width: dim(p.dimensions?.width), height: dim(p.dimensions?.height), depth: dim(p.dimensions?.length), weight: p.weight?.trim() ? `${p.weight.trim()} ${units.weight}` : undefined };
  if (dm.width || dm.height) d.dimensions = Object.fromEntries(Object.entries(dm).filter(([, v]) => v)) as Draft["dimensions"];
  else if (dm.weight) addSpec(d, "Weight", dm.weight);
  for (const v of p.variationList ?? []) {
    const img = v.image?.src;
    if (!img) continue;
    const label = (v.attributes ?? []).map((a) => a.option).filter(Boolean).join(" / ");
    if (label && d.variants.length < LIMITS.variants && !d.variants.some((x) => x.image === img || x.name === label)) d.variants.push({ image: img, name: shorten(label, LIMITS.variantName) ?? label });
  }
  // Variation attributes without photos are still worth a spec line.
  for (const a of p.attributes ?? []) if (a.variation && a.options?.length && d.variants.length < 2) addSpec(d, a.name, a.options.join(" / "));
  if (d.variants.length === 1) d.variants = [];
  return d;
}

// --- pull and sync -------------------------------------------------------------------------------

interface StateEntry {
  folder: string;
  /** The store's own product id. */
  id: string;
  updatedAt?: string;
  /** Hash of what the product was made from: the store's data, the brand kit path and the edits file. */
  source: string;
  /** Hash of product.json as last written, to notice hand edits. */
  written?: string;
  images?: Record<string, string>;
  removed?: boolean;
}

interface ShopState {
  platform: string;
  store: string;
  pulled?: string;
  products: Record<string, StateEntry>;
}

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex").slice(0, 20);

export interface PullResult {
  outDir: string;
  added: string[];
  updated: string[];
  unchanged: string[];
  /** In the last pull, gone from the store now (deleted, unpublished or filtered out). Folders are kept. */
  removed: string[];
  /** product.json was edited by hand: the store's version went to product.shop.json instead. */
  conflicts: string[];
  skipped: { folder: string; reason: string }[];
  notes: Record<string, string[]>;
  /** Store-wide notes (units, credentials). */
  general: string[];
}

export interface PullOptions {
  offline?: boolean;
  log?: (s: string) => void;
}

/** Fetch the store's products and bring the product folders up to date. */
export async function pullShop(configFile: string, o: PullOptions = {}): Promise<PullResult> {
  const log = o.log ?? (() => {});
  const { config: c, dir } = readShopConfig(configFile);
  const outDir = path.resolve(dir, c.out ?? "products");
  mkdirSync(outDir, { recursive: true });
  const stateFile = path.join(outDir, SHOP_STATE);
  let state: ShopState = { platform: c.platform, store: c.store, products: {} };
  if (existsSync(stateFile)) {
    try {
      const s = readJson(stateFile) as ShopState;
      if (s.platform === c.platform && s.store === c.store) state = s;
    } catch {
      // start over
    }
  }
  const general: string[] = [];
  let drafts: { id: string; updatedAt?: string; draft: Draft; raw: unknown }[];
  if (c.platform === "shopify") {
    const nodes = await fetchShopify(c);
    drafts = nodes.map((n) => ({ id: n.id, updatedAt: n.updatedAt, draft: draftFromShopify(n), raw: n }));
  } else {
    const r = await fetchWoo(c);
    general.push(...r.notes);
    drafts = r.products.map((p) => ({ id: String(p.id), updatedAt: p.date_modified_gmt, draft: draftFromWoo(p, r.units), raw: p }));
  }
  log(`${c.platform === "shopify" ? "Shopify" : "WooCommerce"}: ${drafts.length} product(s) from ${c.store}`);
  const res: PullResult = { outDir, added: [], updated: [], unchanged: [], removed: [], conflicts: [], skipped: [], notes: {}, general };
  const brandKit = c.brandKit ? path.resolve(dir, c.brandKit) : undefined;
  const taken = new Map<string, string>(Object.values(state.products).map((e) => [e.folder, e.id]));
  const seen = new Set<string>();
  for (const { id, updatedAt, draft } of drafts) {
    seen.add(id);
    const prev = state.products[id];
    // Keep a product's folder once given; a new product gets a free name.
    let folder = prev?.folder ?? draft.folder;
    if (!prev) for (let n = 2; taken.has(folder) && taken.get(folder) !== id; n++) folder = `${draft.folder}-${n}`;
    taken.set(folder, id);
    const pdir = path.join(outDir, folder);
    const file = path.join(pdir, "product.json");
    const editsFile = path.join(pdir, "product.edits.json");
    let edits: Record<string, unknown> | undefined;
    if (existsSync(editsFile)) {
      try {
        edits = readJson(editsFile) as Record<string, unknown>;
      } catch (e) {
        res.skipped.push({ folder, reason: `product.edits.json is not valid JSON: ${(e as Error).message}` });
        continue;
      }
    }
    const source = sha(JSON.stringify({ draft, brandKit: brandKit ?? null, edits: edits ?? null, offline: Boolean(o.offline) }));
    const exists = existsSync(file);
    const current = exists ? sha(readFileSync(file)) : undefined;
    if (prev && !prev.removed && prev.source === source && exists && current === prev.written) {
      res.unchanged.push(folder);
      continue;
    }
    const handEdited = exists && prev?.written !== undefined && current !== prev.written;
    const strangerFile = exists && !prev;
    const w = await writeDraft(draft, pdir, outDir, { brandKit, offline: o.offline, previousImages: prev?.images, edits, ...(handEdited || strangerFile ? { fileName: "product.shop.json" } : {}) });
    if ("skip" in w) {
      res.skipped.push({ folder, reason: w.skip });
      continue;
    }
    if (w.warnings.length) res.notes[folder] = w.warnings;
    if (handEdited || strangerFile) {
      res.conflicts.push(folder);
      state.products[id] = { ...(prev ?? { folder, id, source }), folder, id, updatedAt, source: prev?.source ?? "", images: w.images };
      continue;
    }
    (prev && !prev.removed ? res.updated : res.added).push(folder);
    state.products[id] = { folder, id, updatedAt, source, written: sha(readFileSync(w.file)), images: w.images };
  }
  for (const [id, e] of Object.entries(state.products)) {
    if (seen.has(id) || e.removed) continue;
    e.removed = true;
    res.removed.push(e.folder);
  }
  state.pulled = new Date().toISOString();
  writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n");
  return res;
}

/** "15m", "1h", "90s" or plain seconds, at least 60 s so a store's API is not hammered. */
export function parseEvery(v: string): number {
  const m = /^(\d+(?:\.\d+)?)\s*(s|m|h)?$/i.exec(v.trim());
  if (!m) throw new Error(`--every must look like 15m, 1h or 300 (seconds), got "${v}"`);
  const n = Number(m[1]) * ({ s: 1, m: 60, h: 3600 }[(m[2] ?? "s").toLowerCase() as "s" | "m" | "h"]);
  if (n < 60) throw new Error("--every must be at least 60 seconds");
  return n;
}
