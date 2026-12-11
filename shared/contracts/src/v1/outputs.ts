import { z } from "zod";
import { DegradedReason, GuardAction, GuardRule, Mode, SlotId } from "./enums";

const count = z.int().nonnegative();

export const BriefField = z.object({
  id: z.string(),
  label: z.string(),
  value: z.string(),
  status: z.enum(["confirmed", "to_be_confirmed"]),
  clientWording: z.string().optional(),
  sourceItemIds: z.array(z.string()),
});
export const BriefSection = z.object({
  id: z.string(),
  title: z.string(),
  fields: z.array(BriefField),
});
export const Brief = z.object({
  title: z.string(),
  sections: z.array(BriefSection),
  notCovered: z.array(SlotId),
  standardTerms: z.array(z.string()),
  assumptions: z.array(z.string()),
});
export const ChecklistEntry = z.object({
  id: z.string(),
  text: z.string(),
  sourceItemId: z.string(),
});
export const Readiness = z.object({
  confirmed: count,
  unclear: count,
  missing: count,
  total: count,
  percent: z.int().min(0).max(100),
});
export const GuardEntry = z.object({
  rule: GuardRule,
  action: GuardAction,
  slot: z.union([SlotId, z.literal("")]),
  proposed: z.string(),
  note: z.string(),
});
export const GuardReport = z.object({
  quotesChecked: count,
  exact: count,
  repaired: count,
  downgraded: count,
  removed: count,
  addedMissing: count,
  addedFromRules: count,
  dismissedHits: count,
  entries: z.array(GuardEntry),
});
export const Timings = z.object({
  rules: z.number(),
  llm: z.number(),
  parse: z.number(),
  guard: z.number(),
  gaps: z.number(),
  questions: z.number(),
  compose: z.number(),
  total: z.number(),
});
export const Meta = z.object({
  mode: Mode,
  degradedReason: DegradedReason.optional(),
  model: z.string(),
  promptVersion: z.string(),
  appVersion: z.string(),
  timings: Timings,
  retried: z.boolean(),
});

export type BriefField = z.infer<typeof BriefField>;
export type BriefSection = z.infer<typeof BriefSection>;
export type Brief = z.infer<typeof Brief>;
export type ChecklistEntry = z.infer<typeof ChecklistEntry>;
export type Readiness = z.infer<typeof Readiness>;
export type GuardEntry = z.infer<typeof GuardEntry>;
export type GuardReport = z.infer<typeof GuardReport>;
export type Timings = z.infer<typeof Timings>;
export type Meta = z.infer<typeof Meta>;
