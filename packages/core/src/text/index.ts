import type { NormalisedText, Sentence, Span } from "@briefready/contracts";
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

/** The parts of a list written in prose or bullets, in the client's own words. */
export const splitList = (quote: string) =>
  quote
    .split(/,|\band\b|&|\/|\n|•/i)
    .map((part) => part.trim().replace(/[.!?]+$/, ""))
    .filter((part) => part.length > 1);
