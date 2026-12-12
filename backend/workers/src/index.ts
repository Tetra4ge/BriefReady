import { createDb } from "@briefready/db";
import {
  CONSUMER_REGISTRY,
  createKafka,
  publishMessage,
  startConsumer,
  startDeadLetterIndexer,
  startPollingRelay,
} from "@briefready/events";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const brokersRaw = process.env.KAFKA_BROKERS ?? "localhost:19092";
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for @briefready/workers");
  }

  const brokers = brokersRaw
    .split(",")
    .map((b) => b.trim())
    .filter(Boolean);
  const db = createDb(databaseUrl);
  const kafka = createKafka({ brokers, clientId: "briefready-workers" });
  const producer = kafka.producer();
  await producer.connect();

  const stoppers: { stop: () => Promise<void> }[] = [];

  if (process.env.EVENT_RELAY === "polling") {
    stoppers.push(
      startPollingRelay({
        db,
        eventRelayMode: process.env.EVENT_RELAY,
        publish: (msg) => publishMessage(producer, msg),
        onError: (err) => console.error("[workers:relay]", err),
      }),
    );
    console.info("[workers] polling relay started");
  }

  const isDev = process.env.NODE_ENV !== "production";
  for (const spec of CONSUMER_REGISTRY) {
    if (spec.devOnly && !isDev) continue;
    if (spec.name === "dead-letter-indexer") {
      stoppers.push(
        await startDeadLetterIndexer({ kafka, db, groupId: spec.groupId }),
      );
      console.info(
        `[workers] consumer started: ${spec.name} (${spec.groupId})`,
      );
    } else if (spec.handler) {
      stoppers.push(
        await startConsumer({
          kafka,
          producer,
          db,
          groupId: spec.groupId,
          topics: [...spec.topics],
          handler: spec.handler,
        }),
      );
      console.info(
        `[workers] consumer started: ${spec.name} (${spec.groupId})`,
      );
    }
  }

  const shutdown = async () => {
    console.info("[workers] shutting down...");
    for (const s of stoppers) {
      await s
        .stop()
        .catch((err) => console.error("[workers] stop error:", err));
    }
    await producer.disconnect().catch(() => {});
    await db.destroy().catch(() => {});
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((err) => {
  console.error("[workers] fatal:", err);
  process.exit(1);
});
