import { createVerifier } from "@briefready/auth";
import { createDb } from "@briefready/db";
import {
  createFallbackGroqProvider,
  createGroqProvider,
  createLlmGateway,
} from "@briefready/llm";
import { Redis } from "ioredis";
import { Kafka, logLevel } from "kafkajs";
import { buildApp } from "./app";
import { DEFAULT_LIMITS, readEnv } from "./config";
import { healthChecks } from "./health";
import { supabaseStorage } from "./storage";

const env = readEnv();
const db = createDb(env.databaseUrl);
const redis = new Redis(env.redisUrl, { maxRetriesPerRequest: 2 });
const kafka = new Kafka({
  clientId: "briefready-api",
  brokers: env.kafkaBrokers,
  logLevel: logLevel.WARN,
});
const producer = kafka.producer();
await producer.connect().catch(() => {});

// without a key, proposals are written from templates
const primary = createGroqProvider(process.env);
const gateway = primary
  ? createLlmGateway({
      primary,
      fallback: createFallbackGroqProvider(process.env),
    })
  : undefined;

const app = await buildApp({
  db,
  gateway,
  redis,
  storage: supabaseStorage(env.supabaseUrl, env.supabaseSecretKey),
  publishEvent: async (topic, key, value, headers) => {
    await producer.send({
      topic,
      messages: [{ key, value, headers }],
    });
  },
  verify: createVerifier(env.supabaseUrl),
  health: healthChecks(db, env.kafkaBrokers, env.temporalAddress),
  webOrigins: env.webOrigins,
  limits: DEFAULT_LIMITS,
  trustProxy: env.trustProxy,
  docs: env.docs,
  internalSecret: env.internalSecret,
});
redis.on("error", () => app.log.warn("redis is unreachable"));

await app.listen({ port: env.port, host: env.host });

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, async () => {
    await app.close();
    await producer.disconnect().catch(() => {});
    await db.destroy();
    redis.disconnect();
    process.exit(0);
  });
