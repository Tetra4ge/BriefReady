import { config } from "@briefready/config";
import { recorded } from "@briefready/config/recorded";
import { createGroqProvider } from "@briefready/llm";
import { handleAnalyze } from "@/server/analyze";
import { createRateLimiter } from "@/server/rate-limit";

// The model call may take up to 25 s; the rest needs under 2 s.
export const maxDuration = 30;

const limiter = createRateLimiter(
  Number(process.env.RATE_LIMIT_PER_10_MIN) ||
    config.app.rateLimit.perTenMinutes,
  10 * 60_000,
);

export function POST(request: Request) {
  return handleAnalyze(request, {
    provider: createGroqProvider(process.env),
    env: process.env,
    recorded,
    limiter,
  });
}
