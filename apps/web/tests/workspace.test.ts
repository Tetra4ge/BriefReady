import { describe, expect, it } from "vitest";
import { analyze } from "@briefready/core/pipeline/analyze";
import { buildSegments } from "@briefready/core/text/segments";
import { deriveView } from "@/state/quick/view";
import { loadTerms, saveTerms } from "@/state/quick/standard-terms";
import { createWorkspaceStore } from "@/state/quick/workspace-store";

const TEXT =
  "Need a website for my business. Make it look good and professional. Want it quickly and cheap.";
const ready = async () => {
  const store = createWorkspaceStore();
  store.getState().start(TEXT);
  store.getState().receive(await analyze({ text: TEXT }, { provider: null }));
  return store;
};

describe("highlight segments", () => {
  const spans = [
    { id: "a", start: 0, end: 10 },
    { id: "b", start: 4, end: 7 },
    { id: "c", start: 8, end: 14 },
  ];
  it("splits at every boundary, so nested and overlapping spans are all known", () => {
    const segments = buildSegments("Hello 🎂 shop!", spans);
    expect(
      segments.map((s) => [s.text, s.spans.map((x) => x.id).join("")]),
    ).toEqual([
      ["Hell", "a"],
      ["o 🎂".slice(0, 3), "ab"],
      [" Hello 🎂 shop!".slice(8, 9), "a"],
      ["Hello 🎂 shop!".slice(8, 10), "ac"],
      ["Hello 🎂 shop!".slice(10), "c"],
    ]);
    expect(segments.map((s) => s.text).join("")).toBe("Hello 🎂 shop!");
  });
  it("also splits at extra boundaries such as sentence starts", () => {
    expect(buildSegments("One. Two.", [], [5]).map((s) => s.text)).toEqual([
      "One. ",
      "Two.",
    ]);
  });
});

describe("workspace store", () => {
  it("ST-01 applies an override and takes it back", async () => {
    const store = await ready();
    const before = deriveView(store.getState())!;
    const budget = before.items.find((i) => i.slot === "budget")!;
    store.getState().override(budget.id, "confirmed");
    let view = deriveView(store.getState())!;
    expect(view.items.find((i) => i.id === budget.id)).toMatchObject({
      label: "confirmed",
      originalLabel: "unclear",
      overridden: true,
    });
    expect(view.readiness.confirmed).toBe(before.readiness.confirmed + 1);
    expect(view.questions.some((q) => q.slot === "budget")).toBe(false);
    expect(
      view.brief.sections
        .flatMap((s) => s.fields)
        .find((f) => f.id === "budget")!.status,
    ).toBe("confirmed");
    expect(store.getState().dirty).toBe(true);
    expect(store.getState().result!.guardReport).toEqual(view.guardReport);

    store.getState().override(budget.id, null);
    view = deriveView(store.getState())!;
    expect(view.items.find((i) => i.id === budget.id)).toMatchObject({
      label: "unclear",
      overridden: false,
    });
  });
  it("ST-02 adds and removes an assumption without raising readiness", async () => {
    const store = await ready();
    const before = deriveView(store.getState())!.readiness;
    store.getState().addAssumption("revisions", "2 rounds");
    const view = deriveView(store.getState())!;
    const added = view.items.find((i) => i.label === "assumption")!;
    expect(added).toMatchObject({
      slot: "revisions",
      origin: "user",
      summary: "2 rounds",
      evidence: [],
    });
    expect(view.readiness).toEqual(before);
    expect(view.brief.assumptions).toEqual(["Revision rounds: 2 rounds"]);
    store.getState().removeAssumption(added.id);
    expect(
      deriveView(store.getState())!.items.some((i) => i.label === "assumption"),
    ).toBe(false);
  });
  it("ST-03 keeps edits, order, deletions and additions until a new request", async () => {
    const store = await ready();
    const ids = () => deriveView(store.getState())!.questions.map((q) => q.id);
    const [first, second, third] = ids();
    store.getState().edit(`q:${first}`, "My own wording?");
    store.getState().moveQuestion(ids(), second!, -1);
    expect(ids().slice(0, 2)).toEqual([second, first]);
    expect(deriveView(store.getState())!.questions[1]!.text).toBe(
      "My own wording?",
    );
    store.getState().deleteQuestion(third!);
    expect(ids()).not.toContain(third);
    store.getState().restoreQuestion(third!);
    expect(ids()).toContain(third);
    store.getState().addQuestion("Anything else?");
    const visible = deriveView(store.getState())!.questions.filter(
      (q) => q.tier !== "later",
    );
    expect(visible.at(-1)!.text).toBe("Anything else?");
    store.getState().reset();
    expect(store.getState()).toMatchObject({
      result: null,
      edits: {},
      dirty: false,
      status: "idle",
    });
  });
  it("ST-04 hides standard terms when storage fails", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadTerms(broken)).toBeNull();
    expect(saveTerms(["a"], broken)).toBe(false);
    const memory = new Map<string, string>();
    const storage = {
      getItem: (k: string) => memory.get(k) ?? null,
      setItem: (k: string, v: string) => void memory.set(k, v),
    };
    expect(loadTerms(storage)).toEqual([]);
    saveTerms(
      ["  2 rounds  ", "", "x".repeat(200), ...Array(12).fill("t")],
      storage,
    );
    expect(loadTerms(storage)).toHaveLength(10);
    expect(loadTerms(storage)![0]).toBe("2 rounds");
    expect(loadTerms(storage)![1]).toHaveLength(120);
  });
});

describe("assumption editing", () => {
  it("changes an assumption in place", () => {
    const store = createWorkspaceStore();
    store.getState().addAssumption("revisions", "2 rounds");
    store.getState().addAssumption("budget", "About 20k");
    const [first] = store.getState().assumptions;
    store.getState().updateAssumption(first!.id, "revisions", "3 rounds");
    expect(store.getState().assumptions.map((a) => a.text)).toEqual([
      "3 rounds",
      "About 20k",
    ]);
  });
});
