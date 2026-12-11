import { resolveChecklist, slot } from "@briefready/core/checklists";
import type { Item, RuleHit } from "@briefready/contracts";
import {
  addVagueTerm,
  downgrade,
  itemId,
  missingItem,
  refOf,
  vagueReason,
} from "@briefready/core/guard/items";
import { record } from "@briefready/core/guard/report";
import type { Guarded } from "@briefready/core/guard/runner";
import { overlaps, type PreparedText } from "@briefready/core/text";
import { snippet } from "./snippet";

/** G3 coverage (no vague word goes unexplained) and G5 (no decision goes unlisted). */
export function fillGaps(
  text: PreparedText,
  guarded: Guarded,
  hits: RuleHit[],
): Guarded {
  const items: Item[] = structuredClone(guarded.items);
  const report = structuredClone(guarded.report);
  const extra = new Set(guarded.activeSlots);

  for (const hit of hits) {
    if (!hit.isVague || guarded.dismissed.includes(hit.id)) continue;
    extra.add(hit.slot);
    const stated = items.filter(
      (i) => i.slot === hit.slot && i.evidence.length,
    );
    const covering = stated.find((i) =>
      i.evidence.some((e) => overlaps(e.span, hit.span)),
    );
    const target = covering ?? stated[0];

    if (target) {
      addVagueTerm(target, refOf(hit));
      if (!covering) target.evidence.push(snippet(text, hit));
      if (target.label === "confirmed")
        downgrade(report, target, "G3", vagueReason(hit.text));
      continue;
    }

    const evidence = snippet(text, hit);
    const note = `Vague wording found by the rules: «${hit.text}»`;
    const summary = `Client wrote «${hit.text}»`;
    const modelMissing = items.findIndex((i) => i.slot === hit.slot);
    if (modelMissing >= 0) items.splice(modelMissing, 1);
    items.push({
      ...missingItem(hit.slot, "rule"),
      id: itemId(hit.slot, evidence.span.start),
      label: "unclear",
      originalLabel: "unclear",
      summary,
      reason: vagueReason(hit.text),
      evidence: [evidence],
      vagueTerms: [refOf(hit)],
      guard: { action: "added", rules: ["G3"], note },
    });
    record(report, "G3", "added", hit.slot, summary, note);
  }

  // A stated amount or date is never reported as Missing, even if the model skipped it.
  for (const hit of hits) {
    if (hit.isVague || guarded.dismissed.includes(hit.id)) continue;
    extra.add(hit.slot);
    if (items.some((i) => i.slot === hit.slot && i.evidence.length)) continue;

    const evidence = snippet(text, hit);
    const reason = "Found by the wording rules; please check it";
    const summary = `Client wrote «${hit.text}»`;
    const modelMissing = items.findIndex((i) => i.slot === hit.slot);
    if (modelMissing >= 0) items.splice(modelMissing, 1);
    items.push({
      ...missingItem(hit.slot, "rule"),
      id: itemId(hit.slot, evidence.span.start),
      label: "unclear",
      originalLabel: "unclear",
      summary,
      reason,
      evidence: [evidence],
      guard: { action: "added", rules: ["G3"], note: reason },
    });
    record(report, "G3", "added", hit.slot, summary, reason);
  }

  const activeSlots = resolveChecklist(
    guarded.projectTypes.map((t) => t.type),
    [...extra].filter((id) => id !== "project_type"),
  );
  for (const id of activeSlots) {
    if (items.some((i) => i.slot === id)) continue;
    const item = missingItem(id, "checklist");
    item.guard = { action: "added", rules: ["G5"], note: item.reason };
    items.push(item);
    record(report, "G5", "added", id, "", item.reason);
  }

  const position = (i: Item) => i.evidence[0]?.span.start ?? 0;
  items.sort(
    (a, b) =>
      slot(a.slot).order - slot(b.slot).order || position(a) - position(b),
  );
  return { ...guarded, items, activeSlots, report };
}
