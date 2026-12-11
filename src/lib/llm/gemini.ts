import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { config } from "@/config";
import { ProviderError, type LlmProvider } from "./provider";

/** Server only. Returns null when no key is configured. */
export function createGeminiProvider(
  env: Record<string, string | undefined>,
): LlmProvider | null {
  const apiKey = env["GEMINI_API_KEY"];
  if (!apiKey) return null;
  const { llm } = config.app;
  const model = env["GEMINI_MODEL"] || llm.model;
  const client = new GoogleGenAI({ apiKey });

  return {
    name: model,
    async generate(prompt, signal) {
      try {
        const response = await client.models.generateContent({
          model,
          contents: prompt.user,
          config: {
            systemInstruction: prompt.system,
            temperature: 0,
            responseMimeType: "application/json",
            responseJsonSchema: prompt.schema,
            maxOutputTokens: llm.maxOutputTokens,
            thinkingConfig: { thinkingLevel: ThinkingLevel[llm.thinkingLevel] },
            abortSignal: signal,
          },
        });
        const finish = String(response.candidates?.[0]?.finishReason ?? "");
        if (
          response.promptFeedback?.blockReason ||
          /SAFETY|BLOCK|PROHIBITED|RECITATION/.test(finish)
        ) {
          throw new ProviderError("blocked");
        }
        return response.text ?? "";
      } catch (error) {
        if (error instanceof ProviderError) throw error;
        if (signal.aborted) throw new ProviderError("timeout");
        if (error instanceof ApiError) {
          throw new ProviderError(
            error.status === 429 ? "rate-limited" : "unavailable",
          );
        }
        throw new ProviderError("unknown");
      }
    },
  };
}
