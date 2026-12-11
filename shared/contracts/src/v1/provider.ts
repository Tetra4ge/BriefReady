export type ProviderErrorKind =
  "timeout" | "rate-limited" | "unavailable" | "blocked" | "unknown";

export class ProviderError extends Error {
  constructor(readonly kind: ProviderErrorKind) {
    super(`provider ${kind}`);
  }
}

export type Prompt = { system: string; user: string; schema: object };

export interface LlmProvider {
  /** Model name reported in the result. */
  name: string;
  /** Returns raw reply text, or throws a ProviderError. */
  generate(prompt: Prompt, signal: AbortSignal): Promise<string>;
}
