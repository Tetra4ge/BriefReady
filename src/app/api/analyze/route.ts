import { recorded } from "@/config/recorded";
import { createGeminiProvider } from "@/lib/llm/gemini";
import { handleAnalyze } from "@/lib/server/analyze";

// The model call may take up to 25 s; the rest needs under 2 s.
export const maxDuration = 30;

export function POST(request: Request) {
  return handleAnalyze(request, {
    provider: createGeminiProvider(process.env),
    env: process.env,
    recorded,
  });
}
