import { config } from "@briefready/config";
import type {
  Evidence,
  Item,
  RuleHit,
  SlotId,
  Tension,
} from "@briefready/contracts";
import { amountsIn } from "@briefready/core/rules";
import { splitList, type PreparedText } from "@briefready/core/text";
import { snippet } from "./snippet";

const SCOPE_SLOTS: SlotId[] = [
  "deliverables",
  "features",
  "pages",
  "integrations_data",
];
const SIMPLE = ["simple", "basic", "small", "minimal", "just a"];
const CHEAP = [
  "cheap",
  "low budget",
  "small budget",
  "limited budget",
  "affordable",
  "budget friendly",
  "budget-friendly",
];
const SOON =
  /^(?:tomorrow|day after tomorrow|this week(?:end)?|next week(?:end)?|(?:in|within) (?:a|one|two|2|1) weeks?|(?:in|within) (?:[1-9]|1[0-4]) days?)$/i;

const APPROXIMATOR = new RegExp(
  `^(?:${config.amountPatterns.approximators.join("|")})\\.? `,
  "i",
);

export const listElements = (quote: string) =>
  splitList(quote).map((part) => part.toLowerCase());

function scope(items: Item[]) {
  const elements = new Set<string>();
  let pages = 0;
  let longest: { evidence: Evidence; size: number } | undefined;
  for (const item of items) {
    // Only quotes the model cited as the finding are lists. Sentences that the gap
    // engine attached for a vague word are prose, and would inflate the count.
    if (!SCOPE_SLOTS.includes(item.slot) || item.origin !== "model") continue;
    for (const evidence of item.evidence.slice(0, 1)) {
      const parts = listElements(evidence.quote);
      // a single deliverable names the project, not an item of scope
      if (item.slot === "deliverables" && parts.length < 2) continue;
      let size = 0;
      for (const part of parts) {
        const count = Number(
          /\b(\d+) (?:pages|screens)\b/.exec(part)?.[1] ?? 0,
        );
        if (count) pages = Math.max(pages, count);
        else elements.add(part);
        size += count || 1;
      }
      if (!longest || size > longest.size) longest = { evidence, size };
    }
  }
  return { count: elements.size + pages, longest: longest?.evidence };
}

/** Tension rules T1 to T4. They add cards and questions, and never change a label. */
export function findTensions(
  text: PreparedText,
  items: Item[],
  hits: RuleHit[],
  dismissed: string[] = [],
): { tensions: Tension[]; questions: Record<string, string> } {
  const tensions: Tension[] = [];
  const questions: Record<string, string> = {};
  const live = hits.filter((h) => !dismissed.includes(h.id));
  const { count, longest } = scope(items);

  const add = (
    ruleId: string,
    title: string,
    explanation: string,
    question: string,
    evidence: [Evidence, Evidence],
    slots: SlotId[],
  ) => {
    // two different values can happen once for each slot
    const id = ruleId === "T4" ? `tension-T4-${slots[0]}` : `tension-${ruleId}`;
    if (tensions.some((t) => t.id === id)) return;
    tensions.push({ id, ruleId, title, explanation, evidence, slots });
    questions[id] = question;
  };

  const { simpleScopeCount, largeScopeCount } = config.app.tensions;
  const lower = (h: RuleHit) => h.text.toLowerCase();

  const simple = live.find(
    (h) => h.kind === "vague_term" && SIMPLE.includes(lower(h)),
  );
  if (simple && longest && count >= simpleScopeCount) {
    add(
      "T1",
      "Simple, but many features",
      `The request says "${simple.text}" but lists ${count} items.`,
      `You described it as ${simple.text}, but listed ${count} features. Which are must-haves for launch, and which can wait for a later phase?`,
      [snippet(text, simple), longest],
      ["features"],
    );
  }

  const urgent = live.find(
    (h) =>
      (h.kind === "vague_term" && h.category === "time" && h.severity === 2) ||
      (h.dateKind === "relative" && SOON.test(h.text)),
  );
  if (urgent && longest && count >= largeScopeCount) {
    add(
      "T2",
      "Urgent, but large scope",
      `The request says "${urgent.text}" and lists ${count} items.`,
      `With ${count} items in scope and a "${urgent.text}" timeline, should we launch a smaller first version, and which parts come first?`,
      [snippet(text, urgent), longest],
      ["deadline", "features"],
    );
  }

  const cheap = live.find(
    (h) => h.kind === "vague_term" && CHEAP.includes(lower(h)),
  );
  if (cheap && longest && count >= largeScopeCount) {
    add(
      "T3",
      "Low budget, but large scope",
      `The request says "${cheap.text}" and lists ${count} items.`,
      `To fit a ${cheap.text} budget, which of these ${count} items matter most to you?`,
      [snippet(text, cheap), longest],
      ["budget", "features"],
    );
  }

  const conflicts: [SlotId, { hit: RuleHit; value: string }[]][] = [
    [
      "budget",
      live
        .filter((h) => h.kind === "amount")
        .map((hit) => {
          const [amount] = amountsIn(`budget ${hit.text}`);
          return {
            hit,
            value: `${amount?.currency ?? "INR"} ${amount?.value ?? hit.text}`,
          };
        }),
    ],
    [
      "deadline",
      live
        .filter((h) => h.dateKind === "explicit")
        .map((hit) => ({ hit, value: lower(hit) })),
    ],
    [
      "pages",
      text.sentences.flatMap((sentence) => {
        const match = /(\d+) pages\b/i.exec(sentence.text);
        if (!match) return [];
        const start = sentence.start + match.index;
        const hit = {
          text: match[0],
          span: { start, end: start + match[0].length },
          sentenceId: sentence.id,
        } as RuleHit;
        return [{ hit, value: match[1]! }];
      }),
    ],
  ];
  for (const [slotId, values] of conflicts) {
    const [first] = values;
    const other = values.find(
      (v) =>
        first &&
        v.value !== first.value &&
        v.hit.sentenceId !== first.hit.sentenceId,
    );
    if (first && other) {
      const a = first.hit.text.replace(APPROXIMATOR, "");
      const b = other.hit.text.replace(APPROXIMATOR, "");
      add(
        "T4",
        "Two different values",
        `The request gives both "${a}" and "${b}".`,
        `You mentioned both ${a} and ${b}. Which one should we plan around?`,
        [snippet(text, first.hit), snippet(text, other.hit)],
        [slotId],
      );
    }
  }
  return { tensions, questions };
}
