import type { Updateable } from "kysely";
import type { Tx } from "../client";
import type { Question } from "../types";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

export const list = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("question")
    .selectAll()
    .where("projectId", "=", projectId)
    .orderBy("position")
    .orderBy("score", "desc")
    .orderBy("createdAt")
    .execute();

export const get = (tx: Tx, projectId: string, id: string) =>
  tx
    .selectFrom("question")
    .selectAll()
    .where("projectId", "=", projectId)
    .where("id", "=", id)
    .executeTakeFirst();

const replanned = (
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  questionIds: string[],
) => emit(tx, cause, scope, "questions.replanned", { questionIds });

/** Returns nothing when the revision is stale. */
export async function change(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
  revision: number,
  values: Pick<Updateable<Question>, "text" | "status" | "userEdited">,
) {
  const row = await tx
    .updateTable("question")
    .set(values)
    .where("id", "=", id)
    .where("revision", "=", revision)
    .returningAll()
    .executeTakeFirst();
  if (!row) return undefined;
  await audit(tx, cause, scope, "update", "question", id, { after: values });
  await replanned(tx, cause, scope, [id]);
  return row;
}

/** The user's order, which a later re-plan keeps. */
export async function reorder(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  questionIds: string[],
) {
  for (const [position, id] of questionIds.entries())
    await tx
      .updateTable("question")
      .set({ position, userEdited: true })
      .where("id", "=", id)
      .where("projectId", "=", scope.projectId)
      .execute();
  await audit(tx, cause, scope, "reorder", "question", questionIds[0]!);
  await replanned(tx, cause, scope, questionIds);
  return list(tx, scope.projectId);
}

export const setStatus = (
  tx: Tx,
  ids: string[],
  from: "draft" | "approved",
  to: "draft" | "approved",
) =>
  tx
    .updateTable("question")
    .set({ status: to })
    .where("id", "in", ids)
    .where("status", "=", from)
    .execute();
