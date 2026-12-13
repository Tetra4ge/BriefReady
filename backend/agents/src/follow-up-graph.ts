import { unsupportedClaim } from "@briefready/core/guard/claims";
import type { AccountingRecord, createLlmGateway } from "@briefready/llm";
import { z } from "zod";

export type FollowUpInput = {
  clientName: string;
  projectTitle: string;
  portalUrl: string;
  tone?: "friendly" | "direct" | "formal";
  openAskFirstQuestions: { id: string; text: string }[];
};

export type FollowUpDraft = {
  subject: string;
  message: string;
  source: "model" | "template";
  fallbackReason?: string;
  records: AccountingRecord[];
};

const FollowUpResponse = z.object({
  subject: z.string().min(1).max(160),
  message: z.string().min(1).max(1500),
});

const FollowUpJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "message"],
  properties: {
    subject: { type: "string" },
    message: { type: "string" },
  },
} as const;

type Gateway = ReturnType<typeof createLlmGateway>;

/** Deterministic template used whenever the model is unavailable or adds an unsupported claim. */
export function buildFollowUpTemplate(input: FollowUpInput): {
  subject: string;
  message: string;
} {
  const lines = input.openAskFirstQuestions.map(
    (q, index) => `${index + 1}. ${q.text}`,
  );
  const greeting =
    input.tone === "formal"
      ? `Hello ${input.clientName},`
      : `Hi ${input.clientName},`;
  const closing =
    input.tone === "direct"
      ? "Reply whenever ready."
      : "Whenever you have a moment, please share your answers here so we can move forward.";

  return {
    subject: `Quick follow-up: ${input.projectTitle}`,
    message: [
      greeting,
      "",
      `Just checking in on ${input.projectTitle}. These open questions would help confirm the scope:`,
      "",
      ...lines,
      "",
      `${closing} ${input.portalUrl}`,
    ].join("\n"),
  };
}

/**
 * Verifies a drafted follow-up message contains no new numbers, dates,
 * prices, or claims that were not present in the open Ask-first questions.
 */
export function hasUnsupportedFollowUpClaim(
  draftMessage: string,
  input: FollowUpInput,
): string | null {
  const allowedSupport = [
    input.clientName,
    input.projectTitle,
    input.portalUrl,
    ...input.openAskFirstQuestions.map((q) => q.text),
  ].join(" ");

  // "1." and "2." only number the questions; they are not claims
  const withoutListNumbers = draftMessage.replace(/^\s*\d+[.)]\s+/gm, "");
  return unsupportedClaim(withoutListNumbers, allowedSupport) ?? null;
}

/**
 * Checks that every open Ask-first question is represented in the drafted message.
 */
export function containsOnlyAllowedQuestions(
  draftMessage: string,
  questions: { text: string }[],
): boolean {
  const lower = draftMessage.toLowerCase();
  return questions.every((q) => {
    const trimmed = q.text.trim().toLowerCase();
    return trimmed.length === 0 || lower.includes(trimmed);
  });
}

/**
 * Follow-up drafter graph:
 * Calls the LLM to compose a short nudge from open Ask-first questions,
 * verifies no new claims were invented, and falls back to the fixed template on any violation.
 */
export async function runFollowUpDrafterGraph(
  input: FollowUpInput,
  gateway: Gateway,
): Promise<FollowUpDraft> {
  const template = buildFollowUpTemplate(input);

  if (input.openAskFirstQuestions.length === 0) {
    return {
      ...template,
      source: "template",
      fallbackReason: "No open Ask-first questions",
      records: [],
    };
  }

  const questionLines = input.openAskFirstQuestions
    .map((q, idx) => `${idx + 1}. ${q.text}`)
    .join("\n");

  const result = await gateway.callStructured({
    workload: "plan_questions",
    prompt: {
      system:
        "Write a short, polite follow-up message asking only the listed open questions. Never add any new numbers, dates, prices, promises, or extra questions. Include the exact portal link.",
      user: [
        `Client: ${input.clientName}`,
        `Project: ${input.projectTitle}`,
        `Tone: ${input.tone ?? "friendly"}`,
        `Portal link: ${input.portalUrl}`,
        "",
        "Open questions (include each verbatim):",
        questionLines,
      ].join("\n"),
      schema: FollowUpJsonSchema,
    },
    schema: FollowUpResponse,
    clientName: input.clientName,
  });

  if (!result.ok) {
    return {
      ...template,
      source: "template",
      fallbackReason: result.reason,
      records: result.records,
    };
  }

  const unsupported = hasUnsupportedFollowUpClaim(result.data.message, input);
  if (unsupported) {
    return {
      ...template,
      source: "template",
      fallbackReason: `Added unsupported detail (${unsupported})`,
      records: result.records,
    };
  }

  if (
    !containsOnlyAllowedQuestions(
      result.data.message,
      input.openAskFirstQuestions,
    )
  ) {
    return {
      ...template,
      source: "template",
      fallbackReason: "Missing one or more open Ask-first questions",
      records: result.records,
    };
  }

  return {
    subject: result.data.subject,
    message: result.data.message,
    source: "model",
    records: result.records,
  };
}
