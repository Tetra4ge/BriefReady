import type { Tx } from "../client";

export const list = (tx: Tx, workspaceId: string, limit = 100) =>
  tx
    .selectFrom("auditEvent")
    .selectAll()
    .where("workspaceId", "=", workspaceId)
    .orderBy("createdAt", "desc")
    .limit(limit)
    .execute();
