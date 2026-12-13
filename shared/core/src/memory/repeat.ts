import { cosine } from "./embedder";

/**
 * The id of an existing source that most of the new source repeats, or null.
 * Only a flag for the person to look at: sources are never merged.
 */
export function repeatOf(
  incoming: number[][],
  existing: { sourceId: string; vectors: number[][] }[],
  options: { similarity?: number; share?: number } = {},
): string | null {
  const { similarity = 0.95, share = 0.9 } = options;
  if (!incoming.length) return null;
  for (const source of existing) {
    const matched = incoming.filter((v) =>
      source.vectors.some((e) => cosine(v, e) >= similarity),
    ).length;
    if (matched / incoming.length >= share) return source.sourceId;
  }
  return null;
}
