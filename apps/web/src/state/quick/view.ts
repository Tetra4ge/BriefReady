import { slot } from "@briefready/core/checklists";
import {
  composeBrief,
  composeChecklist,
  readiness,
} from "@briefready/core/compose";
import type { Item, Question } from "@briefready/contracts";
import { rankQuestions, type KnownText } from "@briefready/core/questions";
import type { WorkspaceState } from "./workspace-store";

type Inputs = Pick<
  WorkspaceState,
  | "result"
  | "overrides"
  | "assumptions"
  | "edits"
  | "questionOrder"
  | "deletedQuestions"
  | "addedQuestions"
>;

/** Everything the screen shows: the server result with the user's changes on top. Never mutates it. */
export function deriveView(state: Inputs) {
  const { result, overrides, edits } = state;
  if (!result) return null;

  const items: Item[] = result.items.map((item) => {
    const label = overrides[item.id];
    return label && label !== item.label
      ? { ...item, label, overridden: true }
      : item;
  });
  for (const a of state.assumptions) {
    items.push({
      id: a.id,
      slot: a.slot,
      slotName: slot(a.slot).name,
      label: "assumption",
      originalLabel: "assumption",
      summary: a.text,
      reason: "Your assumption, not from the client",
      evidence: [],
      vagueTerms: [],
      origin: "user",
      guard: { action: "passed", rules: [], note: "" },
      overridden: false,
    });
  }

  // keep the server's wording for questions whose items have not changed label
  const known: KnownText = {};
  for (const q of result.questions) {
    if (!q.itemIds.some((id) => overrides[id]))
      known[q.id] = { text: q.text, textSource: q.textSource };
  }
  const ranked = rankQuestions(
    items,
    result.activeSlots,
    result.tensions,
    known,
  );
  const added: Question[] = state.addedQuestions.map((q) => ({
    ...q,
    itemIds: [],
    score: 0,
    tier: "next",
    why: "Added by you",
    textSource: "template",
  }));

  const listed = [
    ...ranked.filter((q) => q.tier !== "later"),
    ...added,
    ...ranked.filter((q) => q.tier === "later"),
  ].filter((q) => !state.deletedQuestions.includes(q.id));

  // Moved questions trade places among themselves; tiers belong to the places,
  // so each tier header stays in one block.
  const position = new Map(state.questionOrder.map((id, i) => [id, i]));
  const moved = listed
    .filter((q) => position.has(q.id))
    .sort((a, b) => position.get(a.id)! - position.get(b.id)!);
  const questions = listed.map((place) => {
    const q = position.has(place.id) ? moved.shift()! : place;
    return { ...q, tier: place.tier, text: edits[`q:${q.id}`] ?? q.text };
  });

  const composed = composeBrief(
    items,
    result.activeSlots,
    result.projectTypes,
    result.standardTerms,
  );
  const brief = {
    ...composed,
    sections: composed.sections.map((s) => ({
      ...s,
      fields: s.fields.map((f) => {
        const own = edits[`b:${f.id}`];
        if (own === undefined) return { ...f, mark: undefined };
        const mark =
          f.status === "confirmed"
            ? ("edited" as const)
            : ("added by you" as const);
        return {
          ...f,
          value: own,
          status: "confirmed" as const,
          sourceItemIds: [] as string[],
          mark,
        };
      }),
    })),
  };
  const checklist = composeChecklist(items).map((e) => ({
    ...e,
    text: edits[`c:${e.id}`] ?? e.text,
  }));

  return {
    items,
    questions,
    brief,
    checklist,
    readiness: readiness(items, result.activeSlots),
    guardReport: result.guardReport,
  };
}

export type View = NonNullable<ReturnType<typeof deriveView>>;
