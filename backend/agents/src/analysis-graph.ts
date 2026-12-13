import { config } from "@briefready/config";
import { ProjectType, type SlotId } from "@briefready/contracts";
import { resolveChecklist, slotById } from "@briefready/core/checklists";
import {
  guardSourceFindings,
  reconcileProjectItems,
  type ExistingProjectItem,
  type GuardSourceContext,
  type ModelClassification,
  type ProposedFinding,
  type RaisedChangeRequest,
  type RaisedTension,
  type ReconciledItemTransition,
  type VerifiedFinding,
} from "@briefready/core/guard-v2";
import { runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";
import type { AccountingRecord, createLlmGateway } from "@briefready/llm";
import { z } from "zod";
import {
  PROMPT_VERSIONS,
  buildExtractorPrompt,
  buildIntakePrompt,
  buildReconcileClassifyPrompt,
} from "./prompts";

export type AnalysisUserQuestion = {
  id: string;
  slot: string | null;
  text: string;
  why: string;
  tier: string;
  position: number;
  userEdited: boolean;
};

export type PlannedQuestion = {
  slot: string | null;
  text: string;
  why: string;
  tier: "ask_first" | "next";
  position: number;
  score: number;
  userEdited: boolean;
  existingId?: string;
};

export type AnalysisStepRecord = {
  node: string;
  position: number;
  durationMs: number;
  summary: string;
  promptVersion?: string;
  guardActions: Record<string, number>;
};

export type AnalysisInput = {
  projectId: string;
  clientName?: string | null;
  newSources: GuardSourceContext[];
  existingItems: ExistingProjectItem[];
  existingActiveSlots: SlotId[];
  existingProjectTypes: z.infer<typeof ProjectType>[];
  existingQuestions: AnalysisUserQuestion[];
  isBriefSigned: boolean;
  redact?: boolean;
};

export type AnalysisOutput = {
  degraded: boolean;
  degradedReason: string | null;
  projectTypes: z.infer<typeof ProjectType>[];
  activeSlots: SlotId[];
  transitions: ReconciledItemTransition[];
  missingSlots: SlotId[];
  tensions: RaisedTension[];
  changeRequests: RaisedChangeRequest[];
  /** Every finding the guard verified, before reconciliation. */
  verifiedFindings: VerifiedFinding[];
  questions: PlannedQuestion[];
  briefSnapshot: {
    confirmedCount: number;
    totalSlots: number;
    readinessPercent: number;
    fields: Record<string, string>;
  };
  steps: AnalysisStepRecord[];
  accounting: AccountingRecord[];
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  costEstimateUsd: number;
};

const IntakeResponse = z.object({
  projectTypes: z.array(z.string()),
  sourceIntent: z.enum(["new_request", "reply", "change", "small_talk"]),
  language: z.string(),
});

const ExtractorResponse = z.object({
  findings: z.array(
    z.object({
      slot: z.string(),
      label: z.enum(["confirmed", "unclear"]),
      summary: z.string(),
      reason: z.string(),
      quotes: z.array(
        z.object({
          segmentId: z.string(),
          quote: z.string(),
        }),
      ),
    }),
  ),
});

const ReconcileResponse = z.object({
  classifications: z.array(
    z.object({
      slot: z.string(),
      kind: z.enum(["same", "different", "change", "clarification"]),
    }),
  ),
});

type Gateway = ReturnType<typeof createLlmGateway>;

export async function runAnalysisGraph(
  input: AnalysisInput,
  gateway: Gateway,
): Promise<AnalysisOutput> {
  const steps: AnalysisStepRecord[] = [];
  const accounting: AccountingRecord[] = [];
  let degraded = false;
  let degradedReason: string | null = null;
  let position = 0;

  const recordStep = (
    node: string,
    startedAt: number,
    summary: string,
    extra: {
      promptVersion?: string;
      guardActions?: Record<string, number>;
    } = {},
  ) => {
    position++;
    steps.push({
      node,
      position,
      durationMs: Math.max(0, Date.now() - startedAt),
      summary,
      promptVersion: extra.promptVersion,
      guardActions: extra.guardActions ?? {},
    });
  };

  // 1. Load context
  const tLoad = Date.now();
  const totalSegs = input.newSources.reduce(
    (sum, s) => sum + s.segments.length,
    0,
  );
  recordStep(
    "load_context",
    tLoad,
    `Loaded ${input.newSources.length} source(s), ${totalSegs} segment(s)`,
  );

  // 2. Intake router (LLM fast + keyword hints)
  const tIntake = Date.now();
  const combinedText = input.newSources
    .flatMap((s) => s.segments.map((seg) => seg.text))
    .join("\n");
  const keywordTypes = runRules(prepareText(combinedText)).typeHints.map(
    (h) => h.type,
  );
  const detectedSet = new Set<z.infer<typeof ProjectType>>([
    ...input.existingProjectTypes,
    ...keywordTypes,
  ]);

  const intakeRes = await gateway.callStructured({
    workload: "live_extract",
    prompt: buildIntakePrompt(input.newSources),
    schema: IntakeResponse,
    redact: input.redact,
    clientName: input.clientName,
  });
  accounting.push(...intakeRes.records);

  if (intakeRes.ok) {
    for (const t of intakeRes.data.projectTypes) {
      const parsed = ProjectType.safeParse(t);
      if (parsed.success) detectedSet.add(parsed.data);
    }
    recordStep(
      "intake_router",
      tIntake,
      `Detected types: ${[...detectedSet].join(", ") || "universal"}`,
      { promptVersion: PROMPT_VERSIONS.intake_router },
    );
  } else {
    degraded = true;
    degradedReason = intakeRes.reason;
    recordStep(
      "intake_router",
      tIntake,
      `Degraded (keyword fallback): ${[...detectedSet].join(", ") || "universal"}`,
    );
  }

  const projectTypes = [...detectedSet];

  // 3. Resolve checklist (never shrinks)
  const tChecklist = Date.now();
  const resolved = resolveChecklist(projectTypes);
  const activeSlotsSet = new Set<SlotId>([
    ...input.existingActiveSlots,
    ...resolved,
  ]);
  const activeSlots = [...activeSlotsSet];
  recordStep(
    "resolve_checklist",
    tChecklist,
    `Active checklist: ${activeSlots.length} slot(s)`,
  );

  // 4. Extractor (LLM standard, skipped if degraded)
  const tExtract = Date.now();
  const proposedBySource = new Map<string, ProposedFinding[]>();
  if (!degraded && input.newSources.length > 0) {
    const extRes = await gateway.callStructured({
      workload: "extract",
      prompt: buildExtractorPrompt({
        sources: input.newSources,
        activeSlots,
        currentItems: input.existingItems,
      }),
      schema: ExtractorResponse,
      redact: input.redact,
      clientName: input.clientName,
    });
    accounting.push(...extRes.records);

    if (extRes.ok) {
      for (const f of extRes.data.findings) {
        const slotValid = activeSlotsSet.has(f.slot as SlotId);
        if (!slotValid || f.quotes.length === 0) continue;
        const firstSegId = f.quotes[0]!.segmentId;
        const owner = input.newSources.find((s) =>
          s.segments.some((seg) => seg.id === firstSegId),
        );
        if (!owner) continue;
        const list = proposedBySource.get(owner.id) ?? [];
        list.push({
          slot: f.slot as SlotId,
          label: f.label,
          summary: f.summary,
          reason: f.reason,
          quotes: f.quotes,
        });
        proposedBySource.set(owner.id, list);
      }
      recordStep(
        "extractor",
        tExtract,
        `Proposed ${extRes.data.findings.length} finding(s)`,
        { promptVersion: PROMPT_VERSIONS.extract },
      );
    } else {
      degraded = true;
      degradedReason = extRes.reason;
      recordStep("extractor", tExtract, "Skipped (gateway unavailable)");
    }
  } else {
    recordStep("extractor", tExtract, "Skipped (degraded mode)");
  }

  // 5. Multi-source Guard (code)
  const tGuard = Date.now();
  const verifiedFindings: VerifiedFinding[] = [];
  const totalGuardCounts = {
    quotesChecked: 0,
    exact: 0,
    repaired: 0,
    downgraded: 0,
    removed: 0,
  };

  for (const src of input.newSources) {
    const proposals = proposedBySource.get(src.id) ?? [];
    const guarded = guardSourceFindings(src, proposals);
    verifiedFindings.push(...guarded.findings);
    totalGuardCounts.quotesChecked += guarded.counts.quotesChecked;
    totalGuardCounts.exact += guarded.counts.exact;
    totalGuardCounts.repaired += guarded.counts.repaired;
    totalGuardCounts.downgraded += guarded.counts.downgraded;
    totalGuardCounts.removed += guarded.counts.removed;
  }

  recordStep(
    "guard",
    tGuard,
    `Guard: ${totalGuardCounts.quotesChecked} quotes checked · ${totalGuardCounts.repaired} repaired · ${totalGuardCounts.downgraded} downgraded · ${totalGuardCounts.removed} removed`,
    { guardActions: totalGuardCounts },
  );

  // 6. Reconcile classify (LLM strong, optional)
  const tRecClassify = Date.now();
  const confirmedBySlot = new Map(
    input.existingItems
      .filter((i) => i.label === "confirmed")
      .map((i) => [i.slot, i]),
  );
  const conflictCandidates = verifiedFindings
    .filter((f) => confirmedBySlot.has(f.slot))
    .map((f) => ({
      slot: f.slot,
      currentSummary: confirmedBySlot.get(f.slot)!.summary,
      newSummary: f.summary,
    }));

  let classifications: ModelClassification[] = [];
  if (!degraded && conflictCandidates.length > 0) {
    const recRes = await gateway.callStructured({
      workload: "reconcile_classify",
      prompt: buildReconcileClassifyPrompt(conflictCandidates),
      schema: ReconcileResponse,
      redact: input.redact,
      clientName: input.clientName,
    });
    accounting.push(...recRes.records);
    if (recRes.ok) {
      classifications = recRes.data.classifications
        .filter((c) => activeSlotsSet.has(c.slot as SlotId))
        .map((c) => ({ slot: c.slot as SlotId, kind: c.kind }));
    }
    recordStep(
      "reconcile_classify",
      tRecClassify,
      `Classified ${classifications.length} overlapping slot(s)`,
      { promptVersion: PROMPT_VERSIONS.reconcile_classify },
    );
  } else {
    recordStep(
      "reconcile_classify",
      tRecClassify,
      "No overlapping Confirmed slots",
    );
  }

  // 7. Reconciler (code R1–R6)
  const tReconcile = Date.now();
  const reconciled = reconcileProjectItems({
    currentItems: input.existingItems,
    verifiedFindings,
    classifications,
    isBriefSigned: input.isBriefSigned,
  });
  recordStep(
    "reconciler",
    tReconcile,
    `${reconciled.transitions.length} transition(s), ${reconciled.tensions.length} tension(s), ${reconciled.changeRequests.length} change request(s)`,
  );

  // 8. Gaps and tensions (code)
  const tGaps = Date.now();
  const resultingBySlot = new Map<SlotId, { label: string; summary: string }>();
  for (const item of input.existingItems) {
    resultingBySlot.set(item.slot, {
      label: item.label,
      summary: item.summary,
    });
  }
  for (const tr of reconciled.transitions) {
    resultingBySlot.set(tr.slot, { label: tr.newLabel, summary: tr.summary });
  }
  const missingSlots = activeSlots.filter((s) => {
    const cur = resultingBySlot.get(s);
    return !cur || cur.label === "missing";
  });
  recordStep(
    "gaps_and_tensions",
    tGaps,
    `${missingSlots.length} missing slot(s), ${reconciled.tensions.length} tension(s)`,
  );

  // 9. Question planner (preserves user-edited questions)
  const tQuestions = Date.now();
  const userEdited = input.existingQuestions.filter((q) => q.userEdited);
  const coveredSlots = new Set(userEdited.map((q) => q.slot).filter(Boolean));
  const openSlots = activeSlots.filter((s) => {
    const cur = resultingBySlot.get(s);
    return (!cur || cur.label !== "confirmed") && !coveredSlots.has(s);
  });

  const planned: PlannedQuestion[] = userEdited.map((q) => ({
    slot: q.slot,
    text: q.text,
    why: q.why,
    tier: q.tier === "ask_first" ? "ask_first" : "next",
    position: q.position,
    score: 100,
    userEdited: true,
    existingId: q.id,
  }));

  const templatesBySlot = new Map(
    config.questionTemplates.map((t) => [t.slot, t]),
  );

  let nextPos =
    planned.length > 0 ? Math.max(...planned.map((p) => p.position)) + 1 : 0;

  for (const slotId of openSlots) {
    const def = slotById.get(slotId);
    const tpl = templatesBySlot.get(slotId);
    const cur = resultingBySlot.get(slotId);
    const isUnclear = cur?.label === "unclear";
    const text = isUnclear
      ? (tpl?.unclear ?? `Could you clarify ${def?.name ?? slotId}?`)
      : (tpl?.missing ?? `What is decided for ${def?.name ?? slotId}?`);
    const score = (def?.weight ?? 1) * (isUnclear ? 1.2 : 1);
    planned.push({
      slot: slotId,
      text,
      why: isUnclear ? "Needs clarification" : "Missing decision",
      tier: planned.length < 3 ? "ask_first" : "next",
      position: nextPos++,
      score,
      userEdited: false,
    });
  }

  recordStep(
    "question_planner",
    tQuestions,
    `Planned ${planned.length} question(s) (${userEdited.length} user-edited kept)`,
    { promptVersion: PROMPT_VERSIONS.plan_questions },
  );

  // 10. Composer (Confirmed-only brief)
  const tCompose = Date.now();
  const fields: Record<string, string> = {};
  let confirmedCount = 0;
  for (const s of activeSlots) {
    const cur = resultingBySlot.get(s);
    if (cur && cur.label === "confirmed") {
      confirmedCount++;
      fields[s] = cur.summary;
    } else {
      fields[s] = "To be confirmed";
    }
  }
  const readinessPercent =
    activeSlots.length > 0
      ? Math.round((confirmedCount / activeSlots.length) * 100)
      : 0;

  recordStep(
    "composer",
    tCompose,
    `Brief readiness: ${confirmedCount}/${activeSlots.length} (${readinessPercent}%)`,
  );

  const modelCalls = accounting.filter(
    (r) => r.outcome !== "unavailable",
  ).length;
  const inputTokens = accounting.reduce((s, r) => s + r.inputTokens, 0);
  const outputTokens = accounting.reduce((s, r) => s + r.outputTokens, 0);
  const costEstimateUsd = accounting.reduce((s, r) => s + r.costEstimateUsd, 0);

  return {
    degraded,
    degradedReason,
    projectTypes,
    activeSlots,
    transitions: reconciled.transitions,
    missingSlots,
    tensions: reconciled.tensions,
    changeRequests: reconciled.changeRequests,
    verifiedFindings,
    questions: planned,
    briefSnapshot: {
      confirmedCount,
      totalSlots: activeSlots.length,
      readinessPercent,
      fields,
    },
    steps,
    accounting,
    modelCalls,
    inputTokens,
    outputTokens,
    costEstimateUsd,
  };
}
