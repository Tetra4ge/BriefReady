import { z } from "zod";
import {
  LexiconCategory,
  ProjectType,
  SlotId,
  GuardAction,
  GuardRule,
} from "./enums";
import { ModelOutput } from "./model-output";

// Strict objects, so a typo in a config file fails fast.
const words = z.array(z.string().min(1)).min(1);

export const Slot = z.strictObject({
  id: SlotId,
  name: z.string().min(1),
  description: z.string().min(1),
  weight: z.int().min(1).max(10),
  blocksQuote: z.boolean(),
  order: z.int().nonnegative(),
  briefSection: z.string(),
  checklistable: z.boolean(),
});
export const Checklist = z.strictObject({
  id: z.union([z.literal("universal"), ProjectType]),
  name: z.string(),
  slots: z.array(SlotId),
});
export const LexiconEntry = z.strictObject({
  term: z.string().min(1).lowercase(),
  category: LexiconCategory,
  slot: SlotId,
  severity: z.union([z.literal(1), z.literal(2)]),
});
export const QuestionTemplate = z.strictObject({
  slot: SlotId,
  missing: z.string(),
  unclear: z.string(),
  why: z.string(),
});
export const Example = z.strictObject({
  id: z.string(),
  label: z.string(),
  text: z.string(),
  recordedOutputId: z.string(),
});
export const TypeKeywords = z.strictObject({
  type: ProjectType,
  keywords: words,
});
export const DatePatterns = z.strictObject({
  months: words,
  weekdays: words,
  relativePhrases: words,
  partialQualifiers: words,
  festivals: words,
});
export const AmountPatterns = z.strictObject({
  currencies: z.record(z.string(), words),
  multipliers: z.record(z.string(), z.number().positive()),
  budgetWords: words,
  budgetWindow: z.int().positive(),
  approximators: words,
});
export const AppConfig = z.strictObject({
  input: z.strictObject({
    minLength: z.int(),
    maxLength: z.int(),
    maxStandardTerms: z.int(),
    maxStandardTermLength: z.int(),
  }),
  llm: z.strictObject({
    model: z.string(),
    thinkingLevel: z.enum(["MINIMAL", "LOW", "MEDIUM", "HIGH"]),
    timeoutMs: z.int(),
    maxOutputTokens: z.int(),
  }),
  rateLimit: z.strictObject({ perTenMinutes: z.int() }),
  questions: z.strictObject({
    askFirst: z.int(),
    next: z.int(),
    defaultVisible: z.int(),
  }),
  tensions: z.strictObject({
    simpleScopeCount: z.int(),
    largeScopeCount: z.int(),
  }),
  promptVersion: z.string(),
  features: z.strictObject(
    Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`S-0${n}`, z.boolean()]),
    ),
  ),
  briefSections: z.array(
    z.strictObject({
      id: z.string(),
      title: z.string(),
      slots: z.array(SlotId),
    }),
  ),
  technologies: words,
  claimStopWords: words,
  checklistPrefixes: z.partialRecord(SlotId, z.string()),
});

export const DemoFixture = z.strictObject({
  text: z.string(),
  source: z.enum(["hand_written", "recorded"]),
  output: ModelOutput,
  plants: z
    .array(
      z.strictObject({
        description: z.string(),
        rule: GuardRule,
        action: GuardAction,
        slot: SlotId,
      }),
    )
    .length(4),
});

export type DemoFixture = z.infer<typeof DemoFixture>;
export type Slot = z.infer<typeof Slot>;
export type Checklist = z.infer<typeof Checklist>;
export type LexiconEntry = z.infer<typeof LexiconEntry>;
export type QuestionTemplate = z.infer<typeof QuestionTemplate>;
export type Example = z.infer<typeof Example>;
export type TypeKeywords = z.infer<typeof TypeKeywords>;
export type DatePatterns = z.infer<typeof DatePatterns>;
export type AmountPatterns = z.infer<typeof AmountPatterns>;
export type AppConfig = z.infer<typeof AppConfig>;
