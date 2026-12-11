import { describe, expect, it } from "vitest";
import { config } from "@briefready/config";
import type { Item } from "@briefready/contracts";
import {
  composeBrief,
  composeChecklist,
  readiness,
} from "@briefready/core/compose";
import { briefText, questionsText } from "@briefready/core/export";
import { analyze } from "@briefready/core/pipeline/analyze";
import { rankQuestions } from "@briefready/core/questions";
import { item, review } from "@briefready/testing/guard";

const example = (id: string) => config.examples.find((e) => e.id === id)!.text;
const run = (id: string) => analyze({ text: example(id) }, { provider: null });
const rank = (r: ReturnType<typeof review>, known = {}) =>
  rankQuestions(r.items, r.activeSlots, r.tensions, known);

describe("question ranker", () => {
  it("QN-01/02 ranks ex-vague with the most blocking gaps first", async () => {
    const { questions } = await run("ex-vague");
    expect(questions.slice(0, 3).map((q) => q.slot)).toEqual([
      "deliverables",
      "deadline",
      "budget",
    ]);
    expect(questions.map((q) => q.tier).slice(0, 8)).toEqual([
      "ask_first",
      "ask_first",
      "ask_first",
      "next",
      "next",
      "next",
      "next",
      "later",
    ]);
    expect((await run("ex-vague")).questions).toEqual(questions);
  });
  it("QN-04 fills {wording} with the shortest vague phrase", () => {
    const q = rank(review("Make it modern and nothing too fancy.", [])).find(
      (x) => x.slot === "style",
    )!;
    expect(q.text).toBe(
      'You said "modern". Could you share two or three examples of the look you like?',
    );
    expect(q.why).toBe("Avoids rework");
  });
  it("QN-05 asks nothing about a Confirmed slot", () => {
    const r = review("We need a blog.", [item("features", "a blog")]);
    expect(rank(r).some((q) => q.slot === "features")).toBe(false);
  });
  it("QN-06 adds a tension question and lifts its slot", () => {
    const r = review("Budget is 40k. Maybe up to 60k.", []);
    const questions = rankQuestions(r.items, r.activeSlots, r.tensions, {
      "q-tension-T4-budget": { text: "Which budget?", textSource: "template" },
    });
    const tension = questions.find((q) => q.id === "q-tension-T4-budget")!;
    expect(tension).toMatchObject({
      text: "Which budget?",
      tensionId: "tension-T4-budget",
      score: 9,
    });
    const plain = rankQuestions(r.items, r.activeSlots, [], {});
    const score = (list: typeof plain) =>
      list.find((q) => q.id === "q-budget")!.score;
    expect(score(questions)).toBe(score(plain) + 1);
  });
  it("QN-03 uses a model question only if it is short, a question, and not a long quote", async () => {
    const text =
      "We would like a really lovely website for our family bakery in the old town centre.";
    const ask = async (question: string) => {
      const output = {
        projectTypes: [],
        items: [],
        dismissedHits: [],
        questions: [{ slot: "budget", text: question }],
      };
      const provider = {
        name: "m",
        generate: async () => JSON.stringify(output),
      };
      return (await analyze({ text }, { provider })).questions.find(
        (q) => q.slot === "budget",
      )!;
    };
    expect((await ask("What can you spend?")).textSource).toBe("model");
    expect((await ask("What can you spend")).textSource).toBe("template");
    expect((await ask(`${"x".repeat(160)}?`)).textSource).toBe("template");
    expect((await ask(`${text.slice(0, 62)}?`)).textSource).toBe("template");
  });
});

const make = (
  slot: string,
  label: Item["label"],
  summary: string,
  quote = "",
): Item => {
  const base = review("placeholder text here", []).items[0]!;
  return {
    ...base,
    id: `${slot}-${label}-${summary}`,
    slot: slot as Item["slot"],
    slotName: config.slots.find((x) => x.id === slot)!.name,
    label,
    summary,
    evidence: quote
      ? [
          {
            source: "request",
            quote,
            span: { start: 0, end: quote.length },
            sentenceId: 1,
            repaired: false,
          },
        ]
      : [],
  };
};

describe("composers", () => {
  const slots = ["deliverables", "features", "deadline", "budget"] as const;
  const fields = (items: Item[]) =>
    composeBrief(items, [...slots], [], []).sections.flatMap((s) => s.fields);

  it("BR-01 (rule G6) builds nothing from unclear, missing or assumed items", () => {
    const items = [
      make("deliverables", "unclear", "A site?", "a site"),
      make("features", "missing", "x"),
      make("budget", "assumption", "50k"),
    ];
    const brief = composeBrief(items, [...slots], [], []);
    expect(brief.title).toBe("Project brief");
    for (const f of brief.sections.flatMap((s) => s.fields)) {
      expect(f).toMatchObject({
        status: "to_be_confirmed",
        value: "To be confirmed",
        sourceItemIds: [],
      });
    }
    expect(brief.assumptions).toEqual(["Budget: 50k"]);
    expect(composeChecklist(items)).toEqual([]);
  });
  it("BR-02/03/04 joins confirmed values, keeps client wording, lists what is not covered", () => {
    const items = [
      make("features", "confirmed", "A blog", "a blog"),
      make("features", "confirmed", "A shop", "a shop"),
      make("deadline", "unclear", "Soon", "very soon"),
    ];
    const [features, deadline] = [fields(items)[1]!, fields(items)[2]!];
    expect(features).toMatchObject({
      value: "A blog; A shop",
      status: "confirmed",
    });
    expect(features.sourceItemIds).toHaveLength(2);
    expect(deadline.clientWording).toBe("very soon");
    expect(composeBrief(items, [...slots], [], []).notCovered).toEqual([
      "deliverables",
      "budget",
    ]);
  });
  it("CL-01 splits a confirmed list into one entry each", () => {
    const entries = composeChecklist([
      make(
        "deliverables",
        "confirmed",
        "Design set",
        "logo, business cards and five Instagram post templates",
      ),
    ]);
    expect(entries.map((e) => e.text)).toEqual([
      "Deliver: logo",
      "Deliver: business cards",
      "Deliver: five Instagram post templates",
    ]);
    expect(new Set(entries.map((e) => e.id)).size).toBe(3);
  });
  it("RD-01 counts assumptions as nothing", () => {
    expect(
      readiness([make("budget", "assumption", "50k")], ["budget"]),
    ).toMatchObject({ confirmed: 0, missing: 1 });
  });
});

describe("copy formats", () => {
  it.each(["ex-bakery", "ex-architect"])(
    "EX-01..04 snapshots for %s",
    async (id) => {
      const r = await run(id);
      for (const format of [
        "plain",
        "markdown",
        "whatsapp",
        "email",
      ] as const) {
        expect(questionsText(r.questions, format)).toMatchSnapshot(format);
      }
      expect(briefText(r.brief, "plain")).toMatchSnapshot("brief-plain");
      expect(briefText(r.brief, "markdown")).toMatchSnapshot("brief-markdown");
    },
  );
  it("leaves Later questions out unless asked", async () => {
    const { questions } = await run("ex-vague");
    expect(questionsText(questions, "plain").match(/^\d+\. /gm)).toHaveLength(
      7,
    );
    expect(
      questionsText(questions, "plain", true).match(/^\d+\. /gm),
    ).toHaveLength(questions.length);
  });
  it("EX-05 trims a long WhatsApp message and says so", async () => {
    const { questions } = await run("ex-vague");
    const long = questions.map((q) => ({
      ...q,
      text: `${"word ".repeat(30)}?`,
    }));
    const message = questionsText(long, "whatsapp", true);
    expect(message.match(/^\d+\. /gm)).toHaveLength(7);
    expect(message).toContain("more questions");
  });
  it("shows standard terms apart from the client's facts", async () => {
    const r = await analyze(
      { text: example("ex-vague"), standardTerms: ["2 revision rounds"] },
      { provider: null },
    );
    expect(r.brief.standardTerms).toEqual(["2 revision rounds"]);
    expect(briefText(r.brief, "plain")).toContain(
      "YOUR STANDARD TERMS (NOT FROM THE CLIENT)\n- 2 revision rounds",
    );
    expect(
      r.brief.sections
        .flatMap((s) => s.fields)
        .find((f) => f.id === "revisions")!.status,
    ).toBe("to_be_confirmed");
  });
});
