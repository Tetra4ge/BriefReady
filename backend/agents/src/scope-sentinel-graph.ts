import type { ChangeKind } from "@briefready/contracts/v2";
import {
  checkImpactNote,
  classifyByCode,
  decideChange,
} from "@briefready/core/agreements";
import type { AccountingRecord, createLlmGateway } from "@briefready/llm";
import { z } from "zod";

type Gateway = ReturnType<typeof createLlmGateway>;

export type SentinelInput = {
  signedVersion: number;
  /** The signed values, one per field, from the signed snapshot. */
  signed: { slot: string; label: string; value: string }[];
  /** Verified findings from the new source; `evidenceRef` is passed through untouched. */
  findings: {
    slot: string;
    summary: string;
    quote: string;
    evidenceRef: string;
  }[];
  clientName?: string | null;
  redact?: boolean;
};

export type RaisedChange = {
  slot: string;
  kind: Exclude<ChangeKind, "clarification">;
  evidenceRef: string;
  quote: string;
  proposedValue: string;
  signedValue: string;
  impactNote: string;
};

export type SentinelOutput = {
  raised: RaisedChange[];
  asks: { slot: string; text: string }[];
  clarifications: number;
  degraded: boolean;
  accounting: AccountingRecord[];
};

const KindSchema = {
  type: "object",
  additionalProperties: false,
  required: ["kind"],
  properties: {
    kind: { enum: ["addition", "removal", "change", "clarification"] },
  },
} as const;
const KindResponse = z.object({
  kind: z.enum(["addition", "removal", "change", "clarification"]),
});
const NoteSchema = {
  type: "object",
  additionalProperties: false,
  required: ["note"],
  properties: { note: { type: "string" } },
} as const;
const NoteResponse = z.object({ note: z.string().min(1).max(300) });

/** The note used when the model's is rejected: only the snapshot's value and the client's words. */
const templateNote = (signedLabel: string, signedValue: string) =>
  `Signed ${signedLabel}: ${signedValue}. The client's new message touches this.`;

/**
 * Scope sentinel: for each verified finding on a signed field, the model proposes
 * addition, removal, change or clarification, and the code checks it. A change
 * request is raised only when both agree.
 */
export async function runScopeSentinel(
  input: SentinelInput,
  gateway: Gateway,
): Promise<SentinelOutput> {
  const accounting: AccountingRecord[] = [];
  const out: SentinelOutput = {
    raised: [],
    asks: [],
    clarifications: 0,
    degraded: false,
    accounting,
  };
  const bySlot = new Map(input.signed.map((s) => [s.slot, s]));

  for (const finding of input.findings) {
    const signed = bySlot.get(finding.slot);
    if (!signed) continue;
    const codeKind = classifyByCode(finding.quote, signed);

    const classified = await gateway.callStructured({
      workload: "scope_classify",
      prompt: {
        system:
          "Decide what the client's new message does to the signed brief field. Answer addition, removal, change or clarification. A clarification only repeats or confirms what was signed.",
        user: `Signed ${signed.label}: ${signed.value}\nClient's words: ${finding.quote}`,
        schema: KindSchema,
      },
      schema: KindResponse,
      redact: input.redact,
      clientName: input.clientName,
    });
    accounting.push(...classified.records);
    if (!classified.ok) out.degraded = true;
    // with no model, the code's verdict stands alone
    const modelKind = classified.ok ? classified.data.kind : codeKind;
    const decision = modelKind
      ? decideChange(modelKind, codeKind)
      : ("ask" as const);

    if (decision === "clarification") {
      out.clarifications++;
      continue;
    }
    if (decision === "ask" || !codeKind || codeKind === "clarification") {
      out.asks.push({
        slot: finding.slot,
        text: `The signed ${signed.label} is “${signed.value}”. Did you want to change it?`,
      });
      continue;
    }

    const support = `${signed.label}: ${signed.value}`;
    const written = await gateway.callStructured({
      workload: "scope_classify",
      prompt: {
        system:
          "Write one or two sentences on what this change affects in the signed scope. Use only the signed value and the client's words. Do not add any new numbers, dates or prices. (impact note)",
        user: `Signed ${signed.label}: ${signed.value}\nKind of change: ${codeKind}\nClient's words: ${finding.quote}`,
        schema: NoteSchema,
      },
      schema: NoteResponse,
      redact: input.redact,
      clientName: input.clientName,
    });
    accounting.push(...written.records);
    const note =
      written.ok &&
      checkImpactNote(written.data.note, support, finding.quote) === null
        ? written.data.note
        : templateNote(signed.label, signed.value);

    out.raised.push({
      slot: finding.slot,
      kind: codeKind,
      evidenceRef: finding.evidenceRef,
      quote: finding.quote,
      proposedValue: finding.summary,
      signedValue: signed.value,
      impactNote: note,
    });
  }
  return out;
}
