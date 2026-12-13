import { checkNoNewFigures, type Estimate } from "@briefready/core/memory";
import type { createLlmGateway } from "@briefready/llm";
import { z } from "zod";

type Gateway = ReturnType<typeof createLlmGateway>;

export type ProposalInput = {
  projectTitle: string;
  clientName?: string | null;
  /** Confirmed items only. */
  items: { id: string; slot: string; summary: string }[];
  notCovered: string[];
  standardTerms: string[];
  estimate: Estimate;
  redact?: boolean;
};

export type Phase = { title: string; itemIds: string[] };

export type ProposalDraft = {
  understanding: string;
  understandingSource: "model" | "template";
  phases: Phase[];
  notIncluded: string[];
  timeline: string;
  estimate: Estimate;
  terms: string[];
  /** The whole draft as plain text, for the approval and the export. */
  text: string;
  degraded: boolean;
};

const PHASE_OF: Record<string, string> = {
  project_type: "Foundation",
  goal: "Foundation",
  deliverables: "Foundation",
  platforms: "Foundation",
  deadline: "Launch",
  budget: "Launch",
  maintenance: "Launch",
};
const ORDER = ["Foundation", "Build", "Launch"];

/** The phases when no model is used (or its plan fails the checks). */
function planByCode(items: ProposalInput["items"]): Phase[] {
  return ORDER.map((title) => ({
    title,
    itemIds: items
      .filter((i) => (PHASE_OF[i.slot] ?? "Build") === title)
      .map((i) => i.id),
  })).filter((p) => p.itemIds.length);
}

/** Keeps only real, unrepeated confirmed items, and appends anything the model left out. */
function checkPlan(
  plan: Phase[],
  items: ProposalInput["items"],
): Phase[] | null {
  const known = new Set(items.map((i) => i.id));
  const seen = new Set<string>();
  const phases = plan
    .map((p) => ({
      title: p.title.trim().slice(0, 60) || "Phase",
      itemIds: p.itemIds.filter(
        (id) => known.has(id) && !seen.has(id) && seen.add(id),
      ),
    }))
    .filter((p) => p.itemIds.length);
  if (!phases.length) return null;
  const left = items.filter((i) => !seen.has(i.id)).map((i) => i.id);
  if (left.length) phases[phases.length - 1]!.itemIds.push(...left);
  return phases;
}

const PlanSchema = {
  type: "object",
  additionalProperties: false,
  required: ["phases"],
  properties: {
    phases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "itemIds"],
        properties: {
          title: { type: "string" },
          itemIds: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;
const PlanResponse = z.object({
  phases: z.array(
    z.object({ title: z.string(), itemIds: z.array(z.string()) }),
  ),
});
const WriteSchema = {
  type: "object",
  additionalProperties: false,
  required: ["understanding"],
  properties: { understanding: { type: "string" } },
} as const;
const WriteResponse = z.object({ understanding: z.string().min(1).max(900) });

const facts = (items: ProposalInput["items"]) =>
  items.map((i) => `- ${i.slot.replaceAll("_", " ")}: ${i.summary}`).join("\n");

function templateUnderstanding(input: ProposalInput): string {
  const name = input.clientName ? `${input.clientName}'s` : "the client's";
  const goal = input.items.find((i) => i.slot === "goal")?.summary;
  return `This proposal covers ${name} ${input.projectTitle}${goal ? `: ${goal}` : ""}. It lists only what has been confirmed so far.`;
}

export const timelineText = (items: ProposalInput["items"]) =>
  items.find((i) => i.slot === "deadline")?.summary ??
  "No deadline has been confirmed.";

function estimateText(estimate: Estimate): string {
  if (estimate.kind === "none") return estimate.reason;
  const used = estimate.basis
    .map((b) => `${b.title} (${b.hours} hours)`)
    .join(", ");
  return `About ${estimate.medianHours} hours (range ${estimate.minHours} to ${estimate.maxHours} hours), based on ${estimate.basis.length} similar past projects: ${used}.`;
}

function render(
  d: Omit<ProposalDraft, "text">,
  items: ProposalInput["items"],
): string {
  const byId = new Map(items.map((i) => [i.id, i]));
  return [
    "Understanding",
    d.understanding,
    "",
    "Scope by phase",
    ...d.phases.flatMap((p, n) => [
      `Phase ${n + 1}: ${p.title}`,
      ...p.itemIds.map((id) => {
        const item = byId.get(id)!;
        return `- ${item.slot.replaceAll("_", " ")}: ${item.summary}`;
      }),
    ]),
    "",
    "Not included until confirmed",
    ...(d.notIncluded.length
      ? d.notIncluded.map((s) => `- ${s.replaceAll("_", " ")}`)
      : ["- Nothing outstanding."]),
    "",
    "Timeline",
    d.timeline,
    "",
    "Estimate",
    estimateText(d.estimate),
    "",
    "Terms",
    ...(d.terms.length ? d.terms.map((t) => `- ${t}`) : ["- None set."]),
  ].join("\n");
}

/**
 * The proposal drafter. The model may only group confirmed items into phases
 * and write the opening paragraph; everything else is built from facts, and
 * the estimate comes from code. It always needs approval before sending.
 */
export async function draftProposal(
  input: ProposalInput,
  gateway: Gateway | null,
): Promise<ProposalDraft> {
  let degraded = gateway === null;
  let phases = planByCode(input.items);

  if (gateway && input.items.length) {
    const planned = await gateway.callStructured({
      workload: "proposal",
      prompt: {
        system:
          "Group these confirmed project items into at most four delivery phases, in order. Use only the item ids given, each at most once. Answer with phases.",
        user: input.items
          .map((i) => `${i.id}: ${i.slot} = ${i.summary}`)
          .join("\n"),
        schema: PlanSchema,
      },
      schema: PlanResponse,
      redact: input.redact,
      clientName: input.clientName,
    });
    const checked = planned.ok
      ? checkPlan(planned.data.phases, input.items)
      : null;
    if (checked) phases = checked;
    else degraded = true;
  }

  const allowed = [
    ...input.items.map((i) => i.summary),
    ...input.standardTerms,
    input.projectTitle,
    estimateText(input.estimate),
  ];
  let understanding = templateUnderstanding(input);
  let understandingSource: ProposalDraft["understandingSource"] = "template";
  if (gateway && input.items.length) {
    for (
      let attempt = 0;
      attempt < 2 && understandingSource === "template";
      attempt++
    ) {
      const written = await gateway.callStructured({
        workload: "proposal",
        prompt: {
          system:
            "Write one short paragraph that tells the client what you understood they want. Use only the facts given. Do not add any number, date or price that is not in the facts.",
          user: `Project: ${input.projectTitle}\nFacts:\n${facts(input.items)}`,
          schema: WriteSchema,
        },
        schema: WriteResponse,
        redact: input.redact,
        clientName: input.clientName,
      });
      if (!written.ok) {
        degraded = true;
        break;
      }
      if (checkNoNewFigures(written.data.understanding, allowed).length === 0) {
        understanding = written.data.understanding;
        understandingSource = "model";
      }
    }
    if (understandingSource === "template") degraded = true;
  }

  const draft = {
    understanding,
    understandingSource,
    phases,
    notIncluded: input.notCovered,
    timeline: timelineText(input.items),
    estimate: input.estimate,
    terms: input.standardTerms,
    degraded,
  };
  return { ...draft, text: render(draft, input.items) };
}
