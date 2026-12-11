import { describe, expect, it, vi } from "vitest";
import { config } from "@briefready/config";
import { buildSegments } from "@briefready/core/text/segments";
import { analyze } from "@briefready/core/pipeline/analyze";
import { requestAnalysis } from "@/state/quick/api";
import { buildMarks, previewCounts } from "@/state/quick/highlight";
import { deriveView } from "@/state/quick/view";
import { createWorkspaceStore } from "@/state/quick/workspace-store";
import sample from "@briefready/testing/fixtures/sample-results/ex-bakery.json";
import type { AnalysisResult } from "@briefready/contracts";

const result = sample as unknown as AnalysisResult;

const ready = () => {
  const store = createWorkspaceStore();
  store.getState().start(result.originalText);
  store.getState().receive(result);
  return store;
};

describe("request highlights", () => {
  it("marks every evidence span with the item and slot it belongs to", () => {
    const marks = buildMarks(result, result.items);
    for (const item of result.items)
      for (const e of item.evidence)
        expect(marks).toContainEqual(
          expect.objectContaining({
            kind: "evidence",
            itemId: item.id,
            ...e.span,
          }),
        );
    const segments = buildSegments(result.originalText, marks);
    expect(segments.map((s) => s.text).join("")).toBe(result.originalText);
  });
  it("separates vague words, dates or amounts, and dismissed words", () => {
    const hit = (text: string, kind: "vague_term" | "amount", at: number) => ({
      id: `rh-${at}`,
      text,
      span: { start: at, end: at + text.length },
      sentenceId: 1,
      kind,
      slot: "features" as const,
      category: "scope" as const,
      severity: 1 as const,
      isVague: kind === "vague_term",
    });
    const marks = buildMarks(
      {
        ...result,
        ruleHits: [hit("simple", "vague_term", 0), hit("25k", "amount", 10)],
        guardReport: {
          ...result.guardReport,
          entries: [
            {
              rule: "G3",
              action: "dismissed",
              slot: "features",
              proposed: "simple",
              note: "judged specific",
            },
          ],
        },
      },
      [],
    );
    expect(marks.map((m) => m.kind)).toEqual(["dismissed", "value"]);
    expect(marks[0]).toMatchObject({ note: "judged specific" });
  });
  it("counts the wording hits found before the server answers", () => {
    const text = config.examples.find((e) => e.id === "ex-bakery")!.text;
    expect(previewCounts(text)).toMatchObject({ dates: 1, amounts: 1 });
  });
});

describe("analysis request", () => {
  const reply = (status: number, body: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("returns the result on success", async () => {
    const real = await analyze(
      { text: "Need a website soon." },
      {
        provider: null,
      },
    );
    const out = await requestAnalysis(
      { text: "x" },
      undefined,
      reply(200, real),
    );
    expect(out).toMatchObject({ result: { requestId: real.requestId } });
  });
  it("passes the server's error through", async () => {
    const error = { code: "TOO_SHORT", message: "Too short" };
    expect(
      await requestAnalysis({ text: "x" }, undefined, reply(400, error)),
    ).toEqual({ error });
  });
  it("reports a network failure in plain words", async () => {
    const out = await requestAnalysis({ text: "x" }, undefined, async () => {
      throw new TypeError("fetch failed");
    });
    expect(out).toEqual({
      error: {
        code: "NETWORK",
        message:
          "Couldn't reach BriefReady. Check your connection and try again.",
      },
    });
  });
  it("says nothing when the user cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const out = await requestAnalysis(
      { text: "x" },
      controller.signal,
      async () => {
        throw new DOMException("aborted", "AbortError");
      },
    );
    expect(out).toEqual({ aborted: true });
  });
});

describe("the user's changes on screen", () => {
  it("keeps the tier headers in one block each after reordering", () => {
    const store = ready();
    const before = deriveView(store.getState())!.questions;
    const ids = before.map((q) => q.id);
    store.getState().moveQuestion(ids, ids[4]!, -4);
    const after = deriveView(store.getState())!.questions;
    expect(after[0]!.id).toBe(ids[4]);
    expect(after.map((q) => q.tier)).toEqual(before.map((q) => q.tier));
  });
  it("keeps an added question visible after reordering", () => {
    const store = ready();
    const ids = deriveView(store.getState())!.questions.map((q) => q.id);
    store.getState().moveQuestion(ids, ids[1]!, -1);
    store.getState().addQuestion("Do you have a logo?");
    const added = deriveView(store.getState())!.questions.find(
      (q) => q.text === "Do you have a logo?",
    );
    expect(added!.tier).not.toBe("later");
  });
  it("says whether a brief value was added or edited", () => {
    const store = ready();
    const fields = () =>
      deriveView(store.getState())!.brief.sections.flatMap((s) => s.fields);
    const gap = fields().find((f) => f.status === "to_be_confirmed")!;
    const known = fields().find((f) => f.status === "confirmed")!;
    store.getState().edit(`b:${gap.id}`, "Two rounds");
    store.getState().edit(`b:${known.id}`, "A new website");
    expect(fields().find((f) => f.id === gap.id)!.mark).toBe("added by you");
    expect(fields().find((f) => f.id === known.id)!.mark).toBe("edited");
  });
});
