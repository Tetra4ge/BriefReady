import { config } from "@briefready/config";
import type { Label, SlotId } from "@briefready/contracts";
import { normalise } from "@briefready/core/text";
import { claimTokens } from "../guard/claims";
import type { VerifiedEvidence, VerifiedFinding } from "./types";

export type ExistingProjectItem = {
  id: string;
  slot: SlotId;
  label: Label;
  summary: string;
  reason: string;
  evidence: VerifiedEvidence[];
};

export type ModelClassification = {
  slot: SlotId;
  kind: "same" | "different" | "change" | "clarification";
};

export type ReconciledItemTransition = {
  rule: "R1" | "R2" | "R3" | "R4" | "R5" | "R6";
  slot: SlotId;
  existingItemId?: string;
  newLabel: Label;
  summary: string;
  reason: string;
  addEvidence: VerifiedEvidence[];
  keepExistingEvidence: boolean;
  note: string;
};

export type RaisedTension = {
  code: "T4";
  slot: SlotId;
  summary: string;
  evidenceA: VerifiedEvidence[];
  evidenceB: VerifiedEvidence[];
};

export type RaisedChangeRequest = {
  slot: SlotId;
  kind: "change" | "addition" | "clarification";
  summary: string;
  evidence: VerifiedEvidence[];
  note: string;
};

export type ReconcileResult = {
  transitions: ReconciledItemTransition[];
  tensions: RaisedTension[];
  changeRequests: RaisedChangeRequest[];
};

function tokensEqual(a: string, b: string): boolean {
  const ta = claimTokens(a);
  const tb = claimTokens(b);
  if (ta.length === 0 && tb.length === 0) {
    return normalise(a).normalised === normalise(b).normalised;
  }
  if (ta.length !== tb.length) return false;
  return ta.every((tok, idx) => tok === tb[idx]);
}

function hasChangeWording(evidence: VerifiedEvidence[]): boolean {
  const combined = normalise(evidence.map((e) => e.quote).join(" ")).normalised;
  return config.multisourceGuard.changeWording.some((phrase) =>
    combined.includes(phrase.toLowerCase()),
  );
}

/**
 * Pure project-level reconciler (guard-multisource-spec.md section 6, R1–R6).
 * Code checks and overrides any LLM classification when tokens or change wording disagree.
 */
export function reconcileProjectItems(input: {
  currentItems: ExistingProjectItem[];
  verifiedFindings: VerifiedFinding[];
  classifications?: ModelClassification[];
  isBriefSigned: boolean;
}): ReconcileResult {
  const transitions: ReconciledItemTransition[] = [];
  const tensions: RaisedTension[] = [];
  const changeRequests: RaisedChangeRequest[] = [];

  const bySlot = new Map<SlotId, ExistingProjectItem>();
  for (const item of input.currentItems) {
    bySlot.set(item.slot, item);
  }

  for (const finding of input.verifiedFindings) {
    const current = bySlot.get(finding.slot);

    // R1: No current item, or current item is Missing
    if (!current || current.label === "missing") {
      transitions.push({
        rule: "R1",
        slot: finding.slot,
        existingItemId: current?.id,
        newLabel: finding.label,
        summary: finding.summary,
        reason: finding.reason,
        addEvidence: finding.evidence,
        keepExistingEvidence: false,
        note: "New evidence for open slot",
      });
      continue;
    }

    // R2: Current Unclear; new finding is Confirmed
    if (current.label === "unclear" && finding.label === "confirmed") {
      transitions.push({
        rule: "R2",
        slot: finding.slot,
        existingItemId: current.id,
        newLabel: "confirmed",
        summary: finding.summary,
        reason: finding.reason,
        addEvidence: finding.evidence,
        keepExistingEvidence: true,
        note: "Confirmed from new source",
      });
      continue;
    }

    // Current is Confirmed
    if (current.label === "confirmed") {
      // R6: New finding is Unclear -> stays Confirmed, attach as context only
      if (finding.label === "unclear") {
        transitions.push({
          rule: "R6",
          slot: finding.slot,
          existingItemId: current.id,
          newLabel: "confirmed",
          summary: current.summary,
          reason: current.reason,
          addEvidence: finding.evidence,
          keepExistingEvidence: true,
          note: "Context mention kept without downgrading",
        });
        continue;
      }

      // Both Confirmed: code compares claim tokens regardless of LLM classification
      const sameValue = tokensEqual(current.summary, finding.summary);
      if (sameValue) {
        // R3: Same value -> stays Confirmed, evidence added
        transitions.push({
          rule: "R3",
          slot: finding.slot,
          existingItemId: current.id,
          newLabel: "confirmed",
          summary: current.summary,
          reason: current.reason,
          addEvidence: finding.evidence,
          keepExistingEvidence: true,
          note: "Confirmed again",
        });
        continue;
      }

      // Different value: R5 requires change wording inside the evidence span
      if (hasChangeWording(finding.evidence)) {
        if (input.isBriefSigned) {
          // R5 (signed): raise change request; item stays at signed value
          changeRequests.push({
            slot: finding.slot,
            kind: "change",
            summary: finding.summary,
            evidence: finding.evidence,
            note: "Change to the signed brief",
          });
        } else {
          // R5 (unsigned): Confirmed with new value, history keeps earlier version
          transitions.push({
            rule: "R5",
            slot: finding.slot,
            existingItemId: current.id,
            newLabel: "confirmed",
            summary: finding.summary,
            reason: finding.reason,
            addEvidence: finding.evidence,
            keepExistingEvidence: false,
            note: "Client changed this",
          });
        }
        continue;
      }

      // R4: Different value with no change wording -> Unclear + T4 tension
      transitions.push({
        rule: "R4",
        slot: finding.slot,
        existingItemId: current.id,
        newLabel: "unclear",
        summary: `${current.summary} (also stated: ${finding.summary})`,
        reason: "Two different values from the client",
        addEvidence: finding.evidence,
        keepExistingEvidence: true,
        note: "Two different values from the client",
      });
      tensions.push({
        code: "T4",
        slot: finding.slot,
        summary: `Conflicting values for ${finding.slot}: "${current.summary}" vs "${finding.summary}"`,
        evidenceA: current.evidence,
        evidenceB: finding.evidence,
      });
      continue;
    }

    // Current Unclear + new Unclear -> attach new evidence
    transitions.push({
      rule: "R1",
      slot: finding.slot,
      existingItemId: current.id,
      newLabel: "unclear",
      summary: finding.summary,
      reason: finding.reason,
      addEvidence: finding.evidence,
      keepExistingEvidence: true,
      note: "Additional unclear evidence",
    });
  }

  return { transitions, tensions, changeRequests };
}
