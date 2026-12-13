import { createDb } from "@briefready/db";
import {
  CONSUMER_REGISTRY,
  createKafka,
  publishMessage,
  startConsumer,
  startDeadLetterIndexer,
  startPollingRelay,
} from "@briefready/events";
import {
  createFallbackGroqProvider,
  createGroqProvider,
  createLlmGateway,
} from "@briefready/llm";
import { Client, Connection } from "@temporalio/client";
import { NativeConnection, Worker } from "@temporalio/worker";
import { fileURLToPath } from "node:url";
import { createAnalyzeActivity } from "./activities/analyze";
import {
  createRetentionActivity,
  supabaseFileRemover,
} from "./activities/retention";
import { createCallWrapUpActivities } from "./activities/call-wrap-up";
import { createAnalysisStarterConsumer } from "./consumers/analysis-starter";
import { createCallEndedConsumer } from "./consumers/call-ended";
import { workersDatabaseUrl } from "./config";

async function main() {
  const databaseUrl = workersDatabaseUrl();
  const brokersRaw = process.env.KAFKA_BROKERS ?? "localhost:19092";
  const temporalAddress = process.env.TEMPORAL_ADDRESS ?? "localhost:17233";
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

  const gateway = createLlmGateway({
    primary: createGroqProvider(process.env),
    fallback: createFallbackGroqProvider(process.env),
  });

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

  // Temporal Worker + Client (analysis queue)
  const nativeConn = await NativeConnection.connect({
    address: temporalAddress,
  });
  const clientConn = await Connection.connect({ address: temporalAddress });
  const temporalClient = new Client({ connection: clientConn });

  const worker = await Worker.create({
    connection: nativeConn,
    taskQueue: "analysis",
    workflowsPath: fileURLToPath(
      new URL("./workflows/index.ts", import.meta.url),
    ),
    activities: {
      ...createAnalyzeActivity({ db, gateway }),
      ...createCallWrapUpActivities({ db, gateway }),
      ...createRetentionActivity({
        db,
        removeFiles:
          process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY
            ? supabaseFileRemover(
                process.env.SUPABASE_URL,
                process.env.SUPABASE_SECRET_KEY,
              )
            : undefined,
      }),
    },
  });
  const workerRun = worker.run();
  stoppers.push({
    async stop() {
      worker.shutdown();
      await workerRun;
      await nativeConn.close();
      await clientConn.close();
    },
  });
  console.info("[workers] temporal worker started on queue: analysis");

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

  // Phase 12 analysis-starter consumer on source.ingested
  stoppers.push(
    await startConsumer({
      kafka,
      producer,
      db,
      groupId: "analysis-starter",
      topics: ["br.sources"],
      handler: createAnalysisStarterConsumer(temporalClient),
    }),
  );
  console.info("[workers] consumer started: analysis-starter");

  // Phase 14 call-ended wrap-up consumer
  stoppers.push(
    await startConsumer({
      kafka,
      producer,
      db,
      groupId: "call-wrap-up",
      topics: ["br.calls"],
      handler: createCallEndedConsumer(temporalClient),
    }),
  );
  console.info("[workers] consumer started: call-wrap-up");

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
