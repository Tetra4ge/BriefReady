import type { AgentGraph } from "@briefready/contracts/v2";
import type { z } from "zod";
import type { Tx } from "../client";
import { emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };
type Graph = z.infer<typeof AgentGraph>;

// Runs are written by workers (the internal role); members only read them.

export async function start(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  graph: Graph,
  triggerEventId: string,
) {
  const { id } = await tx
    .insertInto("agentRun")
    .values({ ...scope, graph, triggerEventId })
    .returning("id")
    .executeTakeFirstOrThrow();
  await emit(tx, cause, scope, "analysis.started", { runId: id, graph });
  return id;
}

export async function addStep(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  runId: string,
  step: {
    node: string;
    position: number;
    durationMs: number;
    summary: string;
    guardActions?: Record<string, number>;
  },
) {
  const guardActions = step.guardActions ?? {};
  await tx
    .insertInto("agentStep")
    .values({
      ...step,
      guardActions: JSON.stringify(guardActions),
      workspaceId: scope.workspaceId,
      agentRunId: runId,
    })
    .execute();
  await emit(tx, cause, scope, "analysis.step", {
    runId,
    node: step.node,
    durationMs: step.durationMs,
    guardCounts: guardActions,
  });
}

export async function finish(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  runId: string,
  status: "succeeded" | "failed" | "waiting_approval",
  changes: { itemChanges: number; questionChanges: number },
) {
  await tx
    .updateTable("agentRun")
    .set({ status })
    .where("id", "=", runId)
    .execute();
  if (status === "succeeded")
    await emit(tx, cause, scope, "analysis.completed", { runId, ...changes });
}

export async function list(tx: Tx, projectId: string) {
  const runs = await tx
    .selectFrom("agentRun")
    .selectAll()
    .where("projectId", "=", projectId)
    .orderBy("createdAt", "desc")
    .execute();
  const steps = runs.length
    ? await tx
        .selectFrom("agentStep")
        .selectAll()
        .where(
          "agentRunId",
          "in",
          runs.map((r) => r.id),
        )
        .orderBy("position")
        .execute()
    : [];
  return runs.map((run) => ({
    ...run,
    costEstimate: Number(run.costEstimate),
    steps: steps.filter((s) => s.agentRunId === run.id),
  }));
}
