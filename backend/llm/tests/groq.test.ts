import { describe, expect, it, vi } from "vitest";
import { createGroqProvider } from "@briefready/llm";
import { buildPrompt } from "@briefready/core/model/prompt";
import { ProviderError } from "@briefready/contracts";
import { prepareText } from "@briefready/core/text";

const prompt = buildPrompt(prepareText("We need a website."), [], ["budget"]);
const reply = (status: number, body: unknown) =>
  vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(body), { status }),
  );
const ok = (content: string, finish = "stop") =>
  reply(200, {
    choices: [{ message: { content }, finish_reason: finish }],
  });

const generate = (
  fetchFn: typeof fetch,
  signal = new AbortController().signal,
) =>
  createGroqProvider({ GROQ_API_KEY: "test-key" }, fetchFn)!.generate(
    prompt,
    signal,
  );
const kindOf = (call: Promise<string>) =>
  call.then(
    () => "no error",
    (error: ProviderError) => error.kind,
  );

describe("Groq provider", () => {
  it("is not created without a key", () => {
    expect(createGroqProvider({})).toBeNull();
  });
  it("sends the prompt and strict schema, and returns the reply text", async () => {
    const fetchFn = ok('{"items":[]}');
    expect(await generate(fetchFn)).toBe('{"items":[]}');
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(init!.headers).toMatchObject({
      Authorization: "Bearer test-key",
    });
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({
      model: "openai/gpt-oss-120b",
      temperature: 0,
      max_completion_tokens: 4096,
      reasoning_effort: "low",
      include_reasoning: false,
      messages: [
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { strict: true, schema: prompt.schema },
      },
    });
  });
  it("uses the model named in the environment", () => {
    expect(
      createGroqProvider({
        GROQ_API_KEY: "k",
        GROQ_MODEL: "openai/gpt-oss-20b",
      })!.name,
    ).toBe("openai/gpt-oss-20b");
  });
  it.each([
    [429, "rate-limited"],
    [413, "rate-limited"],
    [401, "unavailable"],
    [503, "unavailable"],
  ])("maps status %i to %s", async (status, kind) => {
    expect(await kindOf(generate(reply(status, { error: {} })))).toBe(kind);
  });
  it("lets a failed generation be retried as an unreadable reply", async () => {
    const failed = reply(400, { error: { code: "json_validate_failed" } });
    expect(await generate(failed)).toBe("");
  });
  it("reports a filtered reply as blocked", async () => {
    expect(await kindOf(generate(ok("", "content_filter")))).toBe("blocked");
  });
  it("reports an aborted call as a timeout", async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = vi.fn<typeof fetch>(async () => {
      throw new DOMException("aborted", "AbortError");
    });
    expect(await kindOf(generate(aborted, controller.signal))).toBe("timeout");
  });
  it("reports a network failure as unknown", async () => {
    const broken = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await kindOf(generate(broken))).toBe("unknown");
  });
});

describe("reply schema in strict form", () => {
  it("requires every property, forbids extras and has no number bounds", () => {
    const visit = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const schema = node as Record<string, unknown>;
      expect(schema).not.toHaveProperty("minimum");
      expect(schema).not.toHaveProperty("maximum");
      if (schema["type"] === "object") {
        expect(schema["additionalProperties"]).toBe(false);
        expect(schema["required"]).toEqual(
          Object.keys(schema["properties"] as object),
        );
      }
      Object.values(schema).forEach(visit);
    };
    visit(prompt.schema);
  });
});
