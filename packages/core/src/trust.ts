import type { EvaluationResult, Metric } from "@briefready/contracts";

/** Every metric the page promises, whether or not it has been measured. */
const CARDS: {
  id: string;
  name: string;
  improvement: 1 | 2 | 3;
  target: string;
  method: string;
  lowerIsBetter?: boolean;
}[] = [
  {
    id: "unsupported_claims",
    name: "Unsupported claims in confirmed fields",
    improvement: 1,
    target: "5% or less",
    method:
      "Two reviewers, not told which system wrote a field, check it against the request.",
    lowerIsBetter: true,
  },
  {
    id: "planted_caught",
    name: "Planted fakes caught",
    improvement: 1,
    target: "100%",
    method:
      "20 hand-made AI replies with a known fabrication each, written by the same people who built the guard.",
  },
  {
    id: "quote_repair",
    name: "Genuine quotes kept after formatting changes",
    improvement: 1,
    target: "80% or more",
    method:
      "Quotes from the evaluation requests are altered in spacing, case and punctuation, then located again.",
  },
  {
    id: "missing_recall",
    name: "Missing decisions found",
    improvement: 2,
    target: "85% or more",
    method: "Compared with labels two people made independently.",
  },
  {
    id: "vague_recall",
    name: "Vague wording found",
    improvement: 2,
    target: "85% or more",
    method: "Share of the labellers' vague terms that the system flagged.",
  },
  {
    id: "vague_precision",
    name: "Vague flags that are right",
    improvement: 2,
    target: "70% or more",
    method: "Share of the system's vague flags that the labellers also marked.",
  },
  {
    id: "questions_linked",
    name: "Questions linked to a gap",
    improvement: 3,
    target: "100%",
    method: "Each question must settle an Unclear or Missing point.",
  },
  {
    id: "critical_gaps",
    name: "Blocking gaps covered by the first seven questions",
    improvement: 3,
    target: "100%",
    method: "Gaps that block a quote, according to the labellers.",
  },
  {
    id: "completion",
    name: "Requests completed without error",
    improvement: 1,
    target: "100%",
    method: "Every evaluation request must return a result.",
  },
  {
    id: "analysis_time",
    name: "Median analysis time",
    improvement: 1,
    target: "under 10 s",
    method: "Model call plus our processing, on the server.",
    lowerIsBetter: true,
  },
];

const UNITS: Record<Metric["unit"], string> = {
  percent: "%",
  seconds: " s",
  count: "",
};
const BASELINES: Record<string, string> = {
  llm_only: "AI alone",
  rules_only: "wording rules alone",
  exact_only: "exact matching only",
};

export function trustCards(result: EvaluationResult | null) {
  return CARDS.map(({ lowerIsBetter, ...card }) => {
    const metric = result?.metrics.find((m) => m.id === card.id);
    if (!metric) return { ...card, value: "Not measured yet" };
    const show = (n: number) => `${n}${UNITS[metric.unit]}`;
    return {
      ...card,
      value: show(metric.value),
      ...(metric.baselineValue !== undefined && {
        baseline: `${show(metric.baselineValue)} (${BASELINES[metric.baselineMode ?? ""] ?? metric.baselineMode})`,
      }),
      met: lowerIsBetter
        ? metric.value <= metric.target
        : metric.value >= metric.target,
    };
  }) as {
    id: string;
    name: string;
    improvement: 1 | 2 | 3;
    target: string;
    method: string;
    value: string;
    baseline?: string;
    met?: boolean;
  }[];
}

export function sourceSummary(entries: { source: string }[]) {
  if (!entries.length) return "No evaluation requests yet.";
  const collected = entries.filter((e) => e.source === "collected").length;
  return `${entries.length} requests: ${collected} collected with permission, ${entries.length - collected} written by the team.`;
}
