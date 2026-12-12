import type { ModelTier, TokenUsage, Workload } from "./types";

export type WorkloadRoute = {
  tier: ModelTier;
  timeoutMs: number;
  primaryModel: string;
  fallbackModel: string;
};

export const WORKLOAD_ROUTES: Record<Workload, WorkloadRoute> = {
  extract: {
    tier: "standard",
    timeoutMs: 25_000,
    primaryModel: "openai/gpt-oss-120b",
    fallbackModel: "openai/gpt-oss-20b",
  },
  reconcile_classify: {
    tier: "strong",
    timeoutMs: 20_000,
    primaryModel: "openai/gpt-oss-120b",
    fallbackModel: "openai/gpt-oss-20b",
  },
  plan_questions: {
    tier: "standard",
    timeoutMs: 15_000,
    primaryModel: "openai/gpt-oss-120b",
    fallbackModel: "openai/gpt-oss-20b",
  },
  live_extract: {
    tier: "fast",
    timeoutMs: 4_000,
    primaryModel: "openai/gpt-oss-20b",
    fallbackModel: "openai/gpt-oss-120b",
  },
  coach_phrase: {
    tier: "fast",
    timeoutMs: 2_000,
    primaryModel: "openai/gpt-oss-20b",
    fallbackModel: "openai/gpt-oss-120b",
  },
  asked_detect: {
    tier: "fast",
    timeoutMs: 2_000,
    primaryModel: "openai/gpt-oss-20b",
    fallbackModel: "openai/gpt-oss-120b",
  },
  wrap_up: {
    tier: "standard",
    timeoutMs: 30_000,
    primaryModel: "openai/gpt-oss-120b",
    fallbackModel: "openai/gpt-oss-20b",
  },
  scope_classify: {
    tier: "strong",
    timeoutMs: 20_000,
    primaryModel: "openai/gpt-oss-120b",
    fallbackModel: "openai/gpt-oss-20b",
  },
  proposal: {
    tier: "standard",
    timeoutMs: 40_000,
    primaryModel: "openai/gpt-oss-120b",
    fallbackModel: "openai/gpt-oss-20b",
  },
};

/** USD per 1M tokens. Checked on Groq pricing page. */
export const PRICES_CHECKED_AT = "2026-12-12";

export const MODEL_PRICES_PER_1M: Record<
  string,
  { inputUsd: number; outputUsd: number }
> = {
  "openai/gpt-oss-120b": { inputUsd: 0.15, outputUsd: 0.75 },
  "openai/gpt-oss-20b": { inputUsd: 0.1, outputUsd: 0.5 },
};

export function estimateCostUsd(model: string, usage: TokenUsage): number {
  const price = MODEL_PRICES_PER_1M[model];
  if (!price) return 0;
  return (
    (usage.inputTokens * price.inputUsd +
      usage.outputTokens * price.outputUsd) /
    1_000_000
  );
}
