import { createDb } from "@briefready/db";
import {
  createFallbackGroqProvider,
  createGroqProvider,
  createLlmGateway,
} from "@briefready/llm";
import { Redis } from "ioredis";
import { Kafka, logLevel } from "kafkajs";
import { createCallSession } from "./call/call-session";
import { createDbCallPersistence } from "./call/db-persistence";
import {
  createAssemblyAiAdapter,
  createDeepgramAdapter,
} from "./call/stt-adapter";
import { readRealtimeEnv } from "./config";
import { startRealtimeConsumer } from "./consumer";
import { createRealtimeGateway } from "./gateway";
import { createDbMembershipChecker } from "./membership";

const env = readRealtimeEnv();
const db = createDb(env.databaseUrl);
const redis = new Redis(env.redisUrl, { maxRetriesPerRequest: 2 });
const pubClient = new Redis(env.redisUrl, { maxRetriesPerRequest: 2 });
const subClient = new Redis(env.redisUrl, { maxRetriesPerRequest: 2 });

const kafka = new Kafka({
  clientId: "briefready-realtime",
  brokers: env.kafkaBrokers,
  logLevel: logLevel.WARN,
});

const llmGateway = createLlmGateway({
  primary: createGroqProvider(process.env),
  fallback: createFallbackGroqProvider(process.env),
});

const callPersistence = createDbCallPersistence(db, redis);
const primaryStt = process.env.DEEPGRAM_API_KEY
  ? createDeepgramAdapter(process.env.DEEPGRAM_API_KEY)
  : null;
const backupStt = process.env.ASSEMBLYAI_API_KEY
  ? createAssemblyAiAdapter(process.env.ASSEMBLYAI_API_KEY)
  : null;

const gateway = createRealtimeGateway({
  ticketStore: redis,
  versionStore: redis,
  presenceStore: redis,
  pubClient,
  subClient,
  checkMembership: createDbMembershipChecker(db),
  webOrigins: env.webOrigins,
  heartbeatIntervalMs: env.heartbeatIntervalMs,
  async onCallSocket(ws, ticket) {
    const session = createCallSession(ws, ticket, {
      gateway: llmGateway,
      persistence: callPersistence,
      primaryStt,
      backupStt,
    });
    ws.on("message", (data) => session.handleMessage(data));
    ws.on("close", () => {
      void session.close();
    });
    ws.on("error", () => {
      void session.close();
    });
    await session.start();
  },
});

const consumer = await startRealtimeConsumer(kafka, env.consumerGroupId, {
  versionStore: redis,
  publishDiff: gateway.publishDiff,
  retentionSeconds: env.versionRetentionSeconds,
});

await gateway.listen(env.port, env.host);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await consumer.disconnect().catch(() => {});
    await gateway.close();
    await db.destroy();
    redis.disconnect();
    pubClient.disconnect();
    subClient.disconnect();
    process.exit(0);
  });
}
