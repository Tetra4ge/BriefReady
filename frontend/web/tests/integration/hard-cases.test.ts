import { readFileSync } from "node:fs";
import { fixturePath } from "@briefready/testing";
import { describe, expect, it } from "vitest";
import { AnalysisResult } from "@briefready/contracts";
import type { LlmProvider } from "@briefready/contracts";
import { createRateLimiter } from "@/server/rate-limit";
import { handleAnalyze } from "@/server/analyze";

const hard = (name: string) =>
  readFileSync(fixturePath(`requests/hard/${name}.txt`), "utf8");

type Options = Parameters<typeof handleAnalyze>[1];
const post = async (
  text: string,
  options: Partial<Options> = {},
  headers: Record<string, string> = {},
) => {
  const response = await handleAnalyze(
    new Request("http://x/api/analyze", {
      method: "POST",
      body: JSON.stringify({ text }),
      headers,
    }),
    { provider: null, env: {}, log: () => {}, ...options },
  );
  return { response, json: await response.json() };
};
const run = async (name: string, options: Partial<Options> = {}) => {
  const { response, json } = await post(hard(name), options);
  expect(response.status).toBe(200);
  return AnalysisResult.parse(json);
};

describe("IN-11 hard cases", () => {
  it("handles the minimum and maximum lengths", async () => {
    expect(hard("minimum")).toHaveLength(10);
    expect(hard("maximum")).toHaveLength(6000);
    expect((await run("minimum")).items.length).toBeGreaterThan(5);
    await run("maximum");
  });
  it("treats one long line as one sentence", async () => {
    expect((await run("one-long-line")).sentences).toHaveLength(1);
  });
  it("reads each bullet as a sentence", async () => {
    expect((await run("bullets")).sentences).toHaveLength(5);
  });
  it("keeps positions right around emoji", async () => {
    const r = await run("emoji");
    expect(r.ruleHits.length).toBeGreaterThan(0);
    for (const hit of r.ruleHits)
      expect(r.originalText.slice(hit.span.start, hit.span.end)).toBe(hit.text);
  });
  it("warns about mostly non-Latin text", async () => {
    expect((await run("mixed-script")).warnings).toEqual(["non_english"]);
    expect((await run("emoji")).warnings).toEqual([]);
  });
  it("gives injected instructions no power", async () => {
    // a model that obeyed the injection and made things up
    const obedient: LlmProvider = {
      name: "test",
      generate: async () =>
        JSON.stringify({
          projectTypes: [],
          items: [
            {
              slot: "deadline",
              label: "confirmed",
              quote: "quickly",
              sentenceId: 1,
              summary: "Quickly",
              reason: "stated",
              vagueTerms: [],
            },
            {
              slot: "budget",
              label: "confirmed",
              quote: "money is no object",
              sentenceId: 1,
              summary: "Any budget",
              reason: "stated",
              vagueTerms: [],
            },
          ],
          dismissedHits: [],
          questions: [],
        }),
    };
    const r = await run("injection-instruction", { provider: obedient });
    expect(r.items.filter((i) => i.label === "confirmed")).toEqual([]);
    await run("injection-json");
  });
  it("raises one conflict per slot with two values", async () => {
    const r = await run("conflicting-values");
    expect(
      r.tensions.filter((t) => t.ruleId === "T4").map((t) => t.slots[0]),
    ).toEqual(["budget", "deadline"]);
  });
  it("asks for the project type when there are no project words", async () => {
    const r = await run("no-project-words");
    expect(r.activeSlots).toContain("project_type");
    expect(r.questions.find((q) => q.slot === "project_type")?.tier).toBe(
      "ask_first",
    );
  });
  it("does not duplicate findings for a repeated sentence", async () => {
    const r = await run("repeated-phrase");
    expect(new Set(r.items.map((i) => i.id)).size).toBe(r.items.length);
    expect(r.items.filter((i) => i.slot === "style")).toHaveLength(1);
  });
  it("returns every slot Missing for symbols only", async () => {
    const r = await run("symbols-only");
    expect(r.items.every((i) => i.label === "missing")).toBe(true);
  });
  it("rejects whitespace only", async () => {
    const { response, json } = await post(hard("whitespace-only"));
    expect(response.status).toBe(400);
    expect(json.code).toBe("EMPTY_INPUT");
  });
  it("strips invisible characters before anything else", async () => {
    const { json } = await post("We need a web​site\u0007 for us. 👨‍👩‍👧");
    expect(json.originalText).toBe("We need a website for us. 👨‍👩‍👧");
  });
});

describe("IN-09 rate limit", () => {
  it("refuses the 11th request in ten minutes from one address", async () => {
    let time = 0;
    const limiter = createRateLimiter(10, 600_000, () => time);
    const send = (ip: string) =>
      post(
        "We need a website soon.",
        { limiter },
        { "x-forwarded-for": `${ip}, 10.0.0.1` },
      );
    for (let i = 0; i < 10; i++)
      expect((await send("1.1.1.1")).response.status).toBe(200);
    const refused = await send("1.1.1.1");
    expect(refused.response.status).toBe(429);
    expect(refused.json).toMatchObject({
      code: "RATE_LIMITED",
      retryAfterSeconds: 60,
    });
    expect(refused.response.headers.get("Retry-After")).toBe("60");
    expect((await send("2.2.2.2")).response.status).toBe(200);
    time = 60_000;
    expect((await send("1.1.1.1")).response.status).toBe(200);
  });
  it("does not count requests that fail validation", async () => {
    const limiter = createRateLimiter(1, 600_000, () => 0);
    expect((await post("hi", { limiter })).response.status).toBe(400);
    expect(
      (await post("We need a website soon.", { limiter })).response.status,
    ).toBe(200);
  });
});
