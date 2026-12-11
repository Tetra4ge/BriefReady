import { z } from "zod";
import { QuestionTier, SlotId } from "./enums";

export const Question = z.object({
  id: z.string(),
  text: z.string(),
  slot: SlotId.optional(),
  itemIds: z.array(z.string()),
  tensionId: z.string().optional(),
  score: z.number(),
  tier: QuestionTier,
  why: z.string(),
  textSource: z.enum(["model", "template"]),
});

export type Question = z.infer<typeof Question>;
