import {
  runAnalysisGraph,
  runScopeSentinel,
  type AnalysisInput,
  type AnalysisOutput,
  type SentinelOutput,
} from "@briefready/agents";
import type { ProjectType, SlotId } from "@briefready/contracts";
import {
  buildSnapshot,
  snapshotHash,
  type SnapshotItem,
} from "@briefready/core/agreements";
import type {
  ExistingProjectItem,
  GuardSourceContext,
  VerifiedEvidence,
} from "@briefready/core/guard-v2";
import {
  agentRuns,
  briefs,
  emit,
  items,
  questions,
  withInternal,
  type Cause,
  type Db,
  type Tx,
} from "@briefready/db";
import type { createLlmGateway } from "@briefready/llm";
import { sql } from "kysely";
import {
  holdSignedSlots,
  loadSignedFields,
  persistSentinel,
  sentinelFindings,
  type SignedFields,
} from "./sentinel";
import type { z } from "zod";

export type AnalyzeActivityInput = {
  workspaceId: string;
  projectId: string;
  sourceIds: string[];
  triggerEventId: string;
};

type Gateway = ReturnType<typeof createLlmGateway>;

async function loadAnalysisContext(
  tx: Tx,
  input: AnalyzeActivityInput,
): Promise<AnalysisInput | null> {
  const project = await tx
    .selectFrom("project")
    .select([
      "id",
      "clientId",
      "activeSlots",
      "signedBriefVersion",
      sql<z.infer<typeof ProjectType>[]>`project_types::text[]`.as(
        "projectTypes",
      ),
    ])
    .where("id", "=", input.projectId)
    .executeTakeFirst();
  if (!project) return null;

  const client = await tx
    .selectFrom("client")
    .select(["displayName"])
    .where("id", "=", project.clientId)
    .executeTakeFirst();

  const sourceRows = input.sourceIds.length
    ? await tx
        .selectFrom("source")
        .select(["id", "kind", "author"])
        .where("projectId", "=", input.projectId)
        .where("id", "in", input.sourceIds)
        .execute()
    : [];

  const segmentRows = input.sourceIds.length
    ? await tx
        .selectFrom("segment")
        .select([
          "id",
          "sourceId",
          "position",
          "text",
          "speaker",
          "startedMs",
          "endedMs",
          "confidence",
        ])
        .where("sourceId", "in", input.sourceIds)
        .orderBy("position")
        .execute()
    : [];

  const newSources: GuardSourceContext[] = sourceRows.map((s) => ({
    id: s.id,
    kind: s.kind,
    author: s.author,
    segments: segmentRows
      .filter((seg) => seg.sourceId === s.id)
      .map((seg) => ({
        id: seg.id,
        position: seg.position,
        text: seg.text,
        speaker: seg.speaker,
        startedMs: seg.startedMs,
        endedMs: seg.endedMs,
        confidence: seg.confidence,
      })),
  }));

  const dbItems = await items.list(tx, input.projectId);
  const existingItems: ExistingProjectItem[] = dbItems.map((i) => ({
    id: i.id,
    slot: i.slot as SlotId,
    label: i.current.label,
    summary: i.current.summary,
    reason: i.current.reason,
    evidence: i.current.evidence.map((e): VerifiedEvidence => ({
      segmentId: e.segmentId,
      quote: e.quote,
      startInSegment: e.start,
      endInSegment: e.end,
      matchMethod: e.matchMethod,
      role: e.role,
      speaker: "client",
      confidence: null,
    })),
  }));

  const dbQuestions = await questions.list(tx, input.projectId);

  return {
    projectId: input.projectId,
    clientName: client?.displayName ?? null,
    newSources,
    existingItems,
    existingActiveSlots: (project.activeSlots ?? []) as SlotId[],
    existingProjectTypes: project.projectTypes ?? [],
    existingQuestions: dbQuestions.map((q) => ({
      id: q.id,
      slot: q.slot,
      text: q.text,
      why: q.why,
      tier: q.tier,
      position: q.position,
      userEdited: q.userEdited,
    })),
    isBriefSigned: project.signedBriefVersion !== null,
  };
}

async function persistAnalysisResult(
  tx: Tx,
  input: AnalyzeActivityInput,
  analysed: AnalysisOutput,
  signed: SignedFields | null,
  sentinel: SentinelOutput | null,
) {
  // while signed, the analysis cannot move a signed value
  const output = signed
    ? holdSignedSlots(analysed, new Set(signed.fields.map((f) => f.slot)))
    : analysed;
  const scope = { workspaceId: input.workspaceId, projectId: input.projectId };
  const cause: Cause = { actor: { kind: "agent", id: "analysis-graph" } };

  const runId = await agentRuns.start(
    tx,
    cause,
    scope,
    "analysis",
    input.triggerEventId,
  );

  await tx
    .updateTable("agentRun")
    .set({
      modelCalls: output.modelCalls,
      inputTokens: output.inputTokens,
      outputTokens: output.outputTokens,
      costEstimate: output.costEstimateUsd,
    })
    .where("id", "=", runId)
    .execute();

  for (const step of output.steps) {
    await agentRuns.addStep(tx, cause, scope, runId, {
      node: step.node,
      position: step.position,
      durationMs: step.durationMs,
      summary: step.summary,
      guardActions: step.guardActions,
    });
  }

  let itemChanges = 0;
  const existingBySlot = new Map(
    (await items.list(tx, input.projectId)).map((i) => [i.slot, i]),
  );

  for (const tr of output.transitions) {
    const existing = existingBySlot.get(tr.slot);
    const ev = tr.addEvidence.map((e) => ({
      segmentId: e.segmentId,
      start: e.startInSegment,
      end: e.endInSegment,
      quote: e.quote,
      matchMethod: e.matchMethod,
    }));

    if (!existing) {
      await items.add(tx, cause, scope, {
        slot: tr.slot,
        label: tr.newLabel,
        summary: tr.summary,
        reason: tr.reason,
        origin: output.degraded ? "rule" : "model",
        evidence: ev,
      });
      itemChanges++;
    } else {
      await items.addVersion(tx, cause, scope, existing, {
        label: tr.newLabel,
        summary: tr.summary,
        reason: tr.reason,
        origin: output.degraded ? "rule" : "model",
        evidence: ev,
      });
      itemChanges++;
    }
  }

  // Missing slots
  for (const slotId of output.missingSlots) {
    if (
      !existingBySlot.has(slotId) &&
      !output.transitions.some((t) => t.slot === slotId)
    ) {
      await items.add(tx, cause, scope, {
        slot: slotId,
        label: "missing",
        summary: "To be confirmed",
        reason: "Not stated in sources",
        origin: "checklist",
      });
      itemChanges++;
    }
  }

  // Tensions
  const tensionIds: string[] = [];
  for (const ten of output.tensions) {
    const row = await tx
      .insertInto("tension")
      .values({
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        ruleId: ten.code,
        title: `Conflicting values for ${ten.slot}`,
        explanation: ten.summary,
        evidenceA: ten.evidenceA[0]?.quote ?? "",
        evidenceB: ten.evidenceB[0]?.quote ?? "",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    tensionIds.push(row.id);
  }
  if (tensionIds.length > 0) {
    await emit(tx, cause, scope, "tensions.changed", { tensionIds });
  }

  // Replace non-user-edited draft questions
  await tx
    .deleteFrom("question")
    .where("projectId", "=", scope.projectId)
    .where("userEdited", "=", false)
    .where("status", "=", "draft")
    .execute();

  const questionIds: string[] = [];
  for (const q of output.questions) {
    if (q.userEdited && q.existingId) {
      questionIds.push(q.existingId);
      continue;
    }
    const row = await tx
      .insertInto("question")
      .values({
        workspaceId: scope.workspaceId,
        projectId: scope.projectId,
        slot: q.slot,
        text: q.text,
        textSource: output.degraded ? "template" : "model",
        why: q.why,
        tier: q.tier,
        position: q.position,
        score: q.score,
        userEdited: false,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    questionIds.push(row.id);
  }
  if (questionIds.length > 0) {
    await emit(tx, cause, scope, "questions.replanned", { questionIds });
  }

  if (signed && sentinel) {
    await persistSentinel(tx, cause, scope, signed.version, sentinel, analysed);
  }

  // A new draft brief version only if the composed content changed
  const inputs = await briefs.snapshotInputs(tx, scope.projectId);
  const snapshot = buildSnapshot({
    items: inputs.items as unknown as SnapshotItem[],
    activeSlots: output.activeSlots,
    types: [],
    standardTerms: inputs.standardTerms,
  });
  const hash = snapshotHash(snapshot);
  const latestBrief = (await briefs.list(tx, scope.projectId))[0];
  if (!latestBrief || latestBrief.contentHash !== hash) {
    await briefs.createVersion(tx, cause, scope, snapshot, hash);
  }

  await tx
    .updateTable("project")
    .set({
      activeSlots: output.activeSlots,
      readinessPercent: output.briefSnapshot.readinessPercent,
      updatedAt: new Date(),
    })
    .where("id", "=", scope.projectId)
    .execute();

  await agentRuns.finish(tx, cause, scope, runId, "succeeded", {
    itemChanges,
    questionChanges: questionIds.length,
  });
}

export function createAnalyzeActivity(deps: { db: Db; gateway: Gateway }) {
  return {
    async analyzeSources(input: AnalyzeActivityInput): Promise<void> {
      // Idempotency check: skip if triggerEventId already succeeded
      const existingRun = await withInternal(deps.db, (tx) =>
        tx
          .selectFrom("agentRun")
          .select(["id", "status"])
          .where("projectId", "=", input.projectId)
          .where("triggerEventId", "=", input.triggerEventId)
          .executeTakeFirst(),
      );
      if (existingRun?.status === "succeeded") return;

      const context = await withInternal(deps.db, (tx) =>
        loadAnalysisContext(tx, input),
      );
      if (!context || context.newSources.length === 0) return;

      const output = await runAnalysisGraph(context, deps.gateway);

      // A signed brief: the scope sentinel checks what the new sources say against it
      const signed = context.isBriefSigned
        ? await withInternal(deps.db, (tx) =>
            loadSignedFields(tx, input.projectId),
          )
        : null;
      const sentinel = signed
        ? await runScopeSentinel(
            {
              signedVersion: signed.version,
              signed: signed.fields,
              findings: sentinelFindings(output, context.newSources),
              clientName: context.clientName,
            },
            deps.gateway,
          )
        : null;

      await withInternal(deps.db, (tx) =>
        persistAnalysisResult(tx, input, output, signed, sentinel),
      );
    },
  };
}
