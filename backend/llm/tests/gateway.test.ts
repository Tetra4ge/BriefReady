import { ProviderError } from "@briefready/contracts";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CircuitBreaker,
  PRICES_CHECKED_AT,
  WORKLOAD_ROUTES,
  createLlmGateway,
  createRedactionSession,
  createScriptedProvider,
  estimateCostUsd,
} from "../src/index";

const SimpleSchema = z.object({
  summary: z.string(),
  quote: z.string(),
});

describe("LLM Gateway", () => {
  it("opens circuit breaker after 5 failures in 60s and probes after 30s", () => {
    let time = 1_000_000;
    const breaker = new CircuitBreaker({ now: () => time });
    const key = "groq:openai/gpt-oss-120b";

    for (let i = 0; i < 4; i++) {
      expect(breaker.recordFailure(key)).toBe("closed");
      expect(breaker.allow(key)).toBe(true);
    }
    expect(breaker.recordFailure(key)).toBe("open");
    expect(breaker.allow(key)).toBe(false);

    time += 29_999;
    expect(breaker.state(key)).toBe("open");

    time += 1;
    expect(breaker.state(key)).toBe("half_open");
    expect(breaker.allow(key)).toBe(true);

    breaker.recordSuccess(key);
    expect(breaker.state(key)).toBe("closed");
  });

  it("falls back when primary fails/opens, then returns unavailable when both fail", async () => {
    const time = 10_000;
    const primary = createScriptedProvider(
      Array.from({ length: 12 }, () => new ProviderError("unavailable")),
      "openai/gpt-oss-120b",
      "groq",
    );
    const fallback = createScriptedProvider(
      [
        JSON.stringify({ summary: "OK from fallback", quote: "test" }),
        new ProviderError("unavailable"),
        new ProviderError("unavailable"),
      ],
      "openai/gpt-oss-20b",
      "groq",
    );

    const gateway = createLlmGateway({
      primary,
      fallback,
      now: () => time,
    });

    const first = await gateway.callStructured({
      workload: "extract",
      prompt: { system: "sys", user: "hi", schema: {} },
      schema: SimpleSchema,
      redact: false,
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.usedFallback).toBe(true);
      expect(first.model).toBe("openai/gpt-oss-20b");
    }

    const second = await gateway.callStructured({
      workload: "extract",
      prompt: { system: "sys", user: "hi", schema: {} },
      schema: SimpleSchema,
      redact: false,
    });
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.unavailable).toBe(true);
    }
  });

  it("redacts emails, phones, and client name consistently and restores quotes", async () => {
    const session = createRedactionSession("Meera Nair");
    const redacted = session.redact(
      "Meera Nair (meera@bakery.in, +91 98765 43210) emailed meera@bakery.in.",
    );
    expect(redacted).not.toContain("Meera Nair");
    expect(redacted).not.toContain("meera@bakery.in");
    expect(redacted).not.toContain("98765");
    expect(redacted).toContain("[CLIENT_NAME]");
    expect(redacted).toContain("[EMAIL_1]");
    expect(redacted).toContain("[PHONE_1]");

    let seenUserPrompt = "";
    const gateway = createLlmGateway({
      primary: {
        name: "openai/gpt-oss-120b",
        providerId: "groq",
        async generate(prompt) {
          seenUserPrompt = prompt.user;
          return JSON.stringify({
            summary: "Contact [CLIENT_NAME] at [EMAIL_1]",
            quote: "[CLIENT_NAME] ([EMAIL_1])",
          });
        },
      },
    });

    const res = await gateway.callStructured({
      workload: "extract",
      prompt: {
        system: "sys",
        user: "Meera Nair (meera@bakery.in) wants a site.",
        schema: {},
      },
      schema: SimpleSchema,
      clientName: "Meera Nair",
    });

    expect(seenUserPrompt).toContain("[CLIENT_NAME]");
    expect(seenUserPrompt).not.toContain("meera@bakery.in");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.summary).toBe("Contact Meera Nair at meera@bakery.in");
      expect(res.data.quote).toBe("Meera Nair (meera@bakery.in)");
    }
  });

  it("records token usage and cost estimates from the price table", async () => {
    const records: unknown[] = [];
    const gateway = createLlmGateway({
      primary: createScriptedProvider(
        [
          {
            text: JSON.stringify({ summary: "Budget 50k", quote: "50k" }),
            usage: { inputTokens: 1000, outputTokens: 500 },
          },
        ],
        "openai/gpt-oss-120b",
        "groq",
      ),
      onRecord: (r) => records.push(r),
    });

    const res = await gateway.callStructured({
      workload: "extract",
      prompt: { system: "sys", user: "Budget 50k", schema: {} },
      schema: SimpleSchema,
    });
    expect(res.ok).toBe(true);
    expect(records).toHaveLength(1);
    expect(PRICES_CHECKED_AT).toBe("2026-12-12");
    expect(Object.keys(WORKLOAD_ROUTES)).toHaveLength(9);
    expect(
      estimateCostUsd("openai/gpt-oss-120b", {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
      }),
    ).toBeCloseTo(0.9);
  });
});
