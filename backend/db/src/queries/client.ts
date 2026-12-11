import { sql } from "kysely";
import type { Tx } from "../client";
import { audit, type Cause } from "./record";

const scope = (workspaceId: string) => ({ workspaceId, projectId: null });
const encrypted = (email: string | null) =>
  email === null ? null : sql<Buffer>`br_encrypt(${email})`;

const select = (tx: Tx, workspaceId: string) =>
  tx
    .selectFrom("client")
    .select([
      "id",
      "displayName",
      "createdAt",
      sql<string | null>`br_decrypt(contact_email)`.as("contactEmail"),
    ])
    .where("workspaceId", "=", workspaceId);

export const list = (tx: Tx, workspaceId: string) =>
  select(tx, workspaceId).orderBy("displayName").execute();

export const get = (tx: Tx, workspaceId: string, id: string) =>
  select(tx, workspaceId).where("id", "=", id).executeTakeFirst();

export async function create(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  input: { displayName: string; contactEmail?: string | null },
) {
  const { id } = await tx
    .insertInto("client")
    .values({
      workspaceId,
      displayName: input.displayName,
      contactEmail: encrypted(input.contactEmail ?? null),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope(workspaceId), "create", "client", id);
  return (await get(tx, workspaceId, id))!;
}

export async function update(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
  input: { displayName?: string; contactEmail?: string | null },
) {
  if (!(await get(tx, workspaceId, id))) return undefined;
  await tx
    .updateTable("client")
    .set({
      ...(input.displayName !== undefined && {
        displayName: input.displayName,
      }),
      ...(input.contactEmail !== undefined && {
        contactEmail: encrypted(input.contactEmail),
      }),
      updatedAt: new Date(),
    })
    .where("id", "=", id)
    .execute();
  await audit(tx, cause, scope(workspaceId), "update", "client", id);
  return get(tx, workspaceId, id);
}

export const hasProjects = async (tx: Tx, id: string) =>
  !!(await tx
    .selectFrom("project")
    .select("id")
    .where("clientId", "=", id)
    .limit(1)
    .executeTakeFirst());

export async function remove(
  tx: Tx,
  cause: Cause,
  workspaceId: string,
  id: string,
) {
  await tx.deleteFrom("client").where("id", "=", id).execute();
  await audit(tx, cause, scope(workspaceId), "delete", "client", id);
}
