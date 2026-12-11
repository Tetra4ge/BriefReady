import {
  parseEventPayload,
  type Actor,
  type EventEnvelope,
  type EventPayload,
  type EventType,
} from "@briefready/contracts/v2";
import { sql } from "kysely";
import type { Tx } from "./client";

export type NewEvent<T extends EventType = EventType> = {
  type: T;
  workspaceId: string;
  projectId: string | null;
  actor: Actor;
  payload: EventPayload<T>;
  traceParent?: string;
};

/**
 * Writes the event in the same transaction as the state change. An invalid
 * payload throws, which rolls the whole change back.
 */
export async function writeEvent<T extends EventType>(
  tx: Tx,
  event: NewEvent<T>,
) {
  const payload = parseEventPayload(event.type, event.payload);
  // the id and the time come from the database; members cannot read the outbox back
  const { rows } = await sql<{ id: string; at: Date }>`
    select gen_random_uuid() as id, now() as at`.execute(tx);
  const { id, at } = rows[0]!;
  const envelope: EventEnvelope = {
    event_id: id,
    event_type: event.type,
    schema_version: 1,
    project_id: event.projectId,
    workspace_id: event.workspaceId,
    occurred_at: at.toISOString(),
    actor: event.actor,
    trace_parent: event.traceParent ?? "",
    payload,
  };
  await sql`
    insert into outbox (id, aggregate_type, aggregate_id, workspace_id, event_type, payload, occurred_at)
    values (${id}, ${event.projectId ? "project" : "workspace"},
            ${event.projectId ?? event.workspaceId}, ${event.workspaceId},
            ${event.type}, ${JSON.stringify(envelope)}::jsonb, ${at})`.execute(
    tx,
  );
  return id;
}
