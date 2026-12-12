import { EventEnvelope } from "@briefready/contracts/v2";
import { withInternal, type Db } from "@briefready/db";
import { sql } from "kysely";
import { buildKafkaMessage, type OutgoingKafkaMessage } from "./envelope";

export type RelayMode = "debezium" | "polling";

// Stable 32-bit advisory lock key for the outbox polling relay
const RELAY_LOCK_KEY = 918273645;
const BATCH_SIZE = 100;
const IDLE_SLEEP_MS = 200;

export function assertPollingRelayAllowed(mode: string | undefined): void {
  if (mode === "debezium") {
    throw new Error(
      "Refusing to start polling relay: EVENT_RELAY is set to 'debezium'. Never run both relays at once.",
    );
  }
}

export type RelayPublisher = (msg: OutgoingKafkaMessage) => Promise<void>;

/**
 * Claims an advisory lock, reads up to 100 unpublished outbox rows in commit
 * order, publishes each to Redpanda, and sets published_at.
 */
export async function runRelayBatch(
  db: Db,
  publish: RelayPublisher,
): Promise<number> {
  return withInternal(db, async (tx) => {
    const lockRes = await sql<{ locked: boolean }>`
      select pg_try_advisory_xact_lock(${RELAY_LOCK_KEY}) as locked
    `.execute(tx);
    if (!lockRes.rows[0]?.locked) return 0;

    const { rows } = await sql<{
      id: string;
      payloadText: string;
    }>`
      select id, payload::text as payload_text
      from outbox
      where published_at is null
        and payload ? 'event_id'
      order by seq asc
      for update skip locked
      limit ${BATCH_SIZE}
    `.execute(tx);

    if (rows.length === 0) return 0;

    const publishedIds: string[] = [];
    for (const row of rows) {
      const envelope = EventEnvelope.parse(JSON.parse(row.payloadText));
      const message = buildKafkaMessage(envelope);
      await publish(message);
      publishedIds.push(row.id);
    }

    await sql`
      update outbox
      set published_at = now()
      where id = any(${publishedIds}::uuid[])
    `.execute(tx);

    return publishedIds.length;
  });
}

export function startPollingRelay(options: {
  db: Db;
  publish: RelayPublisher;
  eventRelayMode?: string;
  idleSleepMs?: number;
  onError?: (err: unknown) => void;
}) {
  assertPollingRelayAllowed(options.eventRelayMode);
  const idleMs = options.idleSleepMs ?? IDLE_SLEEP_MS;
  let stopped = false;

  const loop = (async () => {
    while (!stopped) {
      try {
        const count = await runRelayBatch(options.db, options.publish);
        if (count === 0 && !stopped) {
          await new Promise((r) => setTimeout(r, idleMs));
        }
      } catch (err) {
        options.onError?.(err);
        if (!stopped) await new Promise((r) => setTimeout(r, idleMs));
      }
    }
  })();

  return {
    async stop() {
      stopped = true;
      await loop;
    },
  };
}
