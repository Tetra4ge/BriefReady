import { config } from "@briefready/config";
import { ProviderError, type Prompt } from "@briefready/contracts";
import type { GatewayProvider, GatewayProviderResult } from "./types";

const URL = "https://api.groq.com/openai/v1/chat/completions";

type Completion = {
  choices?: { message?: { content?: string }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/** Server only. Returns null when no key is configured. */
export function createGroqProvider(
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
  modelOverride?: string,
): GatewayProvider | null {
  const apiKey = env["GROQ_API_KEY"];
  if (!apiKey) return null;
  const { llm } = config.app;
  const model = modelOverride || env["GROQ_MODEL"] || llm.model;

  async function generateWithUsage(
    prompt: Prompt,
    signal: AbortSignal,
  ): Promise<GatewayProviderResult> {
    try {
      const response = await fetchFn(URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          temperature: 0,
          max_completion_tokens: llm.maxOutputTokens,
          reasoning_effort: llm.reasoningEffort,
          include_reasoning: false,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "findings",
              strict: true,
              schema: prompt.schema,
            },
          },
        }),
        signal,
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { code?: string };
        } | null;
        // the model produced something that is not our JSON: worth one retry
        if (body?.error?.code === "json_validate_failed") {
          return { text: "", usage: { inputTokens: 0, outputTokens: 0 } };
        }
        // 413 is a request over the per-minute token allowance
        throw new ProviderError(
          response.status === 429 || response.status === 413
            ? "rate-limited"
            : "unavailable",
        );
      }

      const json = (await response.json()) as Completion;
      const choice = json.choices?.[0];
      if (choice?.finish_reason === "content_filter")
        throw new ProviderError("blocked");
      return {
        text: choice?.message?.content ?? "",
        usage: {
          inputTokens: json.usage?.prompt_tokens ?? 0,
          outputTokens: json.usage?.completion_tokens ?? 0,
        },
      };
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError(signal.aborted ? "timeout" : "unknown");
    }
  }

  return {
    name: model,
    providerId: "groq",
    generateWithUsage,
    async generate(prompt, signal) {
      return (await generateWithUsage(prompt, signal)).text;
    },
  };
}
