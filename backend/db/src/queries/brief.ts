import { createHash } from "node:crypto";
import type { Tx } from "../client";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

export const list = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("briefVersion")
    .selectAll()
    .where("projectId", "=", projectId)
    .orderBy("number", "desc")
    .execute();

/** A new draft version; signed ones can never be changed. */
export async function createVersion(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  snapshot: Record<string, unknown>,
) {
  const number = ((await list(tx, scope.projectId))[0]?.number ?? 0) + 1;
  const text = JSON.stringify(snapshot);
  const row = await tx
    .insertInto("briefVersion")
    .values({
      ...scope,
      number,
      snapshot: text,
      contentHash: createHash("sha256").update(text).digest("hex"),
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await tx
    .updateTable("project")
    .set({ currentBriefVersion: number })
    .where("id", "=", scope.projectId)
    .execute();
  await audit(tx, cause, scope, "create", "brief_version", row.id);
  await emit(tx, cause, scope, "brief.version.created", { version: number });
  return row;
}
