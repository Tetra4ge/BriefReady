import type { AnalysisOutput, SentinelOutput } from "@briefready/agents";
import type { GuardSourceContext } from "@briefready/core/guard-v2";
import type { BriefSnapshot } from "@briefready/core/agreements";
import {
  briefs,
  changeRequests,
  items,
  type Cause,
  type Tx,
} from "@briefready/db";

export type SignedFields = {
  version: number;
  fields: { slot: string; label: string; value: string }[];
};

/** The latest signed version's confirmed fields, or nothing when the brief was never signed. */
export async function loadSignedFields(
  tx: Tx,
  projectId: string,
): Promise<SignedFields | null> {
  const signed = await briefs.latestSigned(tx, projectId);
  if (!signed) return null;
  const snapshot = (
    typeof signed.snapshot === "string"
      ? JSON.parse(signed.snapshot)
      : signed.snapshot
  ) as BriefSnapshot;
  return {
    version: signed.number,
    fields: snapshot.brief.sections.flatMap((s) =>
      s.fields
        .filter((f) => f.status === "confirmed")
        .map((f) => ({ slot: f.id, label: f.label, value: f.value })),
    ),
  };
}

/**
 * While a brief is signed, the analysis may add evidence to a signed value (R3, R6)
 * but may not move it: R4 and R5 results and tensions on signed fields are dropped,
 * because the scope sentinel turns them into change requests instead.
 */
export function holdSignedSlots(
  output: AnalysisOutput,
  signedSlots: Set<string>,
): AnalysisOutput {
  return {
    ...output,
    transitions: output.transitions.filter(
      (t) => !(signedSlots.has(t.slot) && (t.rule === "R4" || t.rule === "R5")),
    ),
    tensions: output.tensions.filter((t) => !signedSlots.has(t.slot)),
  };
}

/** The client's whole message around each verified finding: the sentinel reads words, not spans. */
export function sentinelFindings(
  output: AnalysisOutput,
  sources: GuardSourceContext[],
) {
  const segments = new Map(
    sources.flatMap((s) => s.segments.map((g) => [g.id, g.text] as const)),
  );
  return output.verifiedFindings.flatMap((f, index) => {
    const first = f.evidence[0];
    if (!first) return [];
    return [
      {
        slot: f.slot,
        summary: f.summary,
        quote: segments.get(first.segmentId) ?? first.quote,
        evidenceRef: String(index),
      },
    ];
  });
}

/** Keeps each proposed value beside the signed one, with its evidence, and raises the requests. */
export async function persistSentinel(
  tx: Tx,
  cause: Cause,
  scope: { workspaceId: string; projectId: string },
  signedVersion: number,
  result: SentinelOutput,
  output: AnalysisOutput,
) {
  const current = new Map(
    (await items.list(tx, scope.projectId)).map((i) => [i.slot, i]),
  );
  for (const raised of result.raised) {
    const item = current.get(raised.slot);
    const finding = output.verifiedFindings[Number(raised.evidenceRef)];
    if (!item || !finding) continue;
    const held = await items.addHeldVersion(tx, cause, scope, item.id, {
      label: "confirmed",
      summary: raised.proposedValue.slice(0, 300),
      reason: `Proposed after version ${signedVersion} was signed`,
      origin: "model",
      evidence: finding.evidence.map((e) => ({
        segmentId: e.segmentId,
        start: e.startInSegment,
        end: e.endInSegment,
        quote: e.quote,
        matchMethod: e.matchMethod,
      })),
    });
    await changeRequests.raise(tx, cause, scope, {
      againstVersion: signedVersion,
      kind: raised.kind,
      slot: raised.slot,
      evidenceId: held.evidenceIds[0]!,
      signedValue: raised.signedValue,
      impactNote: raised.impactNote,
    });
  }
}
