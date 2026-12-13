import type { Db } from "@briefready/db";
import { sql } from "kysely";

export type Status = {
  checkedAt: string;
  version: string;
  services: Record<string, "up" | "down">;
  pipeline: {
    /** null when Debezium relays events: nothing marks outbox rows as published then. */
    unpublishedEvents: number | null;
    oldestUnpublishedSeconds: number | null;
    openDeadLetters: number;
  } | null;
};

const TTL_MS = 15_000;

/** Public status: up or down per service and two pipeline counts. No project or client data. */
export function createStatus(
  db: Db,
  health: Record<string, () => Promise<unknown>>,
  version: string,
  relay: string = "polling",
) {
  const counted = relay === "polling";
  let cached: { at: number; value: Status } | undefined;
  return async (): Promise<Status> => {
    if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
    const services = Object.fromEntries(
      await Promise.all(
        Object.entries(health).map(async ([name, check]) => {
          try {
            await Promise.race([
              check(),
              new Promise((_, reject) => setTimeout(reject, 3000)),
            ]);
            return [name, "up"] as const;
          } catch {
            return [name, "down"] as const;
          }
        }),
      ),
    );
    let pipeline: Status["pipeline"] = null;
    try {
      const { rows } = await sql<{
        unpublishedEvents: string;
        oldestUnpublishedSeconds: number;
        openDeadLetters: string;
      }>`select unpublished_events as "unpublishedEvents", oldest_unpublished_seconds as "oldestUnpublishedSeconds", open_dead_letters as "openDeadLetters" from br_pipeline_status()`.execute(
        db,
      );
      pipeline = {
        unpublishedEvents: counted ? Number(rows[0]!.unpublishedEvents) : null,
        oldestUnpublishedSeconds: counted
          ? rows[0]!.oldestUnpublishedSeconds
          : null,
        openDeadLetters: Number(rows[0]!.openDeadLetters),
      };
    } catch {
      pipeline = null;
    }
    const value = {
      checkedAt: new Date().toISOString(),
      version,
      services,
      pipeline,
    };
    cached = { at: Date.now(), value };
    return value;
  };
}
