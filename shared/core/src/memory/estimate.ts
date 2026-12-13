export type PastMatch = {
  id: string;
  title: string;
  similarity: number;
  hours: number | null;
};

export type Estimate =
  | {
      kind: "estimate";
      medianHours: number;
      minHours: number;
      maxHours: number;
      basis: PastMatch[];
    }
  | { kind: "none"; reason: string };

export const NO_ESTIMATE = "No estimate: fewer than 3 similar past projects";

/**
 * The only way an effort figure is made. It comes from the freelancer's own
 * past projects, never from a model. No scaling is applied.
 */
export function estimateEffort(
  matches: PastMatch[],
  options: { minProjects?: number; minSimilarity?: number; top?: number } = {},
): Estimate {
  const { minProjects = 3, minSimilarity = 0.5, top = 5 } = options;
  const basis = matches
    .filter((m) => m.hours !== null && m.similarity >= minSimilarity)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, top);
  if (basis.length < minProjects) return { kind: "none", reason: NO_ESTIMATE };
  const hours = basis.map((m) => m.hours as number).sort((a, b) => a - b);
  const mid = Math.floor(hours.length / 2);
  const median =
    hours.length % 2 ? hours[mid]! : (hours[mid - 1]! + hours[mid]!) / 2;
  return {
    kind: "estimate",
    medianHours: median,
    minHours: hours[0]!,
    maxHours: hours[hours.length - 1]!,
    basis,
  };
}
