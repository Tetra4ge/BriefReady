import { config } from "@briefready/config";
import { ProviderError, type LlmProvider } from "@briefready/contracts";

const URL = "https://api.groq.com/openai/v1/chat/completions";

type Completion = {
  choices?: { message?: { content?: string }; finish_reason?: string }[];
};

/** Server only. Returns null when no key is configured. */
export function createGroqProvider(
  env: Record<string, string | undefined>,
  fetchFn: typeof fetch = fetch,
): LlmProvider | null {
  const apiKey = env["GROQ_API_KEY"];
  if (!apiKey) return null;
  const { llm } = config.app;
  const model = env["GROQ_MODEL"] || llm.model;

  return {
    name: model,
    async generate(prompt, signal) {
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
          if (body?.error?.code === "json_validate_failed") return "";
          // 413 is a request over the per-minute token allowance
          throw new ProviderError(
            response.status === 429 || response.status === 413
              ? "rate-limited"
              : "unavailable",
          );
        }

        const choice = ((await response.json()) as Completion).choices?.[0];
        if (choice?.finish_reason === "content_filter")
          throw new ProviderError("blocked");
        return choice?.message?.content ?? "";
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        throw new ProviderError(signal.aborted ? "timeout" : "unknown");
      }
    },
  };
}
