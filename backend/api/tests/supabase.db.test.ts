import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createVerifier } from "@briefready/auth";
import { createDb } from "@briefready/db";
import { close as closeDb, sql } from "@briefready/db/testing";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { DEFAULT_LIMITS, readEnv } from "../src/config";
import { healthChecks } from "../src/health";
import { supabaseStorage } from "../src/storage";

/** The real local platform: Auth, Storage, Redis, Redpanda and Temporal. */
const env = readEnv(
  Object.fromEntries(
    readFileSync(new URL("../../.env.local", import.meta.url), "utf8")
      .split("\n")
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => {
        const at = l.indexOf("=");
        return [l.slice(0, at), l.slice(at + 1)];
      }),
  ),
);
const db = createDb(env.databaseUrl, 3);
const redis = new Redis(env.redisUrl);
let app: Awaited<ReturnType<typeof buildApp>>;
let authorization: string;
let userId: string;

/** A throwaway local test account, made and removed by this file. */
const admin = (path: string, init: RequestInit) =>
  fetch(`${env.supabaseUrl}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: env.supabaseSecretKey,
      authorization: `Bearer ${env.supabaseSecretKey}`,
      "content-type": "application/json",
    },
  });

beforeAll(async () => {
  const account = {
    email: `${randomUUID()}@example.test`,
    password: randomUUID(),
  };
  const made = await admin("/admin/users", {
    method: "POST",
    body: JSON.stringify({ ...account, email_confirm: true }),
  });
  userId = ((await made.json()) as { id: string }).id;
  const signedIn = await admin("/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify(account),
  });
  const { access_token } = (await signedIn.json()) as { access_token: string };
  authorization = `Bearer ${access_token}`;
  app = await buildApp({
    db,
    redis,
    storage: supabaseStorage(env.supabaseUrl, env.supabaseSecretKey),
    verify: createVerifier(env.supabaseUrl),
    health: healthChecks(db, env.kafkaBrokers, env.temporalAddress),
    webOrigins: env.webOrigins,
    limits: DEFAULT_LIMITS,
    rateKeyPrefix: `test:${randomUUID()}:`,
    logger: false,
  });
});

afterAll(async () => {
  await admin(`/admin/users/${userId}`, { method: "DELETE" });
  await app.close();
  await db.destroy();
  redis.disconnect();
  await closeDb();
});

const post = (url: string, payload?: object) =>
  app.inject({
    method: "POST",
    url,
    headers: { authorization },
    ...(payload && { payload }),
  });

describe("with a real sign-in", () => {
  it("creates a workspace, client, project and source, and records source.created", async () => {
    const session = await post("/v1/session");
    expect(session.statusCode).toBe(200);
    expect(session.json().userId).toBe(userId);
    const W = `/v1/workspaces/${session.json().workspaces[0].id}`;
    const client = await post(`${W}/clients`, { displayName: "Asha" });
    const project = await post(`${W}/projects`, {
      clientId: client.json().id,
      title: "Bakery",
    });
    const P = `${W}/projects/${project.json().id}`;
    const source = await post(`${P}/sources`, {
      text: "I need a website for my bakery.",
      author: "client",
      receivedAt: new Date().toISOString(),
    });
    expect(source.statusCode).toBe(201);
    expect(
      await sql(
        "select event_type, topic from outbox where aggregate_id = $1",
        [project.json().id],
      ),
    ).toEqual([{ event_type: "source.created", topic: "br.sources" }]);

    // a real upload through the signed URL
    const bytes = Buffer.from("Please call me about the menu.");
    const upload = await post(`${P}/uploads`, {
      fileName: "note.txt",
      mimeType: "text/plain",
      sizeBytes: bytes.length,
    });
    expect(upload.statusCode).toBe(201);
    const confirm = {
      path: upload.json().path,
      author: "client",
      receivedAt: new Date().toISOString(),
    };
    expect((await post(`${P}/uploads/confirm`, confirm)).statusCode).toBe(422);
    const sent = await fetch(upload.json().url, {
      method: "PUT",
      headers: { "content-type": "text/plain" },
      body: bytes,
    });
    expect(sent.status).toBe(200);
    const confirmed = await post(`${P}/uploads/confirm`, confirm);
    expect(confirmed.json()).toMatchObject({
      kind: "file",
      mimeType: "text/plain",
    });
    const deleted = await app.inject({
      method: "DELETE",
      url: P,
      headers: { authorization },
    });
    expect(deleted.statusCode).toBe(204);
  });

  it("is ready when the platform is up", async () => {
    const ready = await app.inject("/health/ready");
    expect(ready.json()).toEqual({
      status: "ready",
      checks: { database: "ok", events: "ok", temporal: "ok" },
    });
  });
});
