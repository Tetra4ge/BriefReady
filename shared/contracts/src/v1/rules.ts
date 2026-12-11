import { z } from "zod";
import {
  AmountKind,
  DateKind,
  ProjectType,
  RuleHitKind,
  SlotId,
} from "./enums";
import { Span } from "./text";

export const RuleHit = z.object({
  id: z.string(),
  kind: RuleHitKind,
  text: z.string(),
  span: Span,
  sentenceId: z.int().positive(),
  slot: SlotId,
  category: z.string(),
  severity: z.union([z.literal(1), z.literal(2)]),
  dateKind: DateKind.optional(),
  amountKind: AmountKind.optional(),
  isVague: z.boolean(),
});
export const TypeHint = z.object({
  type: ProjectType,
  score: z.int(),
  matchedKeywords: z.array(z.string()),
});

export type RuleHit = z.infer<typeof RuleHit>;
export type TypeHint = z.infer<typeof TypeHint>;
