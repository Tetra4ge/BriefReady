import type { Evidence } from "@briefready/contracts";
import {
  normalise,
  sentenceAt,
  toOriginalSpan,
  type PreparedText,
} from "@briefready/core/text";

export type Located =
  { found: true; evidence: Evidence } | { found: false; note: string };

type Hit = { start: number; end: number };

function occurrences(haystack: string, needle: string): number[] {
  const found: number[] = [];
  for (
    let i = haystack.indexOf(needle);
    i >= 0;
    i = haystack.indexOf(needle, i + 1)
  )
    found.push(i);
  return found;
}

/** The occurrence closest to the cited sentence; the first one on a tie. */
function nearest(
  text: PreparedText,
  hits: Hit[],
  cited: number,
): Hit | undefined {
  const distance = (h: Hit) =>
    Math.abs(sentenceAt(text.sentences, h.start).id - cited);
  return [...hits].sort(
    (a, b) => distance(a) - distance(b) || a.start - b.start,
  )[0];
}

function searchNormalised(
  text: PreparedText,
  quote: string,
  cited: number,
): Hit | undefined {
  if (!quote) return undefined;
  const hits = occurrences(text.normalised, quote).map((at) =>
    toOriginalSpan(text, at, at + quote.length),
  );
  return nearest(text, hits, cited);
}

const trimQuote = (quote: string) =>
  quote
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "")
    .replace(/^(?:(?:the|a|an|and) )+/, "");

/** A quote may cross two adjacent sentences at most. */
function checkSpan(
  text: PreparedText,
  hit: Hit,
  cited: number,
): Hit | undefined {
  const first = sentenceAt(text.sentences, hit.start);
  const last = sentenceAt(text.sentences, hit.end - 1);
  if (last.id - first.id <= 1) return hit;
  const sentence = text.sentences.find((s) => s.id === cited);
  if (!sentence) return undefined;
  const start = Math.max(hit.start, sentence.start);
  const end = Math.min(hit.end, sentence.end);
  return end - start >= 0.7 * (hit.end - hit.start)
    ? { start, end }
    : undefined;
}

/** Rule G1: finds the client's exact words, or says why not. No fuzzy matching. */
export function locateQuote(
  text: PreparedText,
  quote: string,
  cited: number,
): Located {
  if (quote.trim().length < 2) return { found: false, note: "Quote too short" };
  if (quote.length > 200) return { found: false, note: "Quote too long" };

  const exact = nearest(
    text,
    occurrences(text.original, quote).map((start) => ({
      start,
      end: start + quote.length,
    })),
    cited,
  );
  const normalised = normalise(quote).normalised;
  const hit =
    exact ??
    searchNormalised(text, normalised, cited) ??
    searchNormalised(text, trimQuote(normalised), cited);
  if (!hit) return { found: false, note: "Quote not found in the request" };

  const span = checkSpan(text, hit, cited);
  if (!span) return { found: false, note: "Quote spans unrelated text" };
  const original = text.original.slice(span.start, span.end);
  const repaired = original !== quote;
  return {
    found: true,
    evidence: {
      source: "request",
      quote: original,
      span: { start: span.start, end: span.end },
      sentenceId: sentenceAt(text.sentences, span.start).id,
      repaired,
      ...(repaired && { proposedQuote: quote }),
    },
  };
}
