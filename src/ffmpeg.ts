// FFmpeg without a manual install: `opm setup ffmpeg` (and the first render, when FFmpeg is
// missing) downloads a static FFmpeg and FFprobe build for this computer into <OPM_HOME>/bin.
// That folder is added to the end of PATH when opm starts, so an FFmpeg you installed yourself
// always comes first, and every part of opm (and HyperFrames, which it runs) finds the same one.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { AddonError, download, opmHome } from "./addons.ts";

/**
 * Static builds published on GitHub by the ffmpeg-static project (FFmpeg 6.1 on Windows and
 * macOS, 7.0 on Linux; GPL, with libx264, libvpx and libopus). Pinned by release tag and SHA-256.
 */
export const FFMPEG_BUILD = {
  release: "b6.1.1",
  base: "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1",
  license: "GPL-3.0 (FFmpeg built with --enable-gpl --enable-version3)",
  sha256: {
    "ffmpeg-win32-x64": "8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77",
    "ffprobe-win32-x64": "f309e6223ad89d2fe54bccd420a7709b66fd27540674e92309578ed491a43c8d",
    "ffmpeg-darwin-x64": "929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106",
    "ffprobe-darwin-x64": "d4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186",
    "ffmpeg-darwin-arm64": "8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa",
    "ffprobe-darwin-arm64": "d986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be",
    "ffmpeg-linux-x64": "bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa",
    "ffprobe-linux-x64": "25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067",
    "ffmpeg-linux-arm64": "754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0",
    "ffprobe-linux-arm64": "2ab6aba60ee84412dff9188720703376cb4e7aaf7e0b5e43aa8249f2acae5bf8",
  } as Record<string, string>,
  size: "about 50 MB download, 150 MB installed",
};

export const TOOLS = ["ffmpeg", "ffprobe"] as const;
type Tool = (typeof TOOLS)[number];

export const binDir = () => path.join(opmHome(), "bin");
const exe = (tool: Tool, platform = process.platform) => (platform === "win32" ? `${tool}.exe` : tool);

/** `win32-x64` and so on, or undefined when there is no build for this computer. */
export function buildPlatform(platform = process.platform, arch = process.arch): string | undefined {
  const id = `${platform}-${arch}`;
  return FFMPEG_BUILD.sha256[`ffmpeg-${id}`] ? id : undefined;
}

/** Paths of the FFmpeg and FFprobe that `opm setup ffmpeg` installed, or undefined. */
export function installedFfmpeg(): { ffmpeg: string; ffprobe: string } | undefined {
  const dir = binDir();
  const ffmpeg = path.join(dir, exe("ffmpeg"));
  const ffprobe = path.join(dir, exe("ffprobe"));
  return existsSync(ffmpeg) && existsSync(ffprobe) ? { ffmpeg, ffprobe } : undefined;
}

/** Add <OPM_HOME>/bin to the end of PATH (once), so the FFmpeg installed by opm is found when no other is. */
export function useOpmBin(env: NodeJS.ProcessEnv = process.env): void {
  const dir = binDir();
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  const parts = (env[key] ?? "").split(path.delimiter).filter(Boolean);
  if (parts.some((p) => path.resolve(p) === dir)) return;
  env[key] = [...parts, dir].join(path.delimiter);
}

/** Tools that do not run: FFmpeg and FFprobe, or the programs named by HYPERFRAMES_FFMPEG_PATH / HYPERFRAMES_FFPROBE_PATH. */
export function missingTools(): Tool[] {
  return TOOLS.filter((tool) => {
    const custom = process.env[`HYPERFRAMES_${tool.toUpperCase()}_PATH`];
    return spawnSync(custom || tool, ["-version"], { stdio: "ignore" }).status !== 0;
  });
}

async function sha256(file: string): Promise<string> {
  const h = createHash("sha256");
  await pipeline(createReadStream(file), h);
  return h.digest("hex");
}

async function gunzipTo(src: string, dest: string): Promise<void> {
  const part = `${dest}.part`;
  await pipeline(createReadStream(src), createGunzip(), createWriteStream(part));
  renameSync(part, dest);
}

/**
 * Install FFmpeg and FFprobe into <OPM_HOME>/bin. `from` is a folder you prepared yourself (for a
 * computer without internet access) holding either the two programs or the two `.gz` files of
 * the ffmpeg-static release; otherwise the build for this computer is downloaded from GitHub and
 * checked against its SHA-256.
 */
export async function installFfmpeg(log: (s: string) => void, opts: { from?: string; force?: boolean } = {}): Promise<{ ffmpeg: string; ffprobe: string }> {
  const have = installedFfmpeg();
  if (have && !opts.force) {
    log(`✓ FFmpeg already installed (${binDir()})`);
    return have;
  }
  const plat = buildPlatform();
  const dir = binDir();
  mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.download-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    for (const tool of TOOLS) {
      const dest = path.join(dir, exe(tool));
      if (opts.from) {
        const from = path.resolve(opts.from);
        if (!existsSync(from) || !statSync(from).isDirectory()) throw new AddonError(`--from: ${from} is not a folder`);
        const names = readdirSync(from);
        const plain = names.find((n) => n === exe(tool));
        const gz = names.find((n) => n.startsWith(`${tool}-`) && n.endsWith(".gz")) ?? names.find((n) => n === `${tool}.gz`);
        if (plain) copyFileSync(path.join(from, plain), path.join(tmp, exe(tool)));
        else if (gz) await gunzipTo(path.join(from, gz), path.join(tmp, exe(tool)));
        else throw new AddonError(`--from: ${from} has neither ${exe(tool)} nor ${tool}-${plat ?? "<platform>"}.gz`);
      } else {
        if (!plat) {
          throw new AddonError(
            `there is no FFmpeg download for ${process.platform}-${process.arch}. Install FFmpeg with your package manager, or put ffmpeg and ffprobe in a folder and run: opm setup ffmpeg --from FOLDER`,
          );
        }
        const name = `${tool}-${plat}`;
        const url = `${FFMPEG_BUILD.base}/${name}.gz`;
        const gz = path.join(tmp, `${name}.gz`);
        log(`downloading ${tool} (${FFMPEG_BUILD.release}, ${plat}) from ${url}`);
        await download(url, gz, log);
        const got = await sha256(gz);
        if (got !== FFMPEG_BUILD.sha256[name]) throw new AddonError(`${name}.gz does not match its published checksum (got ${got}); nothing was installed. Try again, or use --from.`);
        await gunzipTo(gz, path.join(tmp, exe(tool)));
      }
      if (process.platform !== "win32") chmodSync(path.join(tmp, exe(tool)), 0o755);
      const r = spawnSync(path.join(tmp, exe(tool)), ["-version"], { encoding: "utf8" });
      if (r.status !== 0) throw new AddonError(`the downloaded ${tool} does not run on this computer: ${(r.stderr || r.error?.message || "").trim().slice(0, 300)}`);
      rmSync(dest, { force: true });
      renameSync(path.join(tmp, exe(tool)), dest);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  useOpmBin();
  const got = installedFfmpeg()!;
  const v = spawnSync(got.ffmpeg, ["-version"], { encoding: "utf8" }).stdout?.split("\n")[0] ?? "";
  log(`✓ FFmpeg installed in ${dir}${v ? ` (${v.trim()})` : ""}. License: ${FFMPEG_BUILD.license}.`);
  return got;
}

/** For `opm setup list` and `opm doctor`. */
export function ffmpegStatus(): string {
  const mine = installedFfmpeg();
  const missing = missingTools();
  if (!missing.length) {
    const which = spawnSync(process.platform === "win32" ? "where" : "which", ["ffmpeg"], { encoding: "utf8" }).stdout?.split(/\r?\n/)[0]?.trim();
    return `✓ ffmpeg ${which ? which : "found"}${mine && which && path.dirname(which) !== binDir() ? " (also installed by opm, not used)" : ""}`;
  }
  return `– ffmpeg not found (${missing.join(", ")} missing). Install with: opm setup ffmpeg`;
}

/** Whether a render may download FFmpeg by itself: yes, unless OPM_AUTO_INSTALL=0 or the user named their own FFmpeg. */
export function autoInstallAllowed(): boolean {
  if (process.env.OPM_AUTO_INSTALL === "0" || process.env.OPM_AUTO_INSTALL === "false") return false;
  if (process.env.HYPERFRAMES_FFMPEG_PATH || process.env.HYPERFRAMES_FFPROBE_PATH) return false;
  return Boolean(buildPlatform());
}
