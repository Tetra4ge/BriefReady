const strip = (text: string) =>
  text.replace(/\bphase\s+\d+/gi, "").replace(/^\s*\d+[.)]\s/gm, "");

const figures = (text: string) =>
  new Set(
    (strip(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) =>
      n.replaceAll(",", ""),
    ),
  );

/** Numbers in the text that none of the inputs contain: prices, dates and counts the writer invented. */
export function checkNoNewFigures(text: string, inputs: string[]): string[] {
  const allowed = new Set(inputs.flatMap((i) => [...figures(i)]));
  return [...figures(text)].filter((n) => !allowed.has(n));
}
