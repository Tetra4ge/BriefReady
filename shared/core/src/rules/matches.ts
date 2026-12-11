/** A match inside the normalised text. */
export type Match = { start: number; end: number };

export const escapeRegex = (s: string) =>
  s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Alternation of phrases, longest first so the longest one wins. */
export const anyOf = (phrases: string[]) =>
  [...phrases]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex)
    .join("|");

/** Wraps a pattern so it only matches whole words. */
export const wholeWord = (pattern: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "gu");

/** Keeps the longest of any overlapping matches (the earlier one on a tie), sorted by position. */
export function withoutOverlaps<T extends Match>(matches: T[]): T[] {
  const kept: T[] = [];
  const byLength = [...matches].sort(
    (a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start,
  );
  for (const match of byLength) {
    if (kept.every((k) => match.end <= k.start || match.start >= k.end))
      kept.push(match);
  }
  return kept.sort((a, b) => a.start - b.start);
}
