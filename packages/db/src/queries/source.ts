import type { SourceAuthor, SourceKind } from "@briefready/contracts/v2";
import type { Tx } from "../client";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

const select = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("source")
    .select([
      "id",
      "kind",
      "author",
      "channelLabel",
      "receivedAt",
      "status",
      "failureReason",
      "fileName",
      "mimeType",
      "createdAt",
    ])
    .where("projectId", "=", projectId);

export const list = (tx: Tx, projectId: string) =>
  select(tx, projectId).orderBy("receivedAt").orderBy("createdAt").execute();

export const get = (tx: Tx, projectId: string, id: string) =>
  select(tx, projectId).where("id", "=", id).executeTakeFirst();

export async function detail(tx: Tx, projectId: string, id: string) {
  const row = await select(tx, projectId)
    .select("plainText")
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const segments = await tx
    .selectFrom("segment")
    .select([
      "id",
      "position",
      "text",
      "startInSource",
      "endInSource",
      "speaker",
    ])
    .where("sourceId", "=", id)
    .orderBy("position")
    .execute();
  return { ...row, segments };
}

export const findByHash = (tx: Tx, projectId: string, contentHash: string) =>
  select(tx, projectId)
    .where("contentHash", "=", contentHash)
    .executeTakeFirst();

export const findByPath = (tx: Tx, projectId: string, storagePath: string) =>
  select(tx, projectId)
    .where("storagePath", "=", storagePath)
    .executeTakeFirst();

export type NewSource = {
  kind: SourceKind;
  author: SourceAuthor;
  channelLabel: string;
  receivedAt: Date;
  plainText?: string;
  contentHash?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  storagePath?: string;
};

/** Stores a source as pending and announces it. */
export async function create(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: NewSource,
) {
  const { id } = await tx
    .insertInto("source")
    .values({ ...scope, ...input })
    .returning("id")
    .executeTakeFirstOrThrow();
  await audit(tx, cause, scope, "create", "source", id);
  await emit(tx, cause, scope, "source.created", {
    sourceId: id,
    kind: input.kind,
    author: input.author,
  });
  return (await get(tx, scope.projectId, id))!;
}

/** Queues a failed source again. Returns nothing unless it had failed. */
export async function retry(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  id: string,
) {
  const row = await tx
    .updateTable("source")
    .set({ status: "pending", failureReason: null })
    .where("id", "=", id)
    .where("projectId", "=", scope.projectId)
    .where("status", "=", "failed")
    .returning(["kind", "author"])
    .executeTakeFirst();
  if (!row) return undefined;
  await audit(tx, cause, scope, "retry", "source", id);
  await emit(tx, cause, scope, "source.created", {
    sourceId: id,
    kind: row.kind,
    author: row.author,
  });
  return get(tx, scope.projectId, id);
}
