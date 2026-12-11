import type { Span } from "@briefready/contracts";

export type Segment<T> = {
  start: number;
  end: number;
  text: string;
  spans: T[];
};

/** Cuts the text at every span boundary, so each piece knows which spans cover it. */
export function buildSegments<T extends Span>(
  text: string,
  spans: T[],
  breaks: number[] = [],
): Segment<T>[] {
  const cuts = [
    ...new Set([
      0,
      text.length,
      ...breaks,
      ...spans.flatMap((s) => [s.start, s.end]),
    ]),
  ]
    .filter((c) => c >= 0 && c <= text.length)
    .sort((a, b) => a - b);
  return cuts.slice(1).map((end, i) => {
    const start = cuts[i]!;
    return {
      start,
      end,
      text: text.slice(start, end),
      spans: spans.filter((s) => s.start < end && s.end > start),
    };
  });
}
