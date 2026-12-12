import { createDb } from "@briefready/db";
import { Redis } from "ioredis";
import { Kafka, logLevel } from "kafkajs";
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

const gateway = createRealtimeGateway({
  ticketStore: redis,
  versionStore: redis,
  presenceStore: redis,
  pubClient,
  subClient,
  checkMembership: createDbMembershipChecker(db),
  webOrigins: env.webOrigins,
  heartbeatIntervalMs: env.heartbeatIntervalMs,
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
