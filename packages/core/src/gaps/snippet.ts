import type { Evidence, RuleHit } from "@briefready/contracts";
import type { PreparedText } from "@briefready/core/text";

const LIMIT = 120;

/** The hit's sentence, trimmed to at most 120 characters around the hit, at an exact position. */
export function snippet(text: PreparedText, hit: RuleHit): Evidence {
  const sentence = text.sentences.find((s) => s.id === hit.sentenceId)!;
  let { start, end } = sentence;
  if (end - start > LIMIT) {
    const room = Math.max(0, LIMIT - (hit.span.end - hit.span.start));
    start = Math.max(sentence.start, hit.span.start - Math.floor(room / 2));
    end = Math.min(sentence.end, start + Math.max(LIMIT, hit.span.end - start));
    // do not cut words in half
    while (
      start < hit.span.start &&
      start > sentence.start &&
      !/\s/.test(text.original[start - 1]!)
    )
      start++;
    while (
      end > hit.span.end &&
      end < sentence.end &&
      !/\s/.test(text.original[end]!)
    )
      end--;
    while (/\s/.test(text.original[start]!)) start++;
    while (/\s/.test(text.original[end - 1]!)) end--;
  }
  return {
    source: "request",
    quote: text.original.slice(start, end),
    span: { start, end },
    sentenceId: sentence.id,
    repaired: false,
  };
}
