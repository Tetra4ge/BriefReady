import { z } from "zod";
import {
  EvidenceSource,
  GuardAction,
  GuardRule,
  Label,
  Origin,
  ProjectType,
  SlotId,
} from "./enums";
import { Span } from "./text";

export const Evidence = z.object({
  source: EvidenceSource,
  quote: z.string(),
  span: Span,
  sentenceId: z.int().positive(),
  repaired: z.boolean(),
  proposedQuote: z.string().optional(),
});
export const VagueTermRef = z.object({
  term: z.string(),
  span: Span,
  ruleHitId: z.string().optional(),
});
export const ItemGuardInfo = z.object({
  action: GuardAction,
  rules: z.array(GuardRule),
  note: z.string(),
});
export const Item = z.object({
  id: z.string(),
  slot: SlotId,
  slotName: z.string(),
  label: Label,
  originalLabel: Label,
  summary: z.string(),
  reason: z.string(),
  evidence: z.array(Evidence),
  vagueTerms: z.array(VagueTermRef),
  origin: Origin,
  guard: ItemGuardInfo,
  overridden: z.boolean(),
});
export const Tension = z.object({
  id: z.string(),
  ruleId: z.string(),
  title: z.string(),
  explanation: z.string(),
  evidence: z.array(Evidence).length(2),
  slots: z.array(SlotId),
});
export const DetectedType = z.object({
  type: ProjectType,
  evidence: z.array(Evidence),
  source: z.enum(["model", "rule"]),
});

export type Evidence = z.infer<typeof Evidence>;
export type VagueTermRef = z.infer<typeof VagueTermRef>;
export type ItemGuardInfo = z.infer<typeof ItemGuardInfo>;
export type Item = z.infer<typeof Item>;
export type Tension = z.infer<typeof Tension>;
export type DetectedType = z.infer<typeof DetectedType>;
