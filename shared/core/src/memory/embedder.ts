/** The model name stored beside every vector made here. */
export const LOCAL_EMBEDDING_MODEL = "local-hash-1024-v1";
export const EMBEDDING_DIMENSIONS = 1024;

const STOP = new Set(
  "a an and are as at be by for from has have i in is it of on or our so that the this to we will with you your".split(
    " ",
  ),
);

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Light stemming so "payments" and "payment" share a feature. */
const stem = (word: string) =>
  word.length > 4 ? word.replace(/(ing|ed|es|s)$/, "") : word;

function add(vector: number[], feature: string, weight: number) {
  const h = hash(feature);
  const sign = hash(`s:${feature}`) % 2 === 0 ? 1 : -1;
  vector[h % EMBEDDING_DIMENSIONS]! += sign * weight;
}

/**
 * A deterministic text embedding made by hashing words and character
 * triples: no network and no model download. It captures shared wording, not
 * deep meaning, which is why search also uses keywords (docs/02-technical/decisions-v2.md).
 */
export function localEmbed(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .map(stem)
    .filter((w) => w.length > 1 && !STOP.has(w));
  for (const word of words) {
    add(vector, `w:${word}`, 1);
    const padded = `^${word}$`;
    for (let i = 0; i + 3 <= padded.length; i++)
      add(vector, `t:${padded.slice(i, i + 3)}`, 0.35);
  }
  for (let i = 0; i + 1 < words.length; i++)
    add(vector, `b:${words[i]} ${words[i + 1]}`, 0.5);
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map((x) => x / norm);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}
