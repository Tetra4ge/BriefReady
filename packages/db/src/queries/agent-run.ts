import type { Tx } from "../client";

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
