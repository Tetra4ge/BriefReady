import { z } from "zod";
import { ProjectType, SlotId } from "./enums";

const split = z.enum(["dev", "heldout"]);

export const ManifestEntry = z.object({
  id: z.string(),
  file: z.string(),
  split,
  source: z.enum(["collected", "written_hard_case"]),
  projectTypes: z.array(ProjectType),
});
export const GoldLabel = z.object({
  requestId: z.string(),
  slots: z.partialRecord(SlotId, z.enum(["confirmed", "unclear", "missing"])),
  vagueTerms: z.array(z.string()),
  labelledBy: z.array(z.string()),
  agreed: z.boolean(),
});
export const Metric = z.object({
  id: z.string(),
  name: z.string(),
  improvement: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  // absent when a metric has no baseline (fixed fixtures, completion, time)
  baselineMode: z.string().optional(),
  baselineValue: z.number().optional(),
  value: z.number(),
  target: z.number(),
  unit: z.enum(["percent", "seconds", "count"]),
});
export const EvaluationResult = z.object({
  runAt: z.iso.datetime({ offset: true }),
  appVersion: z.string(),
  promptVersion: z.string(),
  model: z.string(),
  split: z.enum(["dev", "heldout", "all"]),
  requestCount: z.int().nonnegative(),
  metrics: z.array(Metric),
  // slot labels of the two labellers before they were reconciled
  labelAgreement: z
    .object({ percent: z.number(), kappa: z.number() })
    .optional(),
  // Shape is fixed in Phase 7 with the runner; the spec leaves it open.
  perRequest: z.array(z.record(z.string(), z.unknown())),
});

export type ManifestEntry = z.infer<typeof ManifestEntry>;
export type GoldLabel = z.infer<typeof GoldLabel>;
export type Metric = z.infer<typeof Metric>;
export type EvaluationResult = z.infer<typeof EvaluationResult>;
