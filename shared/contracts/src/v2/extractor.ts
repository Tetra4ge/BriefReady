import { z } from "zod";
import { Speaker } from "./enums";

export const StructureHintKind = z.enum([
  "page",
  "paragraph",
  "message",
  "utterance",
  "line",
]);

export const StructureHint = z.strictObject({
  kind: StructureHintKind,
  start: z.int().nonnegative(),
  end: z.int().nonnegative(),
  speaker: Speaker.optional(),
  startedMs: z.int().nonnegative().nullable().optional(),
  endedMs: z.int().nonnegative().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
});

export const ExtractionReasonCode = z.enum([
  "UNSUPPORTED_FILE",
  "EMPTY_TEXT",
  "TOO_LONG",
  "OCR_FAILED",
  "TRANSCRIPTION_FAILED",
  "PROVIDER_UNAVAILABLE",
  "DUPLICATE_OF",
]);

export const ExtractionComplete = z.strictObject({
  plainText: z.string().min(1).max(200_000),
  hints: z.array(StructureHint).default([]),
  pageCount: z.int().nonnegative().default(0),
  language: z.string().max(16).default("en"),
  confidence: z.number().min(0).max(1).nullable().default(null),
  meta: z.record(z.string(), z.unknown()).default({}),
});

export const ExtractionFail = z.strictObject({
  reasonCode: ExtractionReasonCode,
  message: z.string().max(500).optional(),
});

export type StructureHintKind = z.infer<typeof StructureHintKind>;
export type StructureHint = z.infer<typeof StructureHint>;
export type ExtractionReasonCode = z.infer<typeof ExtractionReasonCode>;
export type ExtractionComplete = z.infer<typeof ExtractionComplete>;
export type ExtractionFail = z.infer<typeof ExtractionFail>;
