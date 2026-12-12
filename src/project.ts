import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Product } from "./schema.ts";
import { selectShots, type ShotId } from "./shots.ts";
import { buildComposition, FORMATS, type AssetMap, type Format } from "./template.ts";
import { prepareFonts, screenText } from "./fonts.ts";
import { planScenes } from "./plan.ts";
import { MusicError, prepareMusic } from "./music.ts";
import { preparePhoto } from "./photos.ts";

const require = createRequire(import.meta.url);

/** HyperFrames version this release was tested with. Generated projects pin it. */
export const HYPERFRAMES_VERSION = "0.10.33";

export interface GenerateOptions {
  outDir: string;
  format: Format;
  shots?: ShotId[];
  /** Target length in seconds (overrides product.duration). */
  duration?: number;
  fps?: number;
  /** Overwrite an existing project folder. */
  force?: boolean;
}

export interface GeneratedProject {
  dir: string;
  format: Format;
  shots: ShotId[];
  /** Scene ids in order, including per-feature spotlight scenes. */
  scenes: string[];
  duration: number;
  /** What the planner changed to reach the target length, and music notes. */
  notes: string[];
  width: number;
  height: number;
}

export class OpmError extends Error {}

function pkgFile(pkg: string, rel: string): string {
  const root = path.dirname(require.resolve(`${pkg}/package.json`));
  return path.join(root, rel);
}

function copyAsset(abs: string, destDir: string, base: string): string {
  const name = base + path.extname(abs).toLowerCase();
  copyFileSync(abs, path.join(destDir, name));
  return `assets/${name}`;
}

export function generateProject(product: Product, opts: GenerateOptions): GeneratedProject {
  const requested = opts.shots ?? product.shots;
  const { shots: wanted, errors } = selectShots(product, requested);
  if (errors.length) throw new OpmError(errors.join("\n"));
  if (wanted.length === 0) throw new OpmError("no shots selected");
  const plan = planScenes({
    shots: wanted,
    featureCount: product.features.length,
    target: opts.duration ?? product.duration,
    fixed: Boolean(requested && requested.length),
  });
  const shots = wanted.filter((id) => plan.scenes.some((s) => s.shot === id));

  const dir = path.resolve(opts.outDir);
  if (existsSync(dir) && readdirSync(dir).length > 0 && !opts.force) {
    throw new OpmError(`${dir} already exists and is not empty. Pass --force to overwrite it (your edits there will be lost).`);
  }
  for (const sub of ["assets", "fonts", "vendor"]) mkdirSync(path.join(dir, sub), { recursive: true });

  const notes = [...plan.notes];
  const photoBg: Record<string, string> = {};
  const photo = (abs: string, base: string, label: string) => {
    const r = preparePhoto(abs, path.join(dir, "assets"), base);
    if (r.background) photoBg[r.src] = r.background;
    if (r.trimmed) notes.push(`${label}: cropped the plain ${r.background} background around the product`);
    return r.src;
  };
  const assets: AssetMap = {
    hero: photo(product.hero.absPath, "hero", "images.hero"),
    details: product.details.map((d, i) => photo(d.absPath, `detail-${i + 1}`, `images.details[${i}]`)),
    gallery: product.gallery.map((g, i) => photo(g.absPath, `gallery-${i + 1}`, `images.gallery[${i}]`)),
    photoBg,
  };
  if (product.brand.logo) assets.logo = copyAsset(product.brand.logo.absPath, path.join(dir, "assets"), "logo");

  copyFileSync(pkgFile("gsap", "dist/gsap.min.js"), path.join(dir, "vendor", "gsap.min.js"));

  const fps = opts.fps ?? 30;
  const fonts = prepareFonts(screenText(product), dir, product.language);
  let music;
  if (product.music) {
    try {
      music = prepareMusic(product.music, plan.duration, dir);
    } catch (e) {
      if (e instanceof MusicError) throw new OpmError(e.message);
      throw e;
    }
    notes.push(...music.notes);
  }
  const { files, duration } = buildComposition({ product, scenes: plan.scenes, format: opts.format, assets, fps, fonts, music });
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), content);
  }

  const slug = path.basename(dir);
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify(
      {
        name: slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
        private: true,
        type: "module",
        scripts: {
          dev: `npx --yes hyperframes@${HYPERFRAMES_VERSION} preview`,
          check: `npx --yes hyperframes@${HYPERFRAMES_VERSION} check`,
          render: `npx --yes hyperframes@${HYPERFRAMES_VERSION} render`,
        },
      },
      null,
      2,
    ) + "\n",
  );
  let start = 0;
  const timeline = plan.scenes.map((sc) => {
    const row = { id: sc.id, shot: sc.shot, start: +start.toFixed(3), duration: sc.duration };
    start += sc.duration;
    return row;
  });
  const first = plan.scenes[0]!;
  // Cover frame: late in the opener, when the name and photo are in and before it fades out.
  const coverAt = +Math.max(0.5, first.duration - 0.6).toFixed(2);
  writeFileSync(
    path.join(dir, "meta.json"),
    JSON.stringify(
      { id: slug, name: product.name, format: opts.format, style: product.style, language: product.language, duration, coverAt, scenes: timeline },
      null,
      2,
    ) + "\n",
  );
  writeFileSync(
    path.join(dir, "hyperframes.json"),
    JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" } }, null, 2) + "\n",
  );
  writeFileSync(
    path.join(dir, "README.md"),
    `# ${product.name} (${FORMATS[opts.format].label})

Generated by Open Product Motion. This folder is a HyperFrames ${HYPERFRAMES_VERSION} project.

- \`index.html\` holds the brand colors (\`:root\` variables), the layout CSS and the order and timing of the scenes.
- \`compositions/\` holds one file per scene: its text and its GSAP animation.
- \`assets/\` holds copies of your input images${product.music ? " and music" : ""}. \`fonts/\` holds the font subsets the text needs (SIL Open Font License; license files are next to them). \`vendor/gsap.min.js\` is GSAP (its own license, https://gsap.com/standard-license).

Preview: \`npx hyperframes@${HYPERFRAMES_VERSION} preview\`
Render:  \`npx hyperframes@${HYPERFRAMES_VERSION} render -o video.mp4\`
`,
  );

  const { width, height } = FORMATS[opts.format];
  return { dir, format: opts.format, shots, scenes: plan.scenes.map((s) => s.id), duration, notes, width, height };
}
