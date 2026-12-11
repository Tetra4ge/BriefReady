import { config } from "@briefready/config";
import { slot } from "@briefready/core/checklists";
import { slotLabel } from "@briefready/core/compose/readiness";
import type {
  Item,
  ModelQuestion,
  Question,
  SlotId,
  Tension,
} from "@briefready/contracts";

export type KnownText = Record<string, Pick<Question, "text" | "textSource">>;

const templates = new Map(config.questionTemplates.map((t) => [t.slot, t]));

/** Model wording is used only if it is short, a question, and does not parrot the request. */
export function modelQuestionTexts(
  questions: ModelQuestion[],
  originalText: string,
): KnownText {
  const known: KnownText = {};
  for (const { slot: id, text } of questions) {
    const question = text.trim();
    const quotes = Array.from(
      { length: Math.max(0, question.length - 60) },
      (_, i) => question.slice(i, i + 61),
    );
    if (
      question.length > 160 ||
      !question.endsWith("?") ||
      quotes.some((q) => originalText.includes(q))
    )
      continue;
    known[`q-${id}`] ??= { text: question, textSource: "model" };
  }
  return known;
}

function templateText(
  id: SlotId,
  label: "unclear" | "missing",
  items: Item[],
): string {
  const template = templates.get(id)!;
  if (label === "missing") return template.missing;
  const shortest = (list: string[]) =>
    list.filter((s) => s.length <= 40).sort((a, b) => a.length - b.length)[0];
  const wording =
    shortest(items.flatMap((i) => i.vagueTerms.map((v) => v.term))) ??
    shortest(items.flatMap((i) => i.evidence.map((e) => e.quote)));
  return wording
    ? template.unclear.replace("{wording}", `"${wording}"`)
    : template.missing;
}

type Ranked = Omit<Question, "tier"> & { order: number; position: number };

/** One question per open decision and per tension, most blocking first. */
export function rankQuestions(
  items: Item[],
  activeSlots: SlotId[],
  tensions: Tension[],
  known: KnownText,
): Question[] {
  const candidates: Ranked[] = [];

  for (const id of activeSlots) {
    const label = slotLabel(items, id);
    if (label === "confirmed") continue;
    const open = items.filter(
      (i) => i.slot === id && (i.label === "unclear" || i.label === "missing"),
    );
    const { weight, blocksQuote, order } = slot(id);
    const vague = open.reduce((n, i) => n + i.vagueTerms.length, 0);
    const tense = tensions.some((t) => t.slots.includes(id));
    const questionId = `q-${id}`;
    candidates.push({
      id: questionId,
      slot: id,
      itemIds: open.map((i) => i.id),
      text: known[questionId]?.text ?? templateText(id, label, open),
      textSource: known[questionId]?.textSource ?? "template",
      why: templates.get(id)!.why,
      score:
        weight + (blocksQuote ? 2 : 0) + Math.min(2, vague) + (tense ? 1 : 0),
      order,
      position: Math.min(
        ...open.flatMap((i) => i.evidence.map((e) => e.span.start)),
        Infinity,
      ),
    });
  }

  for (const tension of tensions) {
    const questionId = `q-${tension.id}`;
    const slots = tension.slots.map(slot);
    candidates.push({
      id: questionId,
      tensionId: tension.id,
      itemIds: items
        .filter(
          (i) => tension.slots.includes(i.slot) && i.label !== "assumption",
        )
        .map((i) => i.id),
      text: known[questionId]?.text ?? tension.explanation,
      textSource: "template",
      why: tension.title,
      score: Math.max(...slots.map((s) => s.weight)) + 1,
      order: Math.min(...slots.map((s) => s.order)),
      position: tension.evidence[0]?.span.start ?? 0,
    });
  }

  const { askFirst, next } = config.app.questions;
  return (
    candidates
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.order - b.order ||
          a.position - b.position ||
          a.id.localeCompare(b.id),
      )
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- sort keys are dropped
      .map(({ order: _order, position: _position, ...q }, i) => ({
        ...q,
        tier:
          i < askFirst ? "ask_first" : i < askFirst + next ? "next" : "later",
      }))
  );
}
