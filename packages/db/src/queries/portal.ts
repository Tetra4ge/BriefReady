import { sql } from "kysely";
import { createHash, randomBytes } from "node:crypto";
import type { Tx } from "../client";
import { audit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

/** The plain token is returned once and never stored. */
export async function createLink(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: { questionIds: string[]; briefVersionId?: string; expiresAt?: Date },
) {
  const token = randomBytes(32).toString("base64url");
  const { id } = await tx
    .insertInto("portalLink")
    .values({
      ...scope,
      ...input,
      tokenHash: createHash("sha256").update(token).digest("hex"),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "create", "portal_link", id);
  return { id, token };
}

export async function revoke(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
) {
  await tx
    .updateTable("portalLink")
    .set({ revoked: true })
    .where("id", "=", id)
    .where("projectId", "=", scope.projectId)
    .execute();
  await audit(tx, cause, scope, "revoke", "portal_link", id);
}

// The three below run inside withPortal: no table access, only these functions.

export async function questions(tx: Tx, token: string) {
  const { rows } = await sql<{
    questionId: string;
    text: string;
    why: string;
    position: number;
    answerText: string | null;
  }>`select * from br_portal_questions(${token})`.execute(tx);
  return rows;
}

export async function answer(
  tx: Tx,
  token: string,
  questionId: string,
  text: string,
) {
  await sql`select br_portal_answer(${token}, ${questionId}, ${text})`.execute(
    tx,
  );
}

export async function sign(tx: Tx, token: string, signer: string) {
  await sql`select br_portal_sign(${token}, ${signer})`.execute(tx);
}
