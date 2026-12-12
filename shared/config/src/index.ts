import { z } from "zod";
import {
  AmountPatterns,
  AppConfig,
  Checklist,
  DatePatterns,
  DemoFixture,
  Example,
  LexiconEntry,
  QuestionTemplate,
  Slot,
  TypeKeywords,
} from "@briefready/contracts";
import amountPatterns from "./amount-patterns.json";
import app from "./app.json";
import checklists from "./checklists.json";
import datePatterns from "./date-patterns.json";
import demo from "./demo.json";
import examples from "./examples.json";
import lexicon from "./lexicon.json";
import multisourceGuard from "./multisource-guard.json";
import questionTemplates from "./question-templates.json";
import slots from "./slots.json";
import typeKeywords from "./type-keywords.json";

export function parseConfig<T>(
  file: string,
  schema: z.ZodType<T>,
  data: unknown,
): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const problems = result.error.issues.map(
    (i) => `${i.path.join(".")}: ${i.message}`,
  );
  throw new Error(`Invalid config ${file}\n${problems.join("\n")}`);
}

const MultisourceGuard = z.object({
  assentWindowMs: z.number().positive(),
  assentLexicon: z.array(z.string().min(1)),
  hedgeWords: z.array(z.string().min(1)),
  confidence: z.object({ high: z.number(), low: z.number() }),
  changeWording: z.array(z.string().min(1)),
});

/** Validated once, when first imported. */
export const config = {
  multisourceGuard: parseConfig(
    "multisource-guard.json",
    MultisourceGuard,
    multisourceGuard,
  ),
  slots: parseConfig("slots.json", z.array(Slot), slots),
  checklists: parseConfig("checklists.json", z.array(Checklist), checklists),
  typeKeywords: parseConfig(
    "type-keywords.json",
    z.array(TypeKeywords),
    typeKeywords,
  ),
  lexicon: parseConfig("lexicon.json", z.array(LexiconEntry), lexicon),
  datePatterns: parseConfig("date-patterns.json", DatePatterns, datePatterns),
  amountPatterns: parseConfig(
    "amount-patterns.json",
    AmountPatterns,
    amountPatterns,
  ),
  questionTemplates: parseConfig(
    "question-templates.json",
    z.array(QuestionTemplate),
    questionTemplates,
  ),
  examples: parseConfig("examples.json", z.array(Example), examples),
  app: parseConfig("app.json", AppConfig, app),
  demo: parseConfig("demo.json", DemoFixture, demo),
};
