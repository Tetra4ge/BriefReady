import { sql } from "kysely";
import { createHash } from "node:crypto";
import type { Tx } from "../client";
import * as items from "./item";
import { createLink } from "./portal";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

export const list = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("briefVersion")
    .selectAll()
    .where("projectId", "=", projectId)
    .orderBy("number", "desc")
    .execute();

/** A new draft version; signed ones can never be changed. */
export async function createVersion(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  snapshot: Record<string, unknown>,
  contentHash?: string,
) {
  const number = ((await list(tx, scope.projectId))[0]?.number ?? 0) + 1;
  // an edit after sending makes the sent version stale: its link can no longer sign it
  await tx
    .updateTable("briefVersion")
    .set({ status: "superseded" })
    .where("projectId", "=", scope.projectId)
    .where("status", "=", "sent")
    .execute();
  const text = JSON.stringify(snapshot);
  const row = await tx
    .insertInto("briefVersion")
    .values({
      ...scope,
      number,
      snapshot: text,
      contentHash:
        contentHash ?? createHash("sha256").update(text).digest("hex"),
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await tx
    .updateTable("project")
    .set({ currentBriefVersion: number })
    .where("id", "=", scope.projectId)
    .execute();
  await audit(tx, cause, scope, "create", "brief_version", row.id);
  await emit(tx, cause, scope, "brief.version.created", { version: number });
  return row;
}

export const get = (tx: Tx, projectId: string, number: number) =>
  tx
    .selectFrom("briefVersion")
    .selectAll()
    .where("projectId", "=", projectId)
    .where("number", "=", number)
    .executeTakeFirst();

/** The version the client agreed to, if any. */
export const latestSigned = (tx: Tx, projectId: string) =>
  tx
    .selectFrom("briefVersion")
    .selectAll()
    .where("projectId", "=", projectId)
    .where("status", "=", "signed")
    .orderBy("number", "desc")
    .executeTakeFirst();

/**
 * Sends a draft for signature: a sign link tied to the version's content hash,
 * and the project waits for the client. The link is useless until it is delivered.
 */
export async function send(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  version: { id: string; number: number; contentHash: string },
  expiresAt?: Date,
) {
  const link = await createLink(tx, cause, scope, {
    questionIds: [],
    briefVersionId: version.id,
    contentHash: version.contentHash,
    ...(expiresAt ? { expiresAt } : {}),
  });
  await tx
    .updateTable("briefVersion")
    .set({ status: "sent" })
    .where("id", "=", version.id)
    .where("status", "=", "draft")
    .execute();
  await tx
    .updateTable("project")
    .set({ status: "awaiting_signature" })
    .where("id", "=", scope.projectId)
    .execute();
  await audit(tx, cause, scope, "send", "brief_version", version.id);
  await emit(tx, cause, scope, "brief.sent", {
    version: version.number,
    linkId: link.id,
  });
  return link;
}

/** What a brief snapshot is built from: confirmed-capable items, active slots and the workspace's terms. */
export async function snapshotInputs(tx: Tx, projectId: string) {
  const project = await tx
    .selectFrom("project")
    .select([
      "workspaceId",
      "activeSlots",
      sql<string[]>`project_types::text[]`.as("projectTypes"),
    ])
    .where("id", "=", projectId)
    .executeTakeFirstOrThrow();
  const settings = await tx
    .selectFrom("workspaceSettings")
    .select("standardTerms")
    .where("workspaceId", "=", project.workspaceId)
    .executeTakeFirst();
  const current = await items.list(tx, projectId);
  return {
    activeSlots: (project.activeSlots ?? []) as string[],
    projectTypes: project.projectTypes ?? [],
    standardTerms: settings?.standardTerms ?? [],
    items: current
      .filter((i) => !i.hidden)
      .map((i) => ({
        id: i.id,
        itemVersionId: i.current.id,
        slot: i.slot,
        label: i.current.label,
        summary: i.current.summary,
        quote: i.current.evidence[0]?.quote ?? i.current.summary,
      })),
  };
}
