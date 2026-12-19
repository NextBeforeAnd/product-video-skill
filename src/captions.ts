// Big word-by-word captions for a voiceover, burned into the picture (the look of TikTok and
// Reels captions): a few words at a time, the word being spoken lit up in the accent color.
// Word times come from the voice itself: each sentence is a separate clip, so its start and end are
// known; inside it the spoken part is found from the loudness of the clip, and the words are spread
// over it by their length, with a little extra after commas.
import { contrast } from "./color.ts";
import { esc, FORMATS, type Format } from "./template.ts";
import { textWidth, type Language } from "./schema.ts";
import { readWav, type Placed } from "./voice.ts";

export interface CaptionOptions {
  position: "bottom" | "middle";
  /** Font size relative to the default (1). */
  size: number;
}

export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface Chunk {
  words: Word[];
  start: number;
  end: number;
}

/** Words of a sentence with the spaces and punctuation that follow them kept on the word. */
export function splitWords(text: string, lang: Language): string[] {
  const seg = new Intl.Segmenter(lang, { granularity: "word" });
  const out: string[] = [];
  for (const s of seg.segment(text)) {
    if (s.isWordLike || out.length === 0) out.push(s.segment);
    else out[out.length - 1] += s.segment;
  }
  // Leading punctuation (an opening quote) joins the first word.
  if (out.length > 1 && !/[\p{L}\p{N}]/u.test(out[0]!)) out.splice(0, 2, out[0]! + out[1]!);
  return out.map((w) => w.replace(/\s+$/u, (sp) => (sp ? " " : ""))).filter((w) => w.trim());
}

/** Start and end (seconds into the clip) of the part where the voice is heard. */
export function voicedRange(samples: Int16Array, rate: number): [number, number] | undefined {
  const frame = Math.max(1, Math.round(rate * 0.01));
  const levels: number[] = [];
  for (let i = 0; i + frame <= samples.length; i += frame) {
    let s = 0;
    for (let k = i; k < i + frame; k++) s += samples[k]! * samples[k]!;
    levels.push(Math.sqrt(s / frame));
  }
  const top = Math.max(0, ...levels);
  if (top < 50) return undefined;
  const on = (x: number) => x > top * 0.08;
  const a = levels.findIndex(on);
  let b = levels.length - 1;
  while (b > a && !on(levels[b]!)) b--;
  return [(a * frame) / rate, ((b + 1) * frame) / rate];
}

/** Time each word of each spoken sentence. */
export function wordTimes(placed: Placed[], lang: Language): Word[] {
  const words: Word[] = [];
  for (const p of placed) {
    let a = p.start;
    let b = p.end;
    try {
      const w = readWav(p.file);
      const r = voicedRange(w.samples, w.rate * w.channels);
      if (r) {
        a = Math.min(p.end, p.start + r[0]);
        b = Math.max(a + 0.1, Math.min(p.end, p.start + r[1]));
      }
    } catch {
      // not a WAV we can read: spread the words over the whole clip
    }
    words.push(...spreadWords(p.text, a, b, lang));
  }
  return words;
}

/** The words of a line spread over [a, b] by their length, with a little extra after commas. */
export function spreadWords(text: string, a: number, b: number, lang: Language): Word[] {
  const words: Word[] = [];
  const parts = splitWords(text, lang);
  const weight = (w: string) => textWidth(w.trim()) + 2 + (/[,，、;；:：،.。!！?？]\s*$/u.test(w) ? 4 : 0);
  const sum = parts.reduce((s, w) => s + weight(w), 0) || 1;
  let t = a;
  for (const w of parts) {
    const d = ((b - a) * weight(w)) / sum;
    words.push({ text: w, start: +t.toFixed(3), end: +(t + d).toFixed(3) });
    t += d;
  }
  return words;
}

/**
 * The words of a line at the times the recognizer heard them (`at`: when each word starts), each
 * lit until the next one starts. Spread by length instead when the times do not fit the words.
 */
export function timedWords(text: string, at: (number | undefined)[] | undefined, a: number, b: number, lang: Language): Word[] {
  const parts = splitWords(text, lang);
  if (!at || at.length !== parts.length || at.some((x, i) => x === undefined || x < a - 0.05 || x > b || (i > 0 && x < at[i - 1]!))) return spreadWords(text, a, b, lang);
  return parts.map((w, i) => {
    const s = Math.max(a, at[i]!);
    const e = i + 1 < parts.length ? Math.max(s + 0.05, at[i + 1]!) : Math.max(s + 0.05, b);
    return { text: w, start: +s.toFixed(3), end: +Math.min(b, e).toFixed(3) };
  });
}

/** Lines of a few words: a new line when the next word would not fit, and at each new sentence. */
export function chunkWords(words: Word[], maxWidth: number): Chunk[] {
  const chunks: Chunk[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) chunks.push({ words: cur, start: cur[0]!.start, end: cur[cur.length - 1]!.end });
    cur = [];
  };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    const gap = prev ? w.start - prev.end : 0;
    const width = textWidth(cur.map((x) => x.text).join("") + w.text.trim());
    if (cur.length && (width > maxWidth || gap > 0.25 || /[.。!！?？]\s*$/u.test(prev!.text))) flush();
    cur.push(w);
  });
  flush();
  // Keep a line up until the next one when the pause is short, so the captions do not flicker.
  for (let i = 0; i < chunks.length; i++) {
    const next = chunks[i + 1];
    chunks[i]!.end = +(next && next.start - chunks[i]!.end < 0.4 ? next.start : chunks[i]!.end + 0.25).toFixed(3);
  }
  return chunks;
}

const MAX_WIDTH: Record<Format, number> = { landscape: 34, portrait: 17, square: 22, feed: 22 };
/** How wide a caption line may be (in Latin character units) at this size. */
export const captionWidth = (format: Format, size = 1) => Math.max(8, Math.round(MAX_WIDTH[format] / size));
const FONT: Record<Format, number> = { landscape: 58, portrait: 60, square: 58, feed: 58 };

/** Light the spoken word in the accent color when it reads well on the dark caption box, else in yellow. */
export function highlightColor(accent: string): string {
  try {
    // against the box as it looks over a white scene
    return contrast(accent, "#2E2E2E") >= 3.5 ? accent : "#FFD84D";
  } catch {
    return "#FFD84D";
  }
}

/**
 * The captions as their own composition on top of the scenes, and the CSS for it.
 */
export function captionComposition(chunks: Chunk[], o: CaptionOptions, format: Format, duration: number, accent: string, rtl: boolean): { html: string; css: string } {
  const { width, height } = FORMATS[format];
  const size = Math.round(FONT[format] * o.size);
  // 9:16 keeps clear of what TikTok, Reels and Shorts draw over the video: below 65% of the
  // height (their caption and buttons) and, in the lower half, the right-hand column of buttons.
  // So the captions sit just above 65%, centered between 11% and 72% of the width.
  const portrait = format === "portrait";
  const bottom = o.position === "middle" ? Math.round(height / 2 - size) : portrait ? Math.round(height * 0.355) : Math.round(height * 0.07);
  const center = portrait ? 41.5 : 50;
  const maxW = Math.round(width * (portrait ? 0.6 : 0.86));
  const hl = highlightColor(accent);
  const css = `
      .captions-mount { z-index: 50; pointer-events: none; }
      .opm-captions { position: absolute; inset: 0; }
      .opm-captions .cap { position: absolute; left: ${center}%; bottom: ${bottom}px; transform: translateX(-50%); max-width: ${maxW}px; width: max-content; visibility: hidden;
        padding: ${Math.round(size * 0.18)}px ${Math.round(size * 0.36)}px; border-radius: ${Math.round(size * 0.3)}px; background: rgba(16, 16, 16, 0.88);
        color: #ffffff; font-family: var(--font-stack, sans-serif); font-weight: 800; font-size: ${size}px; line-height: 1.15; text-align: center; letter-spacing: 0; }
      .opm-captions .w { display: inline-block; white-space: pre; }
      .opm-captions .w.on { color: ${hl}; }
`;
  const body = chunks
    .map((c, i) => `      <div class="cap" id="cap-${i}"${rtl ? ' dir="rtl"' : ""}>${c.words.map((w, k) => `<span class="w" id="cap-${i}-${k}">${esc(w.text)}</span>`).join("")}</div>`)
    .join("\n");
  const steps: string[] = [];
  chunks.forEach((c, i) => {
    // Shown and hidden at once (no fade), so the text is never seen half transparent.
    steps.push(`tl.set("#cap-${i}",{visibility:"visible"},${c.start});`);
    steps.push(`tl.fromTo("#cap-${i}",{scale:0.94},{scale:1,duration:0.12,ease:"back.out(2)"},${c.start});`);
    c.words.forEach((w, k) => {
      steps.push(`tl.set("#cap-${i}-${k}",{className:"w on"},${w.start});`);
      steps.push(`tl.set("#cap-${i}-${k}",{className:"w"},${Math.min(w.end, c.end)});`);
    });
    steps.push(`tl.set("#cap-${i}",{visibility:"hidden"},${c.end});`);
  });
  const html = `<!-- Captions of the voiceover and of speech in the clips, word by word. Times are seconds from the start of the video. -->
<template id="captions-template">
  <div data-composition-id="captions" data-width="${width}" data-height="${height}" data-duration="${duration}">
    <div class="opm-captions">
${body}
    </div>
    <script>
      (function () {
        var tl = gsap.timeline({ paused: true });
        ${steps.join("\n        ")}
        window.__timelines = window.__timelines || {};
        window.__timelines["captions"] = tl;
      })();
    </script>
  </div>
</template>
`;
  return { html, css };
}
