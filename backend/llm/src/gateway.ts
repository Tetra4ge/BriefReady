import type { Prompt } from "@briefready/contracts";
import type { z } from "zod";
import { CircuitBreaker } from "./breaker";
import { createRedactionSession } from "./redaction";
import { WORKLOAD_ROUTES, estimateCostUsd } from "./routing";
import type { AccountingRecord, GatewayProvider, Workload } from "./types";

export type GatewayCallResult<T> =
  | {
      ok: true;
      data: T;
      model: string;
      usedFallback: boolean;
      records: AccountingRecord[];
    }
  | {
      ok: false;
      unavailable: true;
      reason: string;
      records: AccountingRecord[];
    };

export function createLlmGateway(options: {
  primary: GatewayProvider | null;
  fallback?: GatewayProvider | null;
  now?: () => number;
  breaker?: CircuitBreaker;
  onRecord?: (record: AccountingRecord) => void;
}) {
  const now = options.now ?? (() => Date.now());
  const breaker = options.breaker ?? new CircuitBreaker({ now });

  async function tryProvider<T>(
    provider: GatewayProvider,
    workload: Workload,
    prompt: Prompt,
    schema: z.ZodType<T>,
    timeoutMs: number,
    isFallback: boolean,
    records: AccountingRecord[],
  ): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
    const key = `${provider.providerId ?? "llm"}:${provider.name}`;
    if (!breaker.allow(key)) {
      return { ok: false, error: `Circuit open for ${key}` };
    }

    const started = now();
    let lastErr = "Invalid model output";

    // One initial attempt + one JSON repair retry
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = provider.generateWithUsage
          ? await provider.generateWithUsage(prompt, controller.signal)
          : {
              text: await provider.generate(prompt, controller.signal),
              usage: { inputTokens: 0, outputTokens: 0 },
            };
        const parsed = JSON.parse(res.text);
        const validated = schema.safeParse(parsed);
        if (validated.success) {
          breaker.recordSuccess(key);
          const rec: AccountingRecord = {
            provider: provider.providerId ?? "llm",
            model: provider.name,
            workload,
            inputTokens: res.usage.inputTokens,
            outputTokens: res.usage.outputTokens,
            durationMs: Math.max(0, now() - started),
            costEstimateUsd: estimateCostUsd(provider.name, res.usage),
            outcome: isFallback ? "fallback" : "ok",
          };
          records.push(rec);
          options.onRecord?.(rec);
          return { ok: true, data: validated.data };
        }
        lastErr = validated.error.message;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
        if (attempt === 1) {
          breaker.recordFailure(key);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    const failRec: AccountingRecord = {
      provider: provider.providerId ?? "llm",
      model: provider.name,
      workload,
      inputTokens: 0,
      outputTokens: 0,
      durationMs: Math.max(0, now() - started),
      costEstimateUsd: 0,
      outcome: "error",
    };
    records.push(failRec);
    options.onRecord?.(failRec);
    return { ok: false, error: lastErr };
  }

  async function callStructured<T>(input: {
    workload: Workload;
    prompt: Prompt;
    schema: z.ZodType<T>;
    redact?: boolean;
    clientName?: string | null;
    timeoutMs?: number;
  }): Promise<GatewayCallResult<T>> {
    const route = WORKLOAD_ROUTES[input.workload];
    const timeoutMs = input.timeoutMs ?? route.timeoutMs;
    const records: AccountingRecord[] = [];

    const session =
      input.redact !== false
        ? createRedactionSession(input.clientName)
        : null;
    const prompt: Prompt = session
      ? {
          ...input.prompt,
          user: session.redact(input.prompt.user),
        }
      : input.prompt;

    if (options.primary) {
      const res = await tryProvider(
        options.primary,
        input.workload,
        prompt,
        input.schema,
        timeoutMs,
        false,
        records,
      );
      if (res.ok) {
        return {
          ok: true,
          data: session ? session.restoreValue(res.data) : res.data,
          model: options.primary.name,
          usedFallback: false,
          records,
        };
      }
    }

    if (options.fallback) {
      const res = await tryProvider(
        options.fallback,
        input.workload,
        prompt,
        input.schema,
        timeoutMs,
        true,
        records,
      );
      if (res.ok) {
        return {
          ok: true,
          data: session ? session.restoreValue(res.data) : res.data,
          model: options.fallback.name,
          usedFallback: true,
          records,
        };
      }
    }

    const unavailRec: AccountingRecord = {
      provider: "gateway",
      model: "none",
      workload: input.workload,
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 0,
      costEstimateUsd: 0,
      outcome: "unavailable",
    };
    records.push(unavailRec);
    options.onRecord?.(unavailRec);

    return {
      ok: false,
      unavailable: true,
      reason: "Primary and fallback providers unavailable or circuit open",
      records,
    };
  }

  return { callStructured, breaker };
}
