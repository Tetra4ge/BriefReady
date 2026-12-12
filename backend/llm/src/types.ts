import type { LlmProvider, Prompt } from "@briefready/contracts";

export type Workload =
  | "extract"
  | "reconcile_classify"
  | "plan_questions"
  | "live_extract"
  | "coach_phrase"
  | "asked_detect"
  | "wrap_up"
  | "scope_classify"
  | "proposal";

export type ModelTier = "fast" | "standard" | "strong";

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
};

export type GatewayProviderResult = {
  text: string;
  usage: TokenUsage;
};

export type GatewayProvider = LlmProvider & {
  providerId?: string;
  generateWithUsage?: (
    prompt: Prompt,
    signal: AbortSignal,
  ) => Promise<GatewayProviderResult>;
};

export type AccountingRecord = {
  provider: string;
  model: string;
  workload: Workload;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  costEstimateUsd: number;
  outcome: "ok" | "fallback" | "unavailable" | "error";
};
