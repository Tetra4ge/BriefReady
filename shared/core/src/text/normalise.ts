import type { NormalisedText, Span } from "@briefready/contracts";

const REPLACEMENTS: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "‚": "'",
  "′": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "–": "-",
  "—": "-",
};

/** Positions everywhere are UTF-16 offsets into the text returned by this function. */
export const unifyLineEndings = (text: string) => text.replace(/\r\n?/g, "\n");

export function normalise(input: string): NormalisedText {
  const original = unifyLineEndings(input);
  let normalised = "";
  const indexMap: number[] = [];
  let position = 0;
  for (const char of original) {
    const mapped = REPLACEMENTS[char] ?? char.normalize("NFKC").toLowerCase();
    if (/^\s+$/.test(mapped)) {
      if (!normalised.endsWith(" ")) {
        normalised += " ";
        indexMap.push(position);
      }
    } else {
      for (let i = 0; i < mapped.length; i++) {
        indexMap.push(position + Math.min(i, char.length - 1));
      }
      normalised += mapped;
    }
    position += char.length;
  }
  return { original, normalised, indexMap };
}

/** Maps a span of the normalised copy back to the original text. */
export function toOriginalSpan(
  text: NormalisedText,
  start: number,
  end: number,
): Span {
  const from = text.indexMap[start] ?? text.original.length;
  // A collapsed space stands for a whole run: end where the next character begins.
  if (text.normalised[end - 1] === " ") {
    return { start: from, end: text.indexMap[end] ?? text.original.length };
  }
  const last = text.indexMap[end - 1] ?? text.original.length - 1;
  const splitsPair = /[\uD800-\uDBFF]/.test(text.original[last] ?? "");
  return { start: from, end: last + (splitsPair ? 2 : 1) };
}
