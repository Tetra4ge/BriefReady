import { ProviderError, type Prompt } from "@briefready/contracts";
import { createGroqProvider } from "./groq";
import type {
  GatewayProvider,
  GatewayProviderResult,
  TokenUsage,
} from "./types";

export type ScriptedReply =
  string | { text: string; usage?: TokenUsage } | Error;

/** Deterministic provider for tests: returns a given sequence of replies. */
export function createScriptedProvider(
  replies: ScriptedReply[],
  name = "scripted-model",
  providerId = "scripted",
): GatewayProvider {
  let idx = 0;

  async function generateWithUsage(): Promise<GatewayProviderResult> {
    const item = replies[Math.min(idx, replies.length - 1)];
    idx++;
    if (item === undefined) {
      throw new ProviderError("unavailable");
    }
    if (item instanceof Error) throw item;
    if (typeof item === "string") {
      return { text: item, usage: { inputTokens: 100, outputTokens: 50 } };
    }
    return {
      text: item.text,
      usage: item.usage ?? { inputTokens: 100, outputTokens: 50 },
    };
  }

  return {
    name,
    providerId,
    generateWithUsage,
    async generate() {
      return (await generateWithUsage()).text;
    },
  };
}

/** Recorded provider for tests and demos: looks up replies by prompt key. */
export function createRecordedProvider(
  records: Record<string, string>,
  name = "recorded-model",
): GatewayProvider {
  async function generateWithUsage(
    prompt: Prompt,
  ): Promise<GatewayProviderResult> {
    const match = Object.entries(records).find(([k]) =>
      prompt.user.includes(k),
    );
    if (!match) throw new ProviderError("unavailable");
    return {
      text: match[1],
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }

  return {
    name,
    providerId: "recorded",
    generateWithUsage,
    async generate(prompt) {
      return (await generateWithUsage(prompt)).text;
    },
  };
}

/** Fallback provider using Groq's fast/secondary model. */
export function createFallbackGroqProvider(
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
): GatewayProvider | null {
  const model = env["GROQ_FALLBACK_MODEL"] || "openai/gpt-oss-20b";
  return createGroqProvider(env, fetchFn, model);
}
