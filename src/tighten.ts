/** Cutting the pauses out of a clip of someone speaking, from its transcript. */

/** Ranges of the source file that keep what is said and leave out longer pauses. */
export interface Span {
  start: number;
  end: number;
}

/**
 * Tighten a clip of someone speaking: the parts with speech, from the transcript, with pauses
 * longer than `gap` seconds cut down to a short breath. Lines are seconds in the file; only the part
 * from `start` for `length` seconds is used. Undefined when nothing would be cut.
 */
export function tightSpans(lines: { start: number; end: number }[], start: number, length: number, gap = 0.6): Span[] | undefined {
  const LEAD = 0.15;
  const TAIL = 0.25;
  const end0 = start + length;
  const inside = lines.filter((l) => l.end > start && l.start < end0).sort((a, b) => a.start - b.start);
  if (!inside.length) return undefined;
  const out: Span[] = [];
  for (const l of inside) {
    const a = Math.max(start, l.start - LEAD);
    const b = Math.min(end0, l.end + TAIL);
    const last = out[out.length - 1];
    if (last && a - last.end <= gap) last.end = Math.max(last.end, b);
    else out.push({ start: a, end: b });
  }
  const r = (x: number) => Math.round(x * 100) / 100;
  const spans = out.map((x) => ({ start: r(x.start), end: r(x.end) })).filter((x) => x.end - x.start >= 0.3);
  const kept = spans.reduce((t, x) => t + x.end - x.start, 0);
  if (!spans.length || length - kept < 0.4 || kept < 1.5) return undefined;
  return spans;
}

/** Where a moment of the source file lands in a clip made of `spans` (or cut at `start`); undefined when it was cut out. */
export function spanTime(t: number, start: number, spans?: Span[]): number | undefined {
  if (!spans) return t - start;
  let acc = 0;
  for (const x of spans) {
    if (t < x.start) return acc;
    if (t <= x.end) return acc + (t - x.start);
    acc += x.end - x.start;
  }
  return acc;
}
