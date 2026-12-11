import type {
  GuardAction,
  GuardEntry,
  GuardReport,
  GuardRule,
  SlotId,
} from "@briefready/contracts";

export function emptyReport(): GuardReport {
  return {
    quotesChecked: 0,
    exact: 0,
    repaired: 0,
    downgraded: 0,
    removed: 0,
    addedMissing: 0,
    addedFromRules: 0,
    dismissedHits: 0,
    entries: [],
  };
}

/** Adds one entry and keeps the matching counter in step. */
export function record(
  report: GuardReport,
  rule: GuardRule,
  action: GuardAction,
  slot: GuardEntry["slot"] | SlotId,
  proposed: string,
  note: string,
) {
  report.entries.push({ rule, action, slot, proposed, note });
  if (action === "repaired") report.repaired++;
  if (action === "downgraded") report.downgraded++;
  if (action === "removed") report.removed++;
  if (action === "dismissed") report.dismissedHits++;
  if (action === "added")
    report[rule === "G5" ? "addedMissing" : "addedFromRules"]++;
}
