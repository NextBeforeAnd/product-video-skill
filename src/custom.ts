// The user's own scenes: an HTML fragment (with an optional <style> and <script data-opm-motion>)
// that becomes one scene. Placeholders are filled with the product's text (escaped), relative
// file references are copied into the project, and data-enter attributes become entrance tweens.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { CustomScene, Product } from "./schema.ts";
import { esc } from "./template.ts";
import { OpmError } from "./project.ts";

const ENTER: Record<string, string> = {
  fade: "{opacity:0}",
  up: "{opacity:0,y:40}",
  down: "{opacity:0,y:-40}",
  left: "{opacity:0,x:60}",
  right: "{opacity:0,x:-60}",
  scale: "{opacity:0,scale:0.85}",
};
export const ENTER_KINDS = Object.keys(ENTER);

/** Values for {{...}} placeholders. Every value is escaped. */
function values(p: Product, c: CustomScene, assets: { hero: string; logo?: string }): Record<string, string> {
  const v: Record<string, string> = {
    name: p.name,
    tagline: p.tagline ?? "",
    sku: p.sku ?? "",
    "brand.name": p.brand.name ?? "",
    "cta.headline": p.cta?.headline ?? "",
    "cta.detail": p.cta?.detail ?? "",
    "promo.text": p.promo?.text ?? "",
    "promo.detail": p.promo?.detail ?? "",
    hero: assets.hero,
    logo: assets.logo ?? "",
  };
  for (const [k, t] of Object.entries(c.text)) v[`text.${k}`] = t;
  p.features.forEach((f, i) => (v[`features.${i + 1}`] = f));
  p.specs.forEach((s, i) => {
    v[`specs.${i + 1}.label`] = s.label;
    v[`specs.${i + 1}.value`] = s.value;
  });
  return v;
}

/**
 * Turn a custom scene file into scene HTML and motion lines. Files it refers to by a relative
 * path (src="...", url(...)) are copied to assets/custom-<id>/ and the references rewritten.
 */
export function prepareCustomScene(p: Product, c: CustomScene, projectDir: string, assets: { hero: string; logo?: string }): { html: string; motion: string[] } {
  let html = readFileSync(c.file.absPath, "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const where = `customScenes "${c.id}" (${c.file.input})`;
  const v = values(p, c, assets);
  html = html.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, key: string) => {
    if (!(key in v)) throw new OpmError(`${where}: unknown placeholder {{${key}}}. Known: ${Object.keys(v).join(", ")}`);
    return esc(v[key]!);
  });
  // User motion lines: <script data-opm-motion> ... </script>, taken out of the HTML.
  const motion: string[] = [];
  html = html.replace(/<script\b[^>]*\bdata-opm-motion\b[^>]*>([\s\S]*?)<\/script>/gi, (_, body: string) => {
    for (const line of body.split(/;\s*\n|\n/)) {
      const t = line.trim().replace(/;$/, "");
      if (t && !t.startsWith("//")) motion.push(t);
    }
    return "";
  });
  // Copy relative files next to the scene into the project.
  const srcDir = path.dirname(c.file.absPath);
  const dest = path.join(projectDir, "assets", `custom-${c.id}`);
  const copied = new Map<string, string>();
  const copy = (ref: string): string => {
    if (/^(?:[a-z]+:|\/\/|#|data:)/i.test(ref) || ref === "" || ref.startsWith("assets/") || ref.startsWith("fonts/")) return ref;
    const abs = path.resolve(srcDir, ref);
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new OpmError(`${where}: file not found: "${ref}" (looked for ${abs})`);
    let out = copied.get(abs);
    if (!out) {
      mkdirSync(dest, { recursive: true });
      const name = `${copied.size + 1}-${path.basename(abs).replace(/[^\w.-]+/g, "_")}`;
      copyFileSync(abs, path.join(dest, name));
      out = `assets/custom-${c.id}/${name}`;
      copied.set(abs, out);
    }
    return out;
  };
  html = html.replace(/\b(src|poster)\s*=\s*"([^"]*)"/gi, (_, attr: string, ref: string) => `${attr}="${copy(ref)}"`);
  html = html.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (_, q: string, ref: string) => `url(${q}${copy(ref.trim())}${q})`);
  // data-enter="up" data-delay="0.3" data-duration="0.6": entrance tweens, in order.
  let k = 0;
  const enters: string[] = [];
  html = html.replace(/<([a-z][\w-]*)([^>]*?)\sdata-enter\s*=\s*"([^"]*)"([^>]*)>/gi, (m, tag: string, before: string, kind: string, after: string) => {
    const from = ENTER[kind.trim()];
    if (!from) throw new OpmError(`${where}: data-enter="${kind}" is not one of ${ENTER_KINDS.join(", ")}`);
    const attrs = before + after;
    const num = (name: string, def: number) => {
      const r = new RegExp(`\\bdata-${name}\\s*=\\s*"([\\d.]+)"`).exec(attrs);
      return r ? Number(r[1]) : def;
    };
    const cls = `opm-enter-${++k}`;
    const delay = num("delay", 0.2 + (k - 1) * 0.15);
    const dur = num("duration", 0.6);
    const to = from.replace(/\bopacity:0/, "opacity:1").replace(/\by:-?\d+/, "y:0").replace(/\bx:-?\d+/, "x:0").replace(/\bscale:[\d.]+/, "scale:1");
    enters.push(`tl.fromTo(S+" .${cls}",${from},${to.slice(0, -1)},duration:${dur},ease:"power3.out"},T+${delay})`);
    // add the class to the element
    const withClass = /\sclass\s*=\s*"/i.test(attrs) ? `<${tag}${attrs.replace(/\sclass\s*=\s*"/i, ` class="${cls} `)}>` : `<${tag}${attrs} class="${cls}">`;
    return withClass;
  });
  return { html, motion: [...enters, ...motion] };
}
