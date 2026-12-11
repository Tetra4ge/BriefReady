import type { RuleHit, TypeHint } from "@briefready/contracts";
import {
  sentenceAt,
  toOriginalSpan,
  type PreparedText,
} from "@briefready/core/text";
import { matchAmounts } from "./amounts";
import { matchDates } from "./dates";
import { matchLexicon } from "./lexicon";
import { withoutOverlaps } from "./matches";
import { detectProjectTypes } from "./project-type";

export * from "./amounts";
export * from "./dates";

export function runRules(text: PreparedText): {
  ruleHits: RuleHit[];
  typeHints: TypeHint[];
} {
  const { normalised } = text;
  type Found = {
    start: number;
    end: number;
    rest: Omit<RuleHit, "id" | "text" | "span" | "sentenceId">;
  };

  const dates: Found[] = matchDates(normalised).map(({ start, end, kind }) => ({
    start,
    end,
    rest: {
      kind: "date",
      slot: "deadline",
      category: "date",
      severity: kind === "explicit" ? 1 : 2,
      dateKind: kind,
      isVague: kind !== "explicit",
    },
  }));
  const amounts: Found[] = matchAmounts(normalised).map(
    ({ start, end, kind }) => ({
      start,
      end,
      rest: {
        kind: "amount",
        slot: "budget",
        category: "amount",
        severity: 1,
        amountKind: kind,
        isVague: false,
      },
    }),
  );
  const terms: Found[] = matchLexicon(normalised).map(
    ({ start, end, entry }) => ({
      start,
      end,
      rest: {
        kind: "vague_term",
        slot: entry.slot,
        category: entry.category,
        severity: entry.severity,
        isVague: true,
      },
    }),
  );

  const hits = withoutOverlaps([...dates, ...amounts, ...terms]).map(
    ({ start, end, rest }) => {
      const span = toOriginalSpan(text, start, end);
      return {
        id: `rh-${span.start}`,
        text: text.original.slice(span.start, span.end),
        span,
        sentenceId: sentenceAt(text.sentences, span.start).id,
        ...rest,
      };
    },
  );

  // a sentence with a stated amount already answers its vague budget phrase
  const priced = new Set(
    hits.filter((h) => h.kind === "amount").map((h) => h.sentenceId),
  );
  return {
    ruleHits: hits.filter(
      (h) =>
        !(
          h.kind === "vague_term" &&
          h.slot === "budget" &&
          priced.has(h.sentenceId)
        ),
    ),
    typeHints: detectProjectTypes(normalised),
  };
}
