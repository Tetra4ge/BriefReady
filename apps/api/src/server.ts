import { createVerifier } from "@briefready/auth";
import { createDb } from "@briefready/db";
import { Redis } from "ioredis";
import { buildApp } from "./app";
import { DEFAULT_LIMITS, readEnv } from "./config";
import { healthChecks } from "./health";
import { supabaseStorage } from "./storage";

const env = readEnv();
const db = createDb(env.databaseUrl);
const redis = new Redis(env.redisUrl, { maxRetriesPerRequest: 2 });
const app = await buildApp({
  db,
  redis,
  storage: supabaseStorage(env.supabaseUrl, env.supabaseSecretKey),
  verify: createVerifier(env.supabaseUrl),
  health: healthChecks(db, env.kafkaBrokers, env.temporalAddress),
  webOrigins: env.webOrigins,
  limits: DEFAULT_LIMITS,
  trustProxy: env.trustProxy,
  docs: env.docs,
});
redis.on("error", () => app.log.warn("redis is unreachable"));

await app.listen({ port: env.port, host: env.host });

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, async () => {
    await app.close();
    await db.destroy();
    redis.disconnect();
    process.exit(0);
  });
