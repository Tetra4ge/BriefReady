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
) {
  await tx
    .insertInto("embedding")
    .values({
      workspaceId,
      entityKind,
      entityId,
      model,
      vector: literal(vector),
    })
    .onConflict((c) =>
      c
        .columns(["entityKind", "entityId", "model"])
        .doUpdateSet({ vector: literal(vector) }),
    )
    .execute();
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
