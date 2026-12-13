import type { ChangeKind } from "@briefready/contracts/v2";

/** What an accepted change request does to the item it is about. */
export function applyChange(
  kind: Exclude<ChangeKind, "clarification">,
  signedSummary: string,
  proposedSummary: string,
): { summary: string; hidden: boolean } {
  if (kind === "change") return { summary: proposedSummary, hidden: false };
  if (kind === "removal") return { summary: signedSummary, hidden: true };
  const has = signedSummary
    .toLowerCase()
    .includes(proposedSummary.toLowerCase());
  return {
    summary: has ? signedSummary : `${signedSummary}; ${proposedSummary}`,
    hidden: false,
  };
}
