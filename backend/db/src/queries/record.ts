import type { Actor, EventPayload, EventType } from "@briefready/contracts/v2";
import { createHash } from "node:crypto";
import type { Tx } from "../client";
import { writeEvent } from "../outbox";

/** Who caused a change, and the trace it belongs to. */
export type Cause = { actor: Actor; traceParent?: string };
export type Scope = { workspaceId: string; projectId: string | null };

const digest = (value: unknown) =>
  value === undefined
    ? null
    : createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** One audit record, in the same transaction as the change it describes. */
export const audit = (
  tx: Tx,
  cause: Cause,
  scope: Scope,
  action: string,
  entity: string,
  entityId: string,
  change: { before?: unknown; after?: unknown } = {},
) =>
  tx
    .insertInto("auditEvent")
    .values({
      ...scope,
      actorKind: cause.actor.kind,
      actorId: cause.actor.id,
      action,
      entity,
      entityId,
      beforeDigest: digest(change.before),
      afterDigest: digest(change.after),
    })
    .execute();

export const emit = <T extends EventType>(
  tx: Tx,
  cause: Cause,
  scope: Scope,
  type: T,
  payload: EventPayload<T>,
) => writeEvent(tx, { type, payload, ...scope, ...cause });
