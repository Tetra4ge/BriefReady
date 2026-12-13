import { sql } from "kysely";
import type { Label } from "@briefready/contracts";
import type { Tx } from "../client";
import { audit, emit, type Cause, type Scope } from "./record";

type ProjectScope = Scope & { projectId: string };

const versions = (tx: Tx) =>
  tx
    .selectFrom("itemVersion")
    .select([
      "id",
      "itemId",
      "number",
      "label",
      "summary",
      "reason",
      "origin",
      "changedBy",
      "overridden",
      "createdAt",
    ]);

async function withEvidence<T extends { id: string }>(tx: Tx, rows: T[]) {
  const found = rows.length
    ? await tx
        .selectFrom("evidence as e")
        .innerJoin("segment as g", "g.id", "e.segmentId")
        .select([
          "e.id",
          "e.itemVersionId",
          "e.segmentId",
          "g.sourceId",
          "e.start",
          "e.end",
          "e.quote",
          "e.matchMethod",
          "e.role",
        ])
        .where(
          "e.itemVersionId",
          "in",
          rows.map((r) => r.id),
        )
        .orderBy("e.createdAt")
        .orderBy("e.start")
        .execute()
    : [];
  return rows.map((r) => ({
    ...r,
    evidence: found.filter((e) => e.itemVersionId === r.id),
  }));
}

export async function list(tx: Tx, projectId: string, id?: string) {
  let query = tx
    .selectFrom("item")
    .selectAll()
    .where("projectId", "=", projectId)
    .where("currentVersionId", "is not", null)
    .orderBy("createdAt");
  if (id) query = query.where("id", "=", id);
  const items = await query.execute();
  const current = items.length
    ? await withEvidence(
        tx,
        await versions(tx)
          .where(
            "id",
            "in",
            items.map((i) => i.currentVersionId!),
          )
          .execute(),
      )
    : [];
  return items.map((i) => ({
    ...i,
    current: current.find((v) => v.id === i.currentVersionId)!,
  }));
}

export const get = async (tx: Tx, projectId: string, id: string) =>
  (await list(tx, projectId, id))[0];

export const history = async (tx: Tx, itemId: string) =>
  withEvidence(
    tx,
    await versions(tx)
      .where("itemId", "=", itemId)
      .orderBy("number", "desc")
      .execute(),
  );

/**
 * A user change: a new version with the same wording and the same evidence.
 * Returns nothing when the revision is stale.
 */
export async function revise(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  item: NonNullable<Awaited<ReturnType<typeof get>>>,
  revision: number,
  change: { label?: Label; hidden?: boolean },
) {
  const label = change.label ?? item.current.label;
  const hidden = change.hidden ?? item.hidden;
  const claimed = await tx
    .updateTable("item")
    .set({ hidden, isAssumption: label === "assumption" })
    .where("id", "=", item.id)
    .where("revision", "=", revision)
    .executeTakeFirst();
  if (!claimed.numUpdatedRows) return undefined;

  const { id: versionId } = await tx
    .insertInto("itemVersion")
    .values({
      workspaceId: scope.workspaceId,
      itemId: item.id,
      number: await nextNumber(tx, item.id),
      label,
      summary: item.current.summary,
      reason: item.current.reason,
      origin: item.current.origin,
      changedBy: "user",
      userId: cause.actor.id,
      overridden: change.label !== undefined || item.current.overridden,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (const e of item.current.evidence)
    await tx
      .insertInto("evidence")
      .values({
        workspaceId: scope.workspaceId,
        itemVersionId: versionId,
        segmentId: e.segmentId,
        start: e.start,
        end: e.end,
        quote: e.quote,
        matchMethod: e.matchMethod,
        role: e.role,
      })
      .execute();
  await tx
    .updateTable("item")
    .set({ currentVersionId: versionId })
    .where("id", "=", item.id)
    .execute();

  await audit(tx, cause, scope, "revise", "item", item.id, { after: change });
  await emit(tx, cause, scope, "items.changed", {
    items: [
      {
        itemId: item.id,
        from: item.hidden ? null : item.current.label,
        to: hidden ? null : label,
      },
    ],
  });
  return get(tx, scope.projectId, item.id);
}

export type NewItem = {
  slot: string;
  label: Label;
  summary: string;
  reason: string;
  origin: "model" | "rule" | "checklist" | "user";
  isAssumption?: boolean;
  evidence?: {
    segmentId: string;
    /** Relative to the segment text; the database checks the quote. */
    start: number;
    end: number;
    quote: string;
    matchMethod: "exact" | "normalised" | "trimmed";
    role?: "statement" | "proposal" | "assent";
    proposedQuote?: string;
  }[];
};

type NewVersion = Omit<NewItem, "slot" | "isAssumption">;

/** Versions held back for a change request also take numbers, so the next one is the highest plus one. */
async function nextNumber(tx: Tx, itemId: string) {
  const { max } = await tx
    .selectFrom("itemVersion")
    .select((e) => e.fn.max("number").as("max"))
    .where("itemId", "=", itemId)
    .executeTakeFirstOrThrow();
  return (max ?? 0) + 1;
}

/** One version and its evidence, made the current one. */
async function writeVersion(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  itemId: string,
  number: number,
  { evidence = [], ...version }: NewVersion,
) {
  const made = await tx
    .insertInto("itemVersion")
    .values({
      ...version,
      workspaceId: scope.workspaceId,
      itemId,
      number,
      changedBy: cause.actor.kind === "client" ? "system" : cause.actor.kind,
      userId: cause.actor.kind === "user" ? cause.actor.id : null,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (evidence.length)
    await tx
      .insertInto("evidence")
      .values(
        evidence.map((e) => ({
          ...e,
          workspaceId: scope.workspaceId,
          itemVersionId: made.id,
        })),
      )
      .execute();
  await tx
    .updateTable("item")
    .set({ currentVersionId: made.id })
    .where("id", "=", itemId)
    .execute();
}

/** What an agent learned from a later source. */
export async function addVersion(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  item: NonNullable<Awaited<ReturnType<typeof get>>>,
  next: NewVersion,
) {
  await writeVersion(
    tx,
    cause,
    scope,
    item.id,
    await nextNumber(tx, item.id),
    next,
  );
  await audit(tx, cause, scope, "revise", "item", item.id);
  await emit(tx, cause, scope, "items.changed", {
    items: [{ itemId: item.id, from: item.current.label, to: next.label }],
  });
  return (await get(tx, scope.projectId, item.id))!;
}

/** A new item with its first version and evidence. */
export async function add(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: NewItem,
) {
  const { slot, isAssumption = false, ...version } = input;
  const { id } = await tx
    .insertInto("item")
    .values({ ...scope, slot, isAssumption })
    .returning("id")
    .executeTakeFirstOrThrow();
  await writeVersion(tx, cause, scope, id, 1, version);
  await audit(tx, cause, scope, "create", "item", id);
  await emit(tx, cause, scope, "items.changed", {
    items: [{ itemId: id, from: null, to: input.label }],
  });
  return (await get(tx, scope.projectId, id))!;
}

export const addAssumption = (
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  input: { slot: string; summary: string },
) =>
  add(tx, cause, scope, {
    ...input,
    label: "assumption",
    reason: "Recorded as an assumption by a team member.",
    origin: "user",
    isAssumption: true,
  });

/**
 * A proposed value kept beside the signed one: it carries the client's evidence
 * but never becomes the item's current version until a change request is accepted.
 */
export async function addHeldVersion(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  itemId: string,
  version: NewVersion & { evidence: NonNullable<NewVersion["evidence"]> },
) {
  const { evidence, ...fields } = version;
  const made = await tx
    .insertInto("itemVersion")
    .values({
      ...fields,
      workspaceId: scope.workspaceId,
      itemId,
      number: await nextNumber(tx, itemId),
      changedBy: cause.actor.kind === "client" ? "system" : cause.actor.kind,
      userId: cause.actor.kind === "user" ? cause.actor.id : null,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rows = await tx
    .insertInto("evidence")
    .values(
      evidence.map((e) => ({
        ...e,
        workspaceId: scope.workspaceId,
        itemVersionId: made.id,
      })),
    )
    .returning("id")
    .execute();
  return { itemVersionId: made.id, evidenceIds: rows.map((r) => r.id) };
}

/**
 * Accepting a change request: a new current version built from the held one
 * (its evidence is copied), with the wording the accepted change gives.
 */
export async function applyAccepted(
  tx: Tx,
  cause: Cause,
  scope: ProjectScope,
  itemId: string,
  heldVersionId: string,
  result: { summary: string; hidden: boolean },
) {
  const held = await tx
    .selectFrom("itemVersion")
    .select(["reason", "origin"])
    .where("id", "=", heldVersionId)
    .executeTakeFirstOrThrow();
  const made = await tx
    .insertInto("itemVersion")
    .values({
      workspaceId: scope.workspaceId,
      itemId,
      number: await nextNumber(tx, itemId),
      label: "confirmed",
      summary: result.summary,
      reason: `Accepted change request: ${held.reason}`,
      origin: held.origin,
      changedBy: "user",
      userId: cause.actor.id,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const evidence = await tx
    .selectFrom("evidence")
    .select(["segmentId", "start", "end", "quote", "matchMethod", "role"])
    .where("itemVersionId", "=", heldVersionId)
    .execute();
  if (evidence.length)
    await tx
      .insertInto("evidence")
      .values(
        evidence.map((e) => ({
          ...e,
          workspaceId: scope.workspaceId,
          itemVersionId: made.id,
        })),
      )
      .execute();
  await tx
    .updateTable("item")
    .set({
      currentVersionId: made.id,
      hidden: result.hidden,
      revision: sql`revision + 1`,
    })
    .where("id", "=", itemId)
    .execute();
  await audit(tx, cause, scope, "revise", "item", itemId);
  await emit(tx, cause, scope, "items.changed", {
    items: [
      { itemId, from: "confirmed", to: result.hidden ? null : "confirmed" },
    ],
  });
}
