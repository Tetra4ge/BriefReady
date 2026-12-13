import type { ProjectStatus } from "@briefready/contracts/v2";
import type { ProjectType } from "@briefready/contracts";
import { sql } from "kysely";
import type { Tx } from "../client";
import { audit, type Cause } from "./record";

const select = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("project")
    .select([
      "id",
      "clientId",
      "title",
      "status",
      // node-postgres does not parse arrays of a custom enum
      sql<ProjectType[]>`project_types::text[]`.as("projectTypes"),
      "activeSlots",
      "readinessPercent",
      "currentBriefVersion",
      "signedBriefVersion",
      "createdAt",
      sql<number>`(select count(*)::int from change_request c where c.project_id = project.id and c.status = 'open')`.as(
        "openChangeRequests",
      ),
    ])
    .where("workspaceId", "=", workspaceId);

export const list = (tx: Tx, workspaceId: string) =>
  select(tx, workspaceId).orderBy("createdAt", "desc").execute();

export const get = (tx: Tx, workspaceId: string, id: string) =>
  select(tx, workspaceId).where("id", "=", id).executeTakeFirst();

export async function create(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  input: { clientId: string; title: string },
) {
  const { id } = await tx
    .insertInto("project")
    .values({ workspaceId, ...input })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(
    tx,
    cause,
    { workspaceId, projectId: id },
    "create",
    "project",
    id,
  );
  return (await get(tx, workspaceId, id))!;
}

export async function update(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
  input: { clientId?: string; title?: string },
) {
  await tx
    .updateTable("project")
    .set({ ...input, updatedAt: new Date() })
    .where("id", "=", id)
    .execute();
  await audit(
    tx,
    cause,
    { workspaceId, projectId: id },
    "update",
    "project",
    id,
    { after: input },
  );
  return (await get(tx, workspaceId, id))!;
}

/** The caller checks the state machine first; `from` guards against a race. */
export async function setStatus(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
  from: ProjectStatus,
  to: ProjectStatus,
) {
  const result = await tx
    .updateTable("project")
    .set({ status: to })
    .where("id", "=", id)
    .where("status", "=", from)
    .executeTakeFirst();
  if (!result.numUpdatedRows) return undefined;
  await audit(
    tx,
    cause,
    { workspaceId, projectId: id },
    "status",
    "project",
    id,
    { before: from, after: to },
  );
  return get(tx, workspaceId, id);
}

/** Deletes the project and everything below it; returns the stored files. */
export async function remove(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
) {
  const files = await tx
    .selectFrom("source")
    .select("storagePath")
    .where("projectId", "=", id)
    .where("storagePath", "is not", null)
    .execute();
  // embeddings have no foreign key to what they describe (ADR-012)
  await sql`
    delete from embedding where workspace_id = ${workspaceId} and entity_id in (
      select g.id from segment g join source s on s.id = g.source_id where s.project_id = ${id}
      union select i.id from item i where i.project_id = ${id}
      union select b.id from brief_version b where b.project_id = ${id}
    )`.execute(tx);
  await tx.deleteFrom("project").where("id", "=", id).execute();
  await audit(
    tx,
    cause,
    { workspaceId, projectId: id },
    "delete",
    "project",
    id,
  );
  return files.map((f) => f.storagePath!);
}
