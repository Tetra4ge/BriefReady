import type { MemberRole } from "@briefready/contracts/v2";
import { randomUUID } from "node:crypto";
import { sql, type Updateable } from "kysely";
import type { Tx } from "../client";
import type { WorkspaceSettings } from "../types";
import { audit, type Cause } from "./record";

const scope = (workspaceId: string) => ({ workspaceId, projectId: null });

/** The signed-in user's workspaces, oldest first. */
export const listMine = (tx: Tx) =>
  tx
    .selectFrom("workspace as w")
    .innerJoin("member as m", "m.workspaceId", "w.id")
    .where("m.userId", "=", sql<string>`br_user_id()`)
    .select(["w.id", "w.name", "w.slug", "m.role"])
    .orderBy("w.createdAt")
    .execute();

export const findMine = async (tx: Tx, workspaceId: string) =>
  (await listMine(tx)).find((w) => w.id === workspaceId);

/** Creates the workspace with the signed-in user as owner. */
export async function create(tx: Tx, cause: Cause, name: string) {
  const slug = `w-${randomUUID().slice(0, 13)}`;
  const { rows } = await sql<{
    id: string;
  }>`select br_create_workspace(${name}, ${slug}) as id`.execute(tx);
  const id = rows[0]!.id;
  await audit(tx, cause, scope(id), "create", "workspace", id);
  return { id, name, slug, role: "owner" as MemberRole };
}

export async function acceptInvites(tx: Tx) {
  await sql`select br_accept_invites()`.execute(tx);
}

/** Held until commit, so two first sign-ins at once make one workspace. */
export async function lockUser(tx: Tx, userId: string) {
  await sql`select pg_advisory_xact_lock(hashtext(${userId}))`.execute(tx);
}

export const settings = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("workspaceSettings")
    .selectAll()
    .where("workspaceId", "=", workspaceId)
    .executeTakeFirstOrThrow();

export const members = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("member")
    .select(["userId", "role"])
    .where("workspaceId", "=", workspaceId)
    .orderBy("createdAt")
    .execute();

/** Row-level security returns nothing here unless the caller is an owner. */
export const invites = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("workspaceInvite")
    .select(["id", "email", "role"])
    .where("workspaceId", "=", workspaceId)
    .orderBy("createdAt")
    .execute();

/** Returns nothing when the revision is stale. */
export async function updateSettings(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  revision: number,
  values: Updateable<WorkspaceSettings>,
) {
  const row = await tx
    .updateTable("workspaceSettings")
    // the trigger sets the next revision; this also keeps an empty change valid
    .set({ ...values, revision })
    .where("workspaceId", "=", workspaceId)
    .where("revision", "=", revision)
    .returningAll()
    .executeTakeFirst();
  if (row)
    await audit(
      tx,
      cause,
      scope(workspaceId),
      "update",
      "workspace_settings",
      workspaceId,
      { after: values },
    );
  return row;
}

export async function invite(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  email: string,
  role: MemberRole,
) {
  const row = await tx
    .insertInto("workspaceInvite")
    .values({
      workspaceId,
      email: email.toLowerCase(),
      role,
      invitedBy: cause.actor.id,
    })
    .returning(["id", "email", "role"])
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope(workspaceId), "invite", "member", row.id);
  return row;
}

const isMember = async (tx: Tx, workspaceId: string, userId: string) =>
  (await members(tx, workspaceId)).some((m) => m.userId === userId);

// Both changes below write the audit record first: an owner who demotes or
// removes themselves has no right to write it afterwards.

export async function changeRole(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  userId: string,
  role: MemberRole,
) {
  if (!(await isMember(tx, workspaceId, userId))) return undefined;
  await audit(tx, cause, scope(workspaceId), "change_role", "member", userId, {
    after: role,
  });
  await tx
    .updateTable("member")
    .set({ role })
    .where("workspaceId", "=", workspaceId)
    .where("userId", "=", userId)
    .execute();
  return { userId, role };
}

export async function removeMember(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  userId: string,
) {
  if (!(await isMember(tx, workspaceId, userId))) return false;
  await audit(tx, cause, scope(workspaceId), "remove", "member", userId);
  await tx
    .deleteFrom("member")
    .where("workspaceId", "=", workspaceId)
    .where("userId", "=", userId)
    .execute();
  return true;
}
