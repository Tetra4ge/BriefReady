import type { Insertable, Updateable } from "kysely";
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

export type NewQuestion = Pick<
  Insertable<Question>,
  "slot" | "tensionId" | "text" | "why" | "textSource" | "score" | "tier"
>;

/** The planner's questions, appended in the order given. */
export async function add(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  planned: NewQuestion[],
) {
  if (!planned.length) return [];
  const first = (await list(tx, scope.projectId)).length;
  const rows = await tx
    .insertInto("question")
    .values(planned.map((q, i) => ({ ...q, ...scope, position: first + i })))
    .returning("id")
    .execute();
  const ids = rows.map((r) => r.id);
  await replanned(tx, cause, scope, ids);
  return ids;
}

/** Marks an open question as asked during a live discovery call. */
export async function markAskedOnCall(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  questionId: string,
) {
  const row = await tx
    .updateTable("question")
    .set({ status: "asked_on_call", updatedAt: new Date() })
    .where("id", "=", questionId)
    .where("projectId", "=", scope.projectId)
    .where("status", "in", ["draft", "approved", "sent"])
    .returningAll()
    .executeTakeFirst();
  if (!row) return undefined;
  await audit(tx, cause, scope, "asked_on_call", "question", questionId);
  await replanned(tx, cause, scope, [questionId]);
  return row;
}
