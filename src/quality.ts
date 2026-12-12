// Checks on a rendered video file, after the render: black stretches, frozen picture, a flat first
// frame (a poor thumbnail), loudness and clipping, and the length and size limits of the platforms
// it is meant for. Uses FFmpeg's own filters; nothing is uploaded anywhere.
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";

export interface QcFinding {
  id: string;
  level: "error" | "warning" | "info";
  message: string;
}

export interface QcResult {
  file: string;
  ok: boolean;
  duration: number;
  width: number;
  height: number;
  fps: number;
  size: number;
  loudness?: { integrated: number; truePeak: number };
  findings: QcFinding[];
}

/**
 * Upload limits that matter for short product videos, from the platforms' published specs as
 * summarized by Sprout Social (updated December 3, 2026). Only limits a 8-120 s video can hit
 * are listed; check the platform before you post, they change.
 */
export const PLATFORM_LIMITS: Record<string, { label: string; maxSeconds?: number; maxBytes?: number; note?: string }> = {
  shorts: { label: "YouTube Shorts", maxSeconds: 180 },
  reels: { label: "Instagram Reels", maxSeconds: 180, note: "longer Reels are allowed but are not recommended for reaching new viewers" },
  instagram: { label: "Instagram", maxSeconds: 180, maxBytes: 4 * 1024 ** 3 },
  facebook: { label: "Facebook", maxSeconds: 90, maxBytes: 4 * 1024 ** 3, note: "Reels published through Meta's API must be 3-90 s" },
  tiktok: { label: "TikTok" },
};

function run(args: string[]): { stderr: string; stdout: string; status: number | null } {
  const r = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { stderr: r.stderr ?? "", stdout: r.stdout ?? "", status: r.status };
}

function probe(file: string) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate", "-of", "json", file], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffprobe could not read ${file}: ${(r.stderr || "").trim()}`);
  const j = JSON.parse(r.stdout);
  const v = (j.streams ?? []).find((s: { codec_type?: string }) => s.codec_type === "video");
  const [a, b] = String(v?.r_frame_rate ?? "30/1").split("/").map(Number);
  return {
    duration: Number(j.format?.duration ?? 0),
    width: Number(v?.width ?? 0),
    height: Number(v?.height ?? 0),
    fps: b ? a! / b : a!,
    audio: (j.streams ?? []).some((s: { codec_type?: string }) => s.codec_type === "audio"),
  };
}

/** Intervals [start, end] that a detect filter reported (blackdetect, freezedetect). */
function intervals(text: string, startKey: string, endKey: string): [number, number][] {
  const out: [number, number][] = [];
  let start: number | undefined;
  for (const line of text.split("\n")) {
    const s = new RegExp(`${startKey}[:=]\\s*([\\d.]+)`).exec(line);
    if (s) start = Number(s[1]);
    const e = new RegExp(`${endKey}[:=]\\s*([\\d.]+)`).exec(line);
    if (e && start !== undefined) {
      out.push([start, Number(e[1])]);
      start = undefined;
    }
  }
  if (start !== undefined) out.push([start, Infinity]);
  return out;
}

const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : "end");

/**
 * Check a rendered MP4. `platforms` are preset names (tiktok, reels, shorts, instagram,
 * facebook, ...); unknown names are ignored.
 */
export function qcVideo(file: string, platforms: string[] = []): QcResult {
  const info = probe(file);
  const size = statSync(file).size;
  const findings: QcFinding[] = [];
  const end = info.duration;

  // One pass over the picture: black stretches and frozen stretches.
  const pic = run(["-hide_banner", "-nostats", "-i", file, "-map", "0:v:0", "-vf", "blackdetect=d=0.4:pic_th=0.97:pix_th=0.08,freezedetect=n=0.0008:d=3.5", "-an", "-f", "null", "-"]);
  for (const [a, b] of intervals(pic.stderr, "black_start", "black_end")) {
    findings.push({ id: "black", level: "error", message: `black picture from ${fmt(a)} s to ${fmt(Math.min(b, end))} s` });
  }
  for (const [a, b] of intervals(pic.stderr, "lavfi.freezedetect.freeze_start", "lavfi.freezedetect.freeze_end")) {
    const to = Math.min(b, end);
    // A still last moment is normal for a closing card; only flag long holds elsewhere.
    if (to >= end - 0.05 && to - a < 4) continue;
    findings.push({ id: "frozen", level: "warning", message: `the picture does not move from ${fmt(a)} s to ${fmt(to)} s (${(to - a).toFixed(1)} s)` });
  }

  // First frame: a flat frame makes a poor thumbnail on platforms that use it.
  const first = run(["-hide_banner", "-nostats", "-i", file, "-frames:v", "1", "-vf", "signalstats,metadata=print", "-f", "null", "-"]);
  const ymin = Number(/YMIN=([\d.]+)/.exec(first.stderr)?.[1] ?? NaN);
  const ymax = Number(/YMAX=([\d.]+)/.exec(first.stderr)?.[1] ?? NaN);
  if (Number.isFinite(ymin) && Number.isFinite(ymax) && ymax - ymin < 12) {
    findings.push({ id: "first-frame", level: "warning", message: "the first frame is a flat color; platforms that show the first frame as the thumbnail will show nothing. Upload the cover PNG as the thumbnail" });
  }

  // Sound: EBU R128 loudness and true peak.
  let loudness: QcResult["loudness"];
  if (!info.audio) {
    findings.push({ id: "no-sound", level: "info", message: "no sound track" });
  } else {
    const a = run(["-hide_banner", "-nostats", "-i", file, "-map", "0:a:0", "-af", "ebur128=peak=true", "-f", "null", "-"]);
    const summary = a.stderr.slice(a.stderr.lastIndexOf("Summary:"));
    const integrated = Number(/I:\s*(-?[\d.]+) LUFS/.exec(summary)?.[1] ?? NaN);
    const truePeak = Number(/Peak:\s*(-?[\d.]+|-inf) dBFS/.exec(summary)?.[1] ?? NaN);
    if (Number.isFinite(integrated)) {
      loudness = { integrated, truePeak };
      if (integrated < -70 + 1) findings.push({ id: "silent", level: "warning", message: "the sound track is silent" });
      else if (integrated < -24) findings.push({ id: "quiet", level: "warning", message: `sound is quiet (${integrated.toFixed(1)} LUFS); social platforms play around -14 LUFS. Raise music.volume` });
      else if (integrated > -9) findings.push({ id: "loud", level: "warning", message: `sound is very loud (${integrated.toFixed(1)} LUFS); platforms turn it down and it may distort. Lower music.volume` });
      if (Number.isFinite(truePeak) && truePeak > -1) findings.push({ id: "clipping", level: "warning", message: `sound peaks at ${truePeak.toFixed(1)} dBTP, above -1 dBTP; it may distort after the platform re-encodes it. Lower music.volume` });
    }
  }

  for (const name of platforms) {
    const lim = PLATFORM_LIMITS[name];
    if (!lim) continue;
    if (lim.maxSeconds && end > lim.maxSeconds + 0.05) findings.push({ id: `limit-${name}`, level: "warning", message: `${lim.label}: ${end.toFixed(1)} s is over ${lim.maxSeconds} s${lim.note ? ` (${lim.note})` : ""}` });
    if (lim.maxBytes && size > lim.maxBytes) findings.push({ id: `size-${name}`, level: "error", message: `${lim.label}: ${(size / 1024 ** 3).toFixed(2)} GB is over the upload limit` });
  }
  return {
    file,
    ok: !findings.some((f) => f.level === "error"),
    duration: +end.toFixed(3),
    width: info.width,
    height: info.height,
    fps: +info.fps.toFixed(2),
    size,
    ...(loudness ? { loudness } : {}),
    findings,
  };
}

/** One line per finding, for the console. */
export function qcLines(r: QcResult): string[] {
  const head = `${r.ok ? "✓" : "✗"} quality ${r.findings.filter((f) => f.level !== "info").length ? `${r.findings.filter((f) => f.level !== "info").length} finding(s)` : "ok"}: ${r.width}x${r.height}, ${r.duration.toFixed(1)} s, ${r.fps} fps, ${(r.size / 1048576).toFixed(1)} MB${r.loudness ? `, ${r.loudness.integrated.toFixed(1)} LUFS` : ""}`;
  return [head, ...r.findings.map((f) => `    ${f.level === "error" ? "✗" : f.level === "warning" ? "!" : "·"} ${f.message}`)];
}
