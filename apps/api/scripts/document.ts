import { createDb } from "@briefready/db";
import { Redis } from "ioredis";
import { buildApp } from "../src/app";
import { DEFAULT_LIMITS } from "../src/config";

/** The OpenAPI description, built without connecting to anything. */
export async function document() {
  const redis = new Redis({ lazyConnect: true });
  const db = createDb("postgresql://unused@127.0.0.1:1/unused");
  const app = await buildApp({
    db,
    redis,
    storage: {
      createUpload: async () => ({ url: "", token: "" }),
      stat: async () => null,
      remove: async () => {},
    },
    verify: async () => ({ userId: "", email: null }),
    health: {},
    webOrigins: [],
    limits: DEFAULT_LIMITS,
    logger: false,
  });
  await app.ready();
  const text = `${JSON.stringify(app.swagger(), null, 2)}\n`;
  await app.close();
  await db.destroy();
  redis.disconnect();
  return text;
}
