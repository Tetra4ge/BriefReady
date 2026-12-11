import { z } from "zod";
import { ApiErrorCode, SlotId } from "./enums";
import { DetectedType, Item, Tension } from "./items";
import { Brief, ChecklistEntry, GuardReport, Meta, Readiness } from "./outputs";
import { Question } from "./questions";
import { RuleHit } from "./rules";
import { Sentence } from "./text";

// No transform: positions refer to the text exactly as received.
export const AnalyzeRequest = z.object({
  text: z
    .string()
    .refine(
      (t) => t.trim().length >= 10 && t.trim().length <= 6000,
      "Text must be 10 to 6,000 characters",
    ),
  standardTerms: z.array(z.string().min(1).max(120)).max(10).optional(),
  exampleId: z.string().optional(),
  demo: z.literal("guard").optional(),
});
export const AnalysisResult = z.object({
  requestId: z.string(),
  originalText: z.string(),
  sentences: z.array(Sentence),
  projectTypes: z.array(DetectedType),
  activeSlots: z.array(SlotId),
  items: z.array(Item),
  ruleHits: z.array(RuleHit),
  tensions: z.array(Tension),
  questions: z.array(Question),
  brief: Brief,
  checklist: z.array(ChecklistEntry),
  readiness: Readiness,
  guardReport: GuardReport,
  standardTerms: z.array(z.string()),
  warnings: z.array(z.string()),
  meta: Meta,
});
export const ApiError = z.object({
  code: ApiErrorCode,
  message: z.string(),
  retryAfterSeconds: z.number().optional(),
  errorId: z.string().optional(),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;
export type AnalysisResult = z.infer<typeof AnalysisResult>;
export type ApiError = z.infer<typeof ApiError>;
