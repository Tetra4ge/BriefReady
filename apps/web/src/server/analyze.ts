import { config } from "@briefready/config";
import {
  AnalyzeRequest,
  type ApiError,
  type ApiErrorCode,
  type ModelOutput,
} from "@briefready/contracts";
import type { LlmProvider } from "@briefready/contracts";
import { analyze } from "@briefready/core/pipeline/analyze";
import { cleanInput } from "@briefready/core/text/clean";
import { clientKey, type Limiter } from "./rate-limit";

export type ServerOptions = {
  provider: LlmProvider | null;
  env: Record<string, string | undefined>;
  recorded?: Record<string, ModelOutput>;
  log?: (line: string) => void;
  limiter?: Limiter;
};

const NO_STORE = { "Cache-Control": "no-store" };

const MESSAGES: Record<ApiErrorCode, string> = {
  EMPTY_INPUT: "Paste a client request first.",
  TOO_SHORT: "The request needs at least 10 characters.",
  TOO_LONG: "The request can be at most 6,000 characters.",
  INVALID_BODY: "The request could not be read.",
  RATE_LIMITED: "Too many analyses in a short time.",
  INTERNAL: "Something went wrong on our side.",
};

function validate(body: unknown): ApiErrorCode | AnalyzeRequest {
  const raw = (body as { text?: unknown } | null)?.text;
  if (typeof raw !== "string") return "INVALID_BODY";
  const text = cleanInput(raw);
  const length = text.trim().length;
  if (!length) return "EMPTY_INPUT";
  if (length < config.app.input.minLength) return "TOO_SHORT";
  if (length > config.app.input.maxLength) return "TOO_LONG";
  const parsed = AnalyzeRequest.safeParse({ ...(body as object), text });
  if (!parsed.success) return "INVALID_BODY";
  const { exampleId } = parsed.data;
  if (exampleId && !config.examples.some((e) => e.id === exampleId))
    return "INVALID_BODY";
  return parsed.data;
}

/** Logs carry no request text: only these fields. */
export async function handleAnalyze(
  request: Request,
  options: ServerOptions,
): Promise<Response> {
  const started = Date.now();
  const log = options.log ?? console.log;
  const finish = (
    status: number,
    body: unknown,
    extra: Record<string, unknown>,
  ) => {
    log(
      JSON.stringify({
        time: new Date().toISOString(),
        route: "/api/analyze",
        status,
        durationMs: Date.now() - started,
        ...extra,
      }),
    );
    return Response.json(body, { status, headers: NO_STORE });
  };
  const fail = (
    status: number,
    code: ApiErrorCode,
    extra: Partial<ApiError> = {},
  ) =>
    finish(
      status,
      { code, message: MESSAGES[code], ...extra } satisfies ApiError,
      {
        code,
        errorId: extra.errorId,
      },
    );

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return fail(400, "INVALID_BODY");
    }
    const input = validate(body);
    if (typeof input === "string") return fail(400, input);

    const allowed = input.demo
      ? undefined
      : options.limiter?.(clientKey(request.headers));
    if (allowed && !allowed.ok) {
      const response = fail(429, "RATE_LIMITED", {
        retryAfterSeconds: allowed.retryAfterSeconds,
      });
      response.headers.set("Retry-After", String(allowed.retryAfterSeconds));
      return response;
    }

    const result = await analyze(input, {
      provider: options.provider,
      recorded: options.recorded,
      forceRulesOnly: options.env["FORCE_RULES_ONLY"] === "true",
      timeoutMs: Number(options.env["LLM_TIMEOUT_MS"]) || undefined,
      appVersion: options.env["NEXT_PUBLIC_APP_VERSION"] || undefined,
    });
    return finish(200, result, {
      mode: result.meta.mode,
      code: result.meta.degradedReason,
    });
  } catch (error) {
    const errorId = crypto.randomUUID();
    // stack frames only: an error message could quote the request
    const frames =
      error instanceof Error
        ? error.stack?.split("\n").filter((l) => /^\s+at /.test(l))
        : [];
    log(JSON.stringify({ route: "/api/analyze", errorId, frames }));
    return fail(500, "INTERNAL", { errorId });
  }
}
