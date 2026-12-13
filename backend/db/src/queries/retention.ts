import { sql } from "kysely";
import type { Tx } from "../client";
import { audit, type Cause } from "./record";

/** Workspaces that set a retention period, with the period in days. */
export const workspacesWithRetention = (tx: Tx) =>
  tx
    .selectFrom("workspaceSettings")
    .select(["workspaceId", "retentionDays"])
    .where("retentionDays", "is not", null)
    .execute();

/**
 * Deletes sources received more than `days` ago, with their segments, evidence
 * and vectors, and one audit record per project. Items stay, without the
 * evidence that was removed. Returns the stored files to remove as well.
 */
export async function purgeExpired(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  days: number,
) {
  const old = await tx
    .selectFrom("source")
    .select(["id", "projectId", "storagePath"])
    .where("workspaceId", "=", workspaceId)
    .where(sql<boolean>`received_at < now() - (${days} * interval '1 day')`)
    .execute();
  if (!old.length) return { sources: 0, files: [] as string[] };
  const ids = old.map((s) => s.id);
  await sql`
    delete from embedding where workspace_id = ${workspaceId} and entity_kind = 'segment'
    and entity_id in (select id from segment where source_id = any(${ids}::uuid[]))`.execute(
    tx,
  );
  await tx.deleteFrom("source").where("id", "in", ids).execute();
  for (const projectId of new Set(old.map((s) => s.projectId)))
    await audit(
      tx,
      cause,
      { workspaceId, projectId },
      "retention_purge",
      "source",
      projectId,
      {
        after: {
          removed: old.filter((s) => s.projectId === projectId).length,
          days,
        },
      },
    );
  return {
    sources: old.length,
    files: old.flatMap((s) => (s.storagePath ? [s.storagePath] : [])),
  };
}
