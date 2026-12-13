/** Reciprocal rank fusion: ids that rank well in any list rise; each id appears once. */
export function fuseRanks(lists: string[][], limit: number, k = 60): string[] {
  const score = new Map<string, number>();
  for (const list of lists)
    list.forEach((id, rank) =>
      score.set(id, (score.get(id) ?? 0) + 1 / (k + rank + 1)),
    );
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}
