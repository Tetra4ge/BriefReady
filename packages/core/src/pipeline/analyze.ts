import { config } from "@briefready/config";
import { resolveChecklist } from "@briefready/core/checklists";
import {
  composeBrief,
  composeChecklist,
  readiness,
} from "@briefready/core/compose";
import type {
  AnalysisResult,
  DegradedReason,
  ModelOutput,
  Mode,
} from "@briefready/contracts";
import { parseModelOutput } from "@briefready/core/model/parse";
import { buildPrompt, retryPrompt } from "@briefready/core/model/prompt";
import {
  ProviderError,
  type LlmProvider,
  type Prompt,
  type ProviderErrorKind,
} from "@briefready/contracts";
import {
  modelQuestionTexts,
  rankQuestions,
  type KnownText,
} from "@briefready/core/questions";
import { runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";
import { mostlyNonLatin } from "@briefready/core/text/clean";
import { reviewRequest } from "./review";

export type AnalyzeInput = {
  text: string;
  standardTerms?: string[];
  exampleId?: string;
  demo?: "guard";
};

export type AnalyzeOptions = {
  provider: LlmProvider | null;
  recorded?: Record<string, ModelOutput>;
  forceRulesOnly?: boolean;
  timeoutMs?: number;
  appVersion?: string;
  now?: () => number;
};

const EMPTY: ModelOutput = {
  projectTypes: [],
  items: [],
  dismissedHits: [],
  questions: [],
};

const REASONS: Record<ProviderErrorKind, DegradedReason> = {
  timeout: "provider_timeout",
  "rate-limited": "provider_rate_limited",
  unavailable: "provider_unavailable",
  blocked: "provider_blocked",
  unknown: "provider_unavailable",
};

type Proposal = {
  output: ModelOutput;
  retried: boolean;
  reason?: DegradedReason;
  parseMs: number;
};

/** One call, plus one retry if the reply cannot be read. Both share one time limit. */
async function ask(
  provider: LlmProvider,
  prompt: Prompt,
  timeoutMs: number,
  now: () => number,
): Promise<Proposal> {
  const signal = AbortSignal.timeout(timeoutMs);
  let retried = false;
  let parseMs = 0;
  let next = prompt;
  try {
    for (;;) {
      const raw = await provider.generate(next, signal);
      const start = now();
      const parsed = parseModelOutput(raw);
      parseMs += now() - start;
      if (parsed.ok) return { output: parsed.output, retried, parseMs };
      if (retried)
        return {
          output: EMPTY,
          retried,
          parseMs,
          reason: "invalid_model_output",
        };
      retried = true;
      next = retryPrompt(prompt, parsed.problem);
    }
  } catch (error) {
    const kind = signal.aborted
      ? "timeout"
      : error instanceof ProviderError
        ? error.kind
        : "unknown";
    return { output: EMPTY, retried, parseMs, reason: REASONS[kind] };
  }
}

/** FNV-1a: a stable id for the same text and prompt. Nothing is stored under it. */
function hash(value: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++)
    h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

export async function analyze(
  input: AnalyzeInput,
  options: AnalyzeOptions,
): Promise<AnalysisResult> {
  const now = options.now ?? (() => performance.now());
  const started = now();

  const { demo } = config;
  const text = prepareText(input.demo ? demo.text : input.text);
  const { ruleHits, typeHints } = runRules(text);
  const rulesDone = now();

  let proposal: Proposal = {
    output: EMPTY,
    retried: false,
    parseMs: 0,
    reason: "provider_unavailable",
  };
  let mode: Mode = "full";
  if (input.demo) {
    // a fixed reply with planted mistakes; no model is called
    proposal = { ...proposal, output: demo.output, reason: undefined };
    mode = "demo";
  } else if (options.forceRulesOnly) {
    proposal = { ...proposal, reason: "forced" };
  } else if (options.provider) {
    const prompt = buildPrompt(
      text,
      ruleHits,
      resolveChecklist(typeHints.map((t) => t.type)),
    );
    proposal = await ask(
      options.provider,
      prompt,
      options.timeoutMs ?? config.app.llm.timeoutMs,
      now,
    );
  }
  const modelDone = now();

  if (proposal.reason) {
    const example = config.examples.find(
      (e) => e.id === input.exampleId && e.text === input.text,
    );
    const replay = example && options.recorded?.[example.recordedOutputId];
    if (replay && !options.forceRulesOnly) {
      proposal = { ...proposal, output: replay, reason: undefined };
      mode = "recorded";
    } else {
      mode = "rules-only";
    }
  }

  const review = reviewRequest(text.original, proposal.output);
  const reviewed = now();
  const known: KnownText = modelQuestionTexts(
    proposal.output.questions,
    text.original,
  );
  for (const [id, question] of Object.entries(review.tensionQuestions)) {
    known[`q-${id}`] = { text: question, textSource: "template" };
  }
  const questions = rankQuestions(
    review.items,
    review.activeSlots,
    review.tensions,
    known,
  );
  const ranked = now();
  const standardTerms = input.standardTerms ?? [];
  const brief = composeBrief(
    review.items,
    review.activeSlots,
    review.projectTypes,
    standardTerms,
  );
  const checklist = composeChecklist(review.items);
  const composed = now();
  const total = now() - started;

  return {
    requestId: hash(text.original + config.app.promptVersion),
    originalText: text.original,
    sentences: text.sentences,
    projectTypes: review.projectTypes,
    activeSlots: review.activeSlots,
    items: review.items,
    ruleHits,
    tensions: review.tensions,
    questions,
    brief,
    checklist,
    readiness: readiness(review.items, review.activeSlots),
    guardReport: review.report,
    standardTerms,
    warnings: [
      ...(mostlyNonLatin(text.original) ? ["non_english"] : []),
      ...(mode === "demo" && demo.source === "hand_written"
        ? ["demo_hand_written"]
        : []),
    ],
    meta: {
      mode,
      ...(proposal.reason && { degradedReason: proposal.reason }),
      model: mode === "full" ? options.provider!.name : "",
      promptVersion: config.app.promptVersion,
      appVersion: options.appVersion ?? "0.1.0",
      timings: {
        rules: rulesDone - started,
        llm: modelDone - rulesDone - proposal.parseMs,
        parse: proposal.parseMs,
        guard: reviewed - modelDone,
        gaps: 0,
        questions: ranked - reviewed,
        compose: composed - ranked,
        total,
      },
      retried: proposal.retried,
    },
  };
}
