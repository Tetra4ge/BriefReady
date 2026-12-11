import { slot } from "@briefready/core/checklists";
import type {
  GuardReport,
  Item,
  RuleHit,
  SlotId,
  VagueTermRef,
} from "@briefready/contracts";
import { overlaps } from "@briefready/core/text";
import { record } from "./report";

export const MISSING_REASON = "Not mentioned in the request";
export const vagueReason = (term: string) =>
  `«${term}» needs a concrete answer`;

export const itemId = (slotId: SlotId, start?: number) =>
  `${slotId}-${start ?? "missing"}`;

export function missingItem(slotId: SlotId, origin: Item["origin"]): Item {
  const { name, description } = slot(slotId);
  return {
    id: itemId(slotId),
    slot: slotId,
    slotName: name,
    label: "missing",
    originalLabel: "missing",
    summary: description,
    reason: MISSING_REASON,
    evidence: [],
    vagueTerms: [],
    origin,
    guard: { action: "passed", rules: [], note: "" },
    overridden: false,
  };
}

export function addVagueTerm(item: Item, ref: VagueTermRef) {
  if (!item.vagueTerms.some((v) => overlaps(v.span, ref.span)))
    item.vagueTerms.push(ref);
}

export const refOf = (hit: RuleHit): VagueTermRef => ({
  term: hit.text,
  span: hit.span,
  ruleHitId: hit.id,
});

/** Confirmed to Unclear. The guard never moves a label the other way. */
export function downgrade(
  report: GuardReport,
  item: Item,
  rule: "G2" | "G3",
  note: string,
) {
  record(report, rule, "downgraded", item.slot, item.summary, note);
  item.label = item.originalLabel = "unclear";
  item.reason = note;
  item.guard = {
    action: "downgraded",
    rules: [...item.guard.rules, rule],
    note,
  };
}
