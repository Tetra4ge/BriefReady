import type { EntityKind } from "@briefready/contracts/v2";
import { sql } from "kysely";
import type { z } from "zod";
import type { Tx } from "../client";

type Kind = z.infer<typeof EntityKind>;
const literal = (vector: number[]) => JSON.stringify(vector);

export async function upsert(
  tx: Tx,
  workspaceId: string,
  entityKind: Kind,
  entityId: string,
  model: string,
  vector: number[],
  contentHash: string | null = null,
  projectId: string | null = null,
) {
  await tx
    .insertInto("embedding")
    .values({
      workspaceId,
      entityKind,
      entityId,
      model,
      vector: literal(vector),
      contentHash,
      projectId,
    })
    .onConflict((c) =>
      c
        .columns(["entityKind", "entityId", "model"])
        .doUpdateSet({ vector: literal(vector), contentHash, projectId }),
    )
    .execute();
}

/** True when this exact text was already embedded with this model. */
export async function isCurrent(
  tx: Tx,
  entityKind: Kind,
  entityId: string,
  model: string,
  contentHash: string,
) {
  const row = await tx
    .selectFrom("embedding")
    .select("id")
    .where("entityKind", "=", entityKind)
    .where("entityId", "=", entityId)
    .where("model", "=", model)
    .where("contentHash", "=", contentHash)
    .executeTakeFirst();
  return Boolean(row);
}

/** Closest first, by cosine distance, inside one workspace only. */
export const nearest = (
  tx: Tx,
  workspaceId: string,
  vector: number[],
  limit: number,
) =>
  tx
    .selectFrom("embedding")
    .select([
      "entityKind",
      "entityId",
      sql<number>`vector operator(extensions.<=>) ${literal(vector)}::extensions.vector`.as(
        "distance",
      ),
    ])
    .where("workspaceId", "=", workspaceId)
    .orderBy("distance")
    .limit(limit)
    .execute();
