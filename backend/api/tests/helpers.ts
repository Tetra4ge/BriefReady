import { randomUUID } from "node:crypto";
import { parseEventPayload, type EventType } from "@briefready/contracts/v2";
import { createDb } from "@briefready/db";
import { apiUrl, sql } from "@briefready/db/testing";
import { Redis } from "ioredis";
import { buildApp, type AppDeps } from "../src/app";
import { DEFAULT_LIMITS } from "../src/config";
import type { Storage } from "../src/storage";

export const objects = new Map<string, { size: number; mimeType: string }>();
export const storage: Storage = {
  createUpload: async (path) => ({
    url: `http://storage.test/${path}?token=t`,
    token: "t",
  }),
  stat: async (path) => objects.get(path) ?? null,
  remove: async (paths) => paths.forEach((p) => objects.delete(p)),
};

/** The test token is `user:<uuid>` or `user:<uuid>:<email>`. */
export const token = (userId: string, email = "") =>
  `Bearer user:${userId}:${email}`;

export async function testApp(over: Partial<AppDeps> = {}) {
  const redis = new Redis("redis://127.0.0.1:16379");
  const db = createDb(apiUrl, 5);
  const app = await buildApp({
    db,
    redis,
    storage,
    verify: async (value) => {
      const [kind, userId, email] = value.split(":");
      if (kind !== "user" || !userId) throw new Error("bad token");
      return { userId, email: email || null };
    },
    health: { database: async () => {} },
    webOrigins: ["http://localhost:3000"],
    limits: DEFAULT_LIMITS,
    rateKeyPrefix: `test:${randomUUID()}:`,
    logger: false,
    docs: true,
    ...over,
  });

  const call = async (
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    user: string | null,
    body?: unknown,
  ) => {
    const response = await app.inject({
      method,
      url,
      headers: user ? { authorization: token(user) } : {},
      ...(body !== undefined && { payload: body as object }),
    });
    return {
      status: response.statusCode,
      headers: response.headers,
      body: response.body ? response.json() : undefined,
    };
  };

  return {
    app,
    call,
    close: async () => {
      await app.close();
      await db.destroy();
      redis.disconnect();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof testApp>>;

/** The outbox events of a project or workspace, each checked against its schema. */
export async function events(aggregateId: string) {
  const rows = await sql<{
    event_type: EventType;
    payload: { payload: unknown; actor: { id: string } };
  }>(
    "select event_type, payload from outbox where aggregate_id = $1 order by seq",
    [aggregateId],
  );
  return rows.map((r) => ({
    type: r.event_type,
    actor: r.payload.actor.id,
    payload: parseEventPayload(r.event_type, r.payload.payload) as Record<
      string,
      unknown
    >,
  }));
}

export const audits = (workspaceId: string) =>
  sql<{ action: string; entity: string }>(
    "select action, entity from audit_event where workspace_id = $1 order by created_at",
    [workspaceId],
  );
