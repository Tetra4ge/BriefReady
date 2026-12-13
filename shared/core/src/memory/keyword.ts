const STOP = new Set(
  "a an and are as at be by for from has have how i in is it of on or our so that the this to we will with you your do they when what".split(
    " ",
  ),
);
const stem = (w: string) =>
  w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w;
const words = (t: string) =>
  (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .map(stem)
    .filter((w) => w.length > 1 && !STOP.has(w));

/** Ids of the documents that share words with the query, best first. The simple keyword baseline. */
export function keywordRank(
  query: string,
  docs: { id: string; text: string }[],
): string[] {
  const wanted = new Set(words(query));
  return docs
    .map((d) => ({
      id: d.id,
      score: words(d.text).filter((w) => wanted.has(w)).length,
    }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((d) => d.id);
}
