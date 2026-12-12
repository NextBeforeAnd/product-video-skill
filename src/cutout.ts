// Local AI background removal for product photos (optional add-on, `opm setup cutout`): a photo
// taken on a table, a shelf or a busy background becomes a transparent PNG of the product alone, which
// the layouts then place like a studio cut-out. Results are cached by the photo's bytes and the model.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cacheDir, CUTOUT_MODELS, cutoutModelFile, DEFAULT_CUTOUT_MODEL, runtimePath } from "./addons.ts";
import { analyzePhoto } from "./photos.ts";
import type { Cutout } from "./schema.ts";

export class CutoutError extends Error {}

const ORDER = [DEFAULT_CUTOUT_MODEL, ...Object.keys(CUTOUT_MODELS).filter((k) => k !== DEFAULT_CUTOUT_MODEL)];

/** The model to use: OPM_CUTOUT_MODEL, else the first installed (isnet, birefnet, u2netp). */
export function cutoutModel(want = process.env.OPM_CUTOUT_MODEL): string | undefined {
  if (want) return cutoutModelFile(want) ? want : undefined;
  return ORDER.find((id) => cutoutModelFile(id));
}

/** Why cut-outs cannot run here, or undefined when they can. */
export function cutoutMissing(model?: string): string | undefined {
  if (!runtimePath("cutout")) return 'the background removal add-on is not installed (run "opm setup cutout")';
  if (!cutoutModel(model)) return model ? `cut-out model "${model}" is not installed (run "opm setup cutout --model ${model}")` : 'no background removal model is installed (run "opm setup cutout")';
  return undefined;
}

/** Should this photo be cut out? "cluttered": opaque without a plain background; "all": any opaque photo. */
export function wantsCutout(abs: string, mode: Cutout): boolean {
  if (/\.svg$/i.test(abs)) return false;
  const info = analyzePhoto(abs);
  if (!info || info.transparent) return false;
  return mode === "all" || !info.background;
}

function workerPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const js = path.join(here, "cutout-worker.js");
  return existsSync(js) ? js : path.join(here, "cutout-worker.ts");
}

export interface CutoutResult {
  file: string;
  /** Transparent PNG, or undefined when the model found no product (the photo is used as it is). */
  out?: string;
  error?: string;
  cached: boolean;
}

/** Cut out several photos with one model load. */
export function cutoutPhotos(files: string[], model = cutoutModel()): CutoutResult[] {
  const missing = cutoutMissing(model);
  if (missing || !model) throw new CutoutError(`cutout: ${missing}`);
  const m = CUTOUT_MODELS[model]!;
  const dir = cacheDir("cutout");
  mkdirSync(dir, { recursive: true });
  const target = (f: string) => path.join(dir, `${createHash("sha1").update(readFileSync(f)).update(`\u0000${model}\u0000v1`).digest("hex").slice(0, 20)}.png`);
  const plan = files.map((f) => ({ file: path.resolve(f), out: target(f) }));
  const todo = plan.filter((p) => !existsSync(p.out));
  const errors = new Map<string, string>();
  if (todo.length) {
    const S = m.size;
    const tmp = mkdtempSync(path.join(os.tmpdir(), "opm-cutout-"));
    try {
      const items: { p: (typeof plan)[number]; w: number; h: number; rgb: string; mask: string }[] = [];
      todo.forEach((p, i) => {
        const probe = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", p.file], { encoding: "utf8" });
        const [w, h] = (probe.stdout ?? "").trim().split(",").map(Number);
        const rgb = path.join(tmp, `${i}.rgb`);
        const dec = w && h ? spawnSync("ffmpeg", ["-v", "error", "-y", "-i", p.file, "-frames:v", "1", "-vf", `scale=${S}:${S}:flags=lanczos`, "-f", "rawvideo", "-pix_fmt", "rgb24", rgb]) : undefined;
        if (!w || !h || dec?.status !== 0) errors.set(p.file, "FFmpeg cannot read this image");
        else items.push({ p, w, h, rgb, mask: path.join(tmp, `${i}.mask`) });
      });
      if (items.length) {
        const job = {
          runtime: runtimePath("cutout")!,
          model: { file: cutoutModelFile(model)!, size: S, mean: m.mean, std: m.std, output: m.output },
          threads: Math.max(1, Math.min(4, os.availableParallelism())),
          items: items.map((x) => ({ rgb: x.rgb, mask: x.mask })),
        };
        const r = spawnSync(process.execPath, [workerPath()], { input: JSON.stringify(job), encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 60 * 60 * 1000 });
        const last = (r.stdout ?? "").trim().split("\n").pop() ?? "";
        let res: { ok?: boolean; results?: { coverage: number; box?: [number, number, number, number] }[] } = {};
        try {
          res = JSON.parse(last);
        } catch {
          // reported below
        }
        if (r.status !== 0 || !res.ok || res.results?.length !== items.length) throw new CutoutError(`cutout: the ${model} model failed: ${(r.stderr || r.error?.message || "").trim().slice(-600)}`);
        items.forEach((x, i) => {
          const { coverage, box } = res.results![i]!;
          if (!box || coverage < 0.005) return errors.set(x.p.file, "no product found in the photo");
          // Crop around the product with a small margin, in the photo's own pixels.
          const pad = 0.04 * Math.max(box[2] - box[0], box[3] - box[1]);
          const cx = Math.max(0, Math.floor((box[0] - pad) * x.w));
          const cy = Math.max(0, Math.floor((box[1] - pad) * x.h));
          const cw = Math.min(x.w - cx, Math.ceil((box[2] - box[0] + 2 * pad) * x.w));
          const ch = Math.min(x.h - cy, Math.ceil((box[3] - box[1] + 2 * pad) * x.h));
          const tmpOut = `${x.p.out}.tmp.png`;
          const c = spawnSync(
            "ffmpeg",
            ["-v", "error", "-y", "-i", x.p.file, "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${S}x${S}`, "-i", x.mask, "-filter_complex", `[1:v]scale=${x.w}:${x.h}:flags=bicubic[m];[0:v]format=rgba[c];[c][m]alphamerge,crop=${cw}:${ch}:${cx}:${cy}`, "-frames:v", "1", "-pix_fmt", "rgba", tmpOut],
            { encoding: "utf8" },
          );
          if (c.status !== 0) errors.set(x.p.file, `FFmpeg could not write the cut-out: ${(c.stderr || c.error?.message || "").trim().slice(-300)}`);
          else renameSync(tmpOut, x.p.out);
        });
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  return plan.map((p) => ({ file: p.file, ...(existsSync(p.out) ? { out: p.out } : { error: errors.get(p.file) ?? "failed" }), cached: !todo.includes(p) }));
}
