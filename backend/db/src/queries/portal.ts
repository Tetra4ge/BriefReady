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
  input: {
    questionIds: string[];
    briefVersionId?: string;
    contentHash?: string;
    expiresAt?: Date;
  },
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

/** What the signing page shows; `state` says whether it can still be signed. */
export async function briefForSigning(tx: Tx, token: string) {
  const { rows } = await sql<{
    state: "ready" | "signed" | "outdated" | "expired" | "not_found";
    versionNumber: number | null;
    snapshot: unknown;
    contentHash: string | null;
    signedByName: string | null;
    signedAt: Date | null;
    projectTitle: string;
    freelancerName: string;
    expiresAt: Date | null;
  }>`select * from br_portal_brief(${token})`.execute(tx);
  return rows[0]!;
}

/** Fails with "This brief changed; ask for the latest link" when the version is no longer the one sent. */
export async function sign(
  tx: Tx,
  token: string,
  signer: string,
  comment?: string,
) {
  const { rows } = await sql<{ versionNumber: number; signedAt: Date }>`
    select * from br_portal_sign(${token}, ${signer}, ${comment ?? null})`.execute(
    tx,
  );
  return rows[0]!;
}

/**
 * Fetches portal metadata and records `opened_at` + `portal.opened` once.
 * Runs inside `withPortal` (security-definer RPC only).
 */
export async function open(tx: Tx, token: string) {
  const { rows } = await sql<{
    linkId: string | null;
    projectTitle: string;
    freelancerName: string;
    expiresAt: Date | null;
    submittedAt: Date | null;
    openedAt: Date | null;
    status: "active" | "expired" | "not_found";
  }>`select * from br_portal_get(${token})`.execute(tx);
  return rows[0] ?? null;
}

/**
 * Submits answers through `br_portal_submit`, creating one `portal_answer`
 * Source with `system` hints on question lines and `client` hints on answers.
 */
export async function submit(
  tx: Tx,
  token: string,
  answers: { questionId: string; text: string }[],
) {
  const { rows } = await sql<{
    sourceId: string | null;
    answerCount: number;
  }>`select * from br_portal_submit(${token}, ${JSON.stringify(answers)}::jsonb)`.execute(
    tx,
  );
  return rows[0] ?? { sourceId: null, answerCount: 0 };
}

/** Revokes an existing portal link and creates a fresh link for the same questions. */
export async function regenerate(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  oldLinkId: string,
  expiresAt?: Date,
) {
  const existing = await tx
    .selectFrom("portalLink")
    .select(["id", "questionIds", "briefVersionId"])
    .where("id", "=", oldLinkId)
    .where("projectId", "=", scope.projectId)
    .executeTakeFirst();
  if (!existing) return null;

  await revoke(tx, cause, scope, oldLinkId);
  return createLink(tx, cause, scope, {
    questionIds: existing.questionIds,
    ...(existing.briefVersionId
      ? { briefVersionId: existing.briefVersionId }
      : {}),
    ...(expiresAt ? { expiresAt } : {}),
  });
}
