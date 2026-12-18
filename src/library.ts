import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cacheDir } from "./addons.ts";
import { detectBeats } from "./beats.ts";
import { MOODS, type Mood } from "./soundtrack.ts";

/**
 * A music library: a folder of the user's own tracks (licensed for their videos). Each video takes
 * the track whose mood fits it best. The mood of a track comes from tracks.csv in the folder
 * (file, mood), else from words in its file name ("calm-piano.mp3"), else from its tempo.
 */

export const AUDIO = [".mp3", ".m4a", ".aac", ".wav", ".ogg"];

/** Words in file names (and tracks.csv) that name a mood. */
const WORDS: Record<Mood, RegExp> = {
  upbeat: /upbeat|happy|bright|fun|energetic|positive|pop|summer|欢快|轻快|活力|阳光/i,
  calm: /calm|chill|relax|ambient|soft|gentle|lofi|lo-fi|peaceful|quiet|舒缓|轻松|安静|放松/i,
  bold: /bold|epic|rock|power|powerful|drive|driving|sport|action|trailer|intense|激昂|动感|燃|震撼/i,
  elegant: /elegant|piano|luxury|classical|strings|cinematic|premium|jazz|优雅|高级|钢琴|大气/i,
};

export interface Track {
  file: string;
  mood?: Mood;
  /** Where the mood came from. */
  by: "list" | "name" | "tempo" | "none";
  bpm?: number;
  /** Seconds. */
  length: number;
}

function probeLength(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  const n = Number(String(r.stdout ?? "").trim());
  return Number.isFinite(n) ? n : 0;
}

/** Tempo of a track (cached by file size and time), from 60 s of it. */
function tempo(file: string): number | undefined {
  const st = statSync(file);
  const key = createHash("sha1").update(`${path.resolve(file)}|${st.size}|${st.mtimeMs}`).digest("hex").slice(0, 16);
  const dir = cacheDir("music");
  const f = path.join(dir, `${key}.json`);
  try {
    return (JSON.parse(readFileSync(f, "utf8")) as { bpm?: number }).bpm;
  } catch {
    /* not measured yet */
  }
  const g = detectBeats(file, 0, 60);
  const bpm = g && g.confidence >= 0.15 ? g.bpm : undefined;
  mkdirSync(dir, { recursive: true });
  writeFileSync(f, JSON.stringify({ bpm: bpm ?? null }));
  return bpm;
}

/** A mood from a tempo: fast is bold, lively is upbeat, moderate is elegant, slow is calm. */
export function moodOfTempo(bpm: number): Mood {
  return bpm >= 128 ? "bold" : bpm >= 105 ? "upbeat" : bpm >= 88 ? "elegant" : "calm";
}

export function moodOfName(name: string): Mood | undefined {
  const m = (MOODS as readonly Mood[]).filter((k) => WORDS[k].test(name));
  return m[0];
}

/** tracks.csv: file name, mood (a mood word in any of the forms above). */
function readList(dir: string): Map<string, Mood> {
  const out = new Map<string, Mood>();
  const f = ["tracks.csv", "tracks.tsv", "tracks.txt"].map((n) => path.join(dir, n)).find((x) => existsSync(x));
  if (!f) return out;
  for (const line of readFileSync(f, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const [file, mood] = line.split(/[,\t]/).map((x) => x.trim().replace(/^"|"$/g, ""));
    if (!file || !mood || file.startsWith("#")) continue;
    const m = (MOODS as readonly string[]).includes(mood.toLowerCase()) ? (mood.toLowerCase() as Mood) : moodOfName(mood);
    if (m) out.set(file, m);
  }
  return out;
}

export function listTracks(dir: string): Track[] {
  const list = readList(dir);
  return readdirSync(dir)
    .filter((n) => AUDIO.includes(path.extname(n).toLowerCase()) && !n.startsWith("."))
    .sort((a, b) => a.localeCompare(b))
    .map((n) => {
      const file = path.join(dir, n);
      const length = probeLength(file);
      const listed = list.get(n) ?? list.get(path.basename(n, path.extname(n)));
      if (listed) return { file, mood: listed, by: "list" as const, length };
      const named = moodOfName(path.basename(n, path.extname(n)));
      if (named) return { file, mood: named, by: "name" as const, length };
      const bpm = tempo(file);
      return bpm ? { file, mood: moodOfTempo(bpm), by: "tempo" as const, bpm, length } : { file, by: "none" as const, length };
    });
}

/** Moods next to each other: the second choice when no track has the mood asked for. */
const NEAR: Record<Mood, Mood[]> = { upbeat: ["bold", "elegant", "calm"], calm: ["elegant", "upbeat", "bold"], bold: ["upbeat", "elegant", "calm"], elegant: ["calm", "upbeat", "bold"] };

/**
 * The track for a video: the mood asked for (then the nearest mood), long enough for the video,
 * and among equals a different one per product (`seed`), so a batch does not all sound the same.
 */
export function pickTrack(tracks: Track[], mood: Mood, seed: number, seconds: number): { track: Track; why: string } | undefined {
  const usable = tracks.filter((t) => t.length >= 5);
  if (!usable.length) return undefined;
  const rank = (t: Track) => (t.mood === mood ? 0 : t.mood ? 1 + NEAR[mood].indexOf(t.mood) : 5);
  const best = Math.min(...usable.map(rank));
  let pool = usable.filter((t) => rank(t) === best);
  const long = pool.filter((t) => t.length >= seconds);
  if (long.length) pool = long;
  const track = pool[Math.abs(seed) % pool.length]!;
  const how = track.by === "list" ? "tracks.csv" : track.by === "name" ? "its name" : track.by === "tempo" ? `${track.bpm} BPM` : "no mood known";
  const why = track.mood === mood ? `${mood} (${how})` : track.mood ? `${track.mood}, nearest to ${mood} (${how})` : `no track has a mood (${how})`;
  return { track, why };
}
