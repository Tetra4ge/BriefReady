import type { ModelItem, ModelOutput } from "@briefready/contracts";
import { reviewRequest } from "@briefready/core/pipeline/review";

export const item = (
  slot: string,
  quote: string,
  extra: Partial<ModelItem> = {},
): ModelItem => ({
  slot,
  label: quote ? "confirmed" : "missing",
  quote,
  sentenceId: 1,
  summary: quote,
  reason: "stated",
  vagueTerms: [],
  ...extra,
});

export const output = (
  items: ModelItem[],
  extra: Partial<ModelOutput> = {},
): ModelOutput => ({
  projectTypes: [],
  items,
  dismissedHits: [],
  questions: [],
  ...extra,
});

export const review = (
  text: string,
  items: ModelItem[],
  extra: Partial<ModelOutput> = {},
) => reviewRequest(text, output(items, extra));
