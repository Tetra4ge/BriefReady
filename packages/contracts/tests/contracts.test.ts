import { describe, expect, it } from "vitest";
import * as c from "@briefready/contracts";

const span = { start: 0, end: 6 };
const evidence = {
  source: "request",
  quote: "modern",
  span,
  sentenceId: 1,
  repaired: false,
};
const item = {
  id: "style-0",
  slot: "style",
  slotName: "Look and feel",
  label: "unclear",
  originalLabel: "unclear",
  summary: "Wants a modern look",
  reason: "'modern' is open to interpretation",
  evidence: [evidence],
  vagueTerms: [{ term: "modern", span }],
  origin: "model",
  guard: { action: "passed", rules: [], note: "" },
  overridden: false,
};

// one correct sample and one bad sample per contract group
describe.each([
  ["enums", c.Label, "confirmed", "maybe"],
  [
    "api: request",
    c.AnalyzeRequest,
    { text: "Need a website" },
    { text: "  short   " },
  ],
  [
    "api: error",
    c.ApiError,
    { code: "TOO_LONG", message: "Too long." },
    { code: "TOO_LONG" },
  ],
  [
    "text",
    c.Sentence,
    { id: 1, start: 0, end: 3, text: "Hi." },
    { id: 0, start: 0, end: 3, text: "Hi." },
  ],
  [
    "rules",
    c.RuleHit,
    {
      id: "rh-0",
      kind: "vague_term",
      text: "modern",
      span,
      sentenceId: 1,
      slot: "style",
      category: "style",
      severity: 1,
      isVague: true,
    },
    {
      id: "rh-0",
      kind: "vague_term",
      text: "modern",
      span,
      sentenceId: 1,
      slot: "style",
      category: "style",
      severity: 3,
      isVague: true,
    },
  ],
  [
    "model output",
    c.ModelOutput,
    { projectTypes: [], items: [], dismissedHits: [], questions: [] },
    { projectTypes: [], items: [], dismissedHits: [] },
  ],
  ["items", c.Item, item, { ...item, slot: "colour" }],
  [
    "questions",
    c.Question,
    {
      id: "q-budget",
      text: "Budget?",
      slot: "budget",
      itemIds: [],
      score: 10,
      tier: "next",
      why: "Needed",
      textSource: "template",
    },
    {
      id: "q-budget",
      text: "Budget?",
      itemIds: [],
      score: 10,
      tier: "urgent",
      why: "Needed",
      textSource: "template",
    },
  ],
  [
    "outputs",
    c.Readiness,
    { confirmed: 1, unclear: 1, missing: 1, total: 3, percent: 33 },
    { confirmed: 1, unclear: 1, missing: 1, total: 3 },
  ],
  [
    "config",
    c.LexiconEntry,
    { term: "modern", category: "style", slot: "style", severity: 1 },
    {
      term: "modern",
      category: "style",
      slot: "style",
      severity: 1,
      typo: true,
    },
  ],
  [
    "eval",
    c.GoldLabel,
    {
      requestId: "r1",
      slots: { budget: "missing" },
      vagueTerms: [],
      labelledBy: ["AB", "CD"],
      agreed: true,
    },
    {
      requestId: "r1",
      slots: { budget: "assumption" },
      vagueTerms: [],
      labelledBy: [],
      agreed: true,
    },
  ],
] as const)("%s", (_group, schema, good, bad) => {
  it("accepts a correct sample", () => {
    expect(schema.safeParse(good).error).toBeUndefined();
  });
  it("rejects a bad sample", () => {
    expect(schema.safeParse(bad).success).toBe(false);
  });
});

describe("contract rules", () => {
  it("rejects null for an optional field", () => {
    expect(
      c.AnalyzeRequest.safeParse({ text: "Need a website", exampleId: null })
        .success,
    ).toBe(false);
  });
  it("keeps the request text untrimmed, because positions refer to it", () => {
    expect(c.AnalyzeRequest.parse({ text: "  Need a website  " }).text).toBe(
      "  Need a website  ",
    );
  });
  it("limits request text to 10-6000 trimmed characters", () => {
    expect(c.AnalyzeRequest.safeParse({ text: "a".repeat(6000) }).success).toBe(
      true,
    );
    expect(c.AnalyzeRequest.safeParse({ text: "a".repeat(6001) }).success).toBe(
      false,
    );
  });
  it("lets over-long model text and unknown slots through for the parser and guard to handle", () => {
    const output = {
      projectTypes: [],
      items: [
        {
          slot: "colour",
          label: "unclear",
          quote: "x",
          sentenceId: 1,
          summary: "s".repeat(300),
          reason: "r".repeat(300),
          vagueTerms: [],
        },
      ],
      dismissedHits: [],
      questions: [{ slot: "budget", text: "q".repeat(300) }],
    };
    expect(c.ModelOutput.safeParse(output).success).toBe(true);
  });
});
