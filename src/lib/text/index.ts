import type { NormalisedText, Sentence, Span } from "@/lib/contracts";
import { normalise } from "./normalise";
import { indexSentences } from "./sentences";

export * from "./normalise";
export * from "./sentences";

export type PreparedText = NormalisedText & { sentences: Sentence[] };

export function prepareText(input: string): PreparedText {
  const text = normalise(input);
  return { ...text, sentences: indexSentences(text.original) };
}

export const overlaps = (a: Span, b: Span) =>
  a.start < b.end && b.start < a.end;

/** The sentence containing a position, or the nearest one before it. */
export function sentenceAt(sentences: Sentence[], position: number): Sentence {
  let found = sentences[0]!;
  for (const sentence of sentences) {
    if (sentence.start <= position) found = sentence;
  }
  return found;
}
