import { z } from "zod";

// Lengths, slot ids and project types are deliberately not enforced here:
// the parser and the guard handle them (llm-prompt-spec section 4).
export const ModelType = z.object({
  type: z.string(),
  quote: z.string(),
  sentenceId: z.int(),
});
export const ModelItem = z.object({
  slot: z.string(),
  label: z.enum(["confirmed", "unclear", "missing"]),
  quote: z.string(),
  sentenceId: z.int(),
  summary: z.string(),
  reason: z.string(),
  vagueTerms: z.array(z.string()),
});
export const ModelDismissal = z.object({
  ruleHitId: z.string(),
  reason: z.string(),
});
export const ModelQuestion = z.object({ slot: z.string(), text: z.string() });
export const ModelOutput = z.object({
  projectTypes: z.array(ModelType),
  items: z.array(ModelItem),
  dismissedHits: z.array(ModelDismissal),
  questions: z.array(ModelQuestion),
});

export type ModelType = z.infer<typeof ModelType>;
export type ModelItem = z.infer<typeof ModelItem>;
export type ModelDismissal = z.infer<typeof ModelDismissal>;
export type ModelQuestion = z.infer<typeof ModelQuestion>;
export type ModelOutput = z.infer<typeof ModelOutput>;
