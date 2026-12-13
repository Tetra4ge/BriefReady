import type { ProjectType } from "@briefready/contracts";
import { sql } from "kysely";
import type { Tx } from "../client";
import { audit, type Cause } from "./record";

const select = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("pastProject")
    .select([
      "id",
      "title",
      sql<ProjectType[]>`project_types::text[]`.as("projectTypes"),
      "scopeSummary",
      sql<string | null>`actual_effort_hours::text`.as("hours"),
      "completedAt",
      "createdAt",
    ])
    .where("workspaceId", "=", workspaceId);

const shape = <T extends { hours: string | null }>(r: T) => ({
  ...r,
  actualEffortHours: r.hours === null ? null : Number(r.hours),
});

export const list = async (tx: Tx, workspaceId: string) =>
  (await select(tx, workspaceId).orderBy("createdAt", "desc").execute()).map(
    shape,
  );

export const get = async (tx: Tx, workspaceId: string, id: string) => {
  const row = await select(tx, workspaceId)
    .where("id", "=", id)
    .executeTakeFirst();
  return row && shape(row);
};

export type PastProjectInput = {
  title: string;
  projectTypes: ProjectType[];
  scopeSummary: string;
  actualEffortHours: number | null;
  completedAt?: Date | null;
};

export async function create(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  input: PastProjectInput,
) {
  const { id } = await tx
    .insertInto("pastProject")
    .values({
      workspaceId,
      title: input.title,
      projectTypes: sql`${input.projectTypes}::project_type[]` as never,
      scopeSummary: input.scopeSummary,
      actualEffortHours: input.actualEffortHours,
      completedAt: input.completedAt ?? new Date(),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(
    tx,
    cause,
    { workspaceId, projectId: null },
    "create",
    "past_project",
    id,
  );
  return (await get(tx, workspaceId, id))!;
}

export async function update(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
  input: Partial<PastProjectInput>,
) {
  const result = await tx
    .updateTable("pastProject")
    .set({
      ...(input.title !== undefined && { title: input.title }),
      ...(input.projectTypes !== undefined && {
        projectTypes: sql`${input.projectTypes}::project_type[]` as never,
      }),
      ...(input.scopeSummary !== undefined && {
        scopeSummary: input.scopeSummary,
      }),
      ...(input.actualEffortHours !== undefined && {
        actualEffortHours: input.actualEffortHours,
      }),
      updatedAt: new Date(),
    })
    .where("id", "=", id)
    .where("workspaceId", "=", workspaceId)
    .executeTakeFirst();
  if (!result.numUpdatedRows) return undefined;
  await audit(
    tx,
    cause,
    { workspaceId, projectId: null },
    "update",
    "past_project",
    id,
  );
  return get(tx, workspaceId, id);
}

export async function remove(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
) {
  const result = await tx
    .deleteFrom("pastProject")
    .where("id", "=", id)
    .where("workspaceId", "=", workspaceId)
    .executeTakeFirst();
  if (!result.numDeletedRows) return false;
  await tx
    .deleteFrom("embedding")
    .where("entityKind", "=", "past_project")
    .where("entityId", "=", id)
    .execute();
  await audit(
    tx,
    cause,
    { workspaceId, projectId: null },
    "delete",
    "past_project",
    id,
  );
  return true;
}
