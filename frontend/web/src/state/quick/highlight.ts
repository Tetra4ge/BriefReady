import type { AnalysisResult, Item, Span } from "@briefready/contracts";
import { runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";

export type Mark = Span &
  (
    | { kind: "evidence"; itemId: string; slotName: string; sentenceId: number }
    | { kind: "vague" | "value" | "dismissed"; note: string }
  );

type Hits = Pick<AnalysisResult, "ruleHits" | "guardReport">;

function hitMarks({ ruleHits, guardReport }: Hits): Mark[] {
  return ruleHits.map((hit) => {
    const dismissal = guardReport.entries.find(
      (e) =>
        e.action === "dismissed" &&
        e.slot === hit.slot &&
        e.proposed === hit.text,
    );
    if (hit.kind !== "vague_term")
      return { ...hit.span, kind: "value", note: `${hit.kind}: ${hit.text}` };
    return dismissal
      ? { ...hit.span, kind: "dismissed", note: dismissal.note }
      : { ...hit.span, kind: "vague", note: `vague term: ${hit.text}` };
  });
}

/** Every span the request pane draws. */
export function buildMarks(result: Hits, items: Item[]): Mark[] {
  const evidence: Mark[] = items.flatMap((item) =>
    item.evidence.map((e) => ({
      ...e.span,
      kind: "evidence" as const,
      itemId: item.id,
      slotName: item.slotName,
      sentenceId: e.sentenceId,
    })),
  );
  return [...evidence, ...hitMarks(result)];
}

/** The wording rules run in the browser while the server is still working. */
export function preview(text: string) {
  const prepared = prepareText(text);
  const { ruleHits } = runRules(prepared);
  return {
    sentences: prepared.sentences,
    marks: hitMarks({
      ruleHits,
      guardReport: { entries: [] } as unknown as AnalysisResult["guardReport"],
    }),
    ruleHits,
  };
}

export function previewCounts(text: string) {
  const { ruleHits } = preview(text);
  const count = (kind: string) =>
    ruleHits.filter((h) => h.kind === kind).length;
  return {
    vague: count("vague_term"),
    dates: count("date"),
    amounts: count("amount"),
  };
}
