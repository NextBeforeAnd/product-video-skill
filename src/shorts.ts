// One long video, several short ones: each quote or crowd reaction taken from long footage becomes a
// version of its own (opener, the clip at its own length, closer), next to the full video.

/** Versions named short-1, short-2...: one per clip number. Replaces earlier short-N versions, keeps the rest. */
export function addShortVersions(raw: Record<string, unknown>, clipNumbers: number[]): string[] {
  const kept = (Array.isArray(raw.versions) ? raw.versions : []).filter((v) => !(v && typeof v === "object" && /^short-\d+$/.test(String((v as { name?: unknown }).name))));
  const names = clipNumbers.map((_, i) => `short-${i + 1}`);
  raw.versions = [...kept, ...clipNumbers.map((n, i) => ({ name: names[i], layout: "footage", shots: ["intro", "clips", "outro"], keepClips: [n] }))];
  return names;
}

export const SHORTS_NOTE = (names: string[]) =>
  `shorts: ${names.join(", ")}, one video per clip (opener, the clip, closer). "opm make product.json --format 9:16" builds them next to the full video; "--versions ${names[0]}" builds one`;
