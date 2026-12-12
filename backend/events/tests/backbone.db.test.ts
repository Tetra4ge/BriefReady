import {
  clients,
  createDb,
  deadLetters,
  projects,
  sources,
  withInternal,
  type Db,
} from "@briefready/db";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildKafkaMessage,
  createKafka,
  processOneMessage,
  publishMessage,
  runRelayBatch,
  sourceRouterHandler,
  type OutgoingKafkaMessage,
} from "../src/index";

function internalDbUrl(): string {
  const envText = readFileSync(
    new URL("../../../infra/compose/.env", import.meta.url),
    "utf8",
  );
  const vars = Object.fromEntries(
    envText
      .trim()
      .split("\n")
      .map((l) => l.split("=")),
  );
  return `postgresql://br_internal:${vars.INTERNAL_DB_PASSWORD}@127.0.0.1:54322/postgres`;
}

describe("event backbone (db + redpanda)", () => {
  let db: Db;
  const userId = randomUUID();
  let workspaceId: string;
  let projectId: string;

  beforeAll(async () => {
    db = createDb(internalDbUrl());
    await withInternal(db, async (tx) => {
      const ws = await tx
        .insertInto("workspace")
        .values({
          name: "Events Test WS",
          slug: `ev-${randomUUID().slice(0, 8)}`,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      workspaceId = ws.id;
      await tx
        .insertInto("workspaceSettings")
        .values({ workspaceId })
        .execute();
      await tx
        .insertInto("member")
        .values({ workspaceId, userId, role: "owner" })
        .execute();
      const client = await clients.create(
        tx,
        { actor: { kind: "user", id: userId } },
        workspaceId,
        { displayName: "Acme", contactEmail: "acme@example.test" },
      );
      const proj = await projects.create(
        tx,
        { actor: { kind: "user", id: userId } },
        workspaceId,
        { clientId: client.id, title: "Website" },
      );
      projectId = proj.id;
    });
  });

  afterAll(async () => {
    await withInternal(db, async (tx) => {
      await tx.deleteFrom("workspace").where("id", "=", workspaceId).execute();
    });
    await db.destroy();
  });

  it("handles duplicate delivery idempotently and routes text source.created to segmenting", async () => {
    const src = await withInternal(db, async (tx) =>
      sources.create(
        tx,
        { actor: { kind: "user", id: userId } },
        { workspaceId, projectId },
        {
          kind: "message",
          author: "client",
          channelLabel: "WhatsApp",
          receivedAt: new Date(),
          plainText: "Need a bakery site by Friday",
        },
      ),
    );

    const outboxRow = await db
      .selectFrom("outbox")
      .select(["id", "payload"])
      .where("aggregateId", "=", projectId)
      .orderBy("seq", "desc")
      .executeTakeFirstOrThrow();

    const dlqPublished: unknown[] = [];
    const msg = buildKafkaMessage(outboxRow.payload as never);

    const first = await processOneMessage({
      db,
      groupId: `test-router-${randomUUID()}`,
      topic: msg.topic,
      partitionKey: msg.key,
      rawValue: msg.value,
      rawHeaders: msg.headers,
      handler: sourceRouterHandler,
      publishDlq: async (d) => {
        dlqPublished.push(d);
      },
      retryDelaysMs: [1, 1, 1],
    });
    expect(first).toBe("processed");
    expect(dlqPublished).toHaveLength(0);

    const afterFirst = await withInternal(db, (tx) =>
      sources.detail(tx, projectId, src.id),
    );
    expect(afterFirst?.status).toBe("ingested");
    expect(afterFirst?.segments.length).toBeGreaterThanOrEqual(1);

    // Duplicate delivery with the same groupId must be skipped
    const groupId = `test-dup-${randomUUID()}`;
    let calls = 0;
    const counterHandler = async () => {
      calls++;
    };
    expect(
      await processOneMessage({
        db,
        groupId,
        topic: msg.topic,
        partitionKey: msg.key,
        rawValue: msg.value,
        rawHeaders: msg.headers,
        handler: counterHandler,
        publishDlq: async () => {},
        retryDelaysMs: [1, 1, 1],
      }),
    ).toBe("processed");
    expect(
      await processOneMessage({
        db,
        groupId,
        topic: msg.topic,
        partitionKey: msg.key,
        rawValue: msg.value,
        rawHeaders: msg.headers,
        handler: counterHandler,
        publishDlq: async () => {},
        retryDelaysMs: [1, 1, 1],
      }),
    ).toBe("duplicate");
    expect(calls).toBe(1);
  });

  it("retries three times on failure then dead-letters, and dead-letters invalid payloads immediately", async () => {
    const src = await withInternal(db, async (tx) =>
      sources.create(
        tx,
        { actor: { kind: "user", id: userId } },
        { workspaceId, projectId },
        {
          kind: "message",
          author: "client",
          channelLabel: "Email",
          receivedAt: new Date(),
          plainText: "Please quote for 5 pages",
        },
      ),
    );
    const outboxRow = await db
      .selectFrom("outbox")
      .select(["payload"])
      .where("aggregateId", "=", projectId)
      .orderBy("seq", "desc")
      .executeTakeFirstOrThrow();

    const msg = buildKafkaMessage(outboxRow.payload as never);
    const dlqMessages: ReturnType<typeof Object>[] = [];
    let attempts = 0;

    const outcome = await processOneMessage({
      db,
      groupId: `test-fail-${randomUUID()}`,
      topic: msg.topic,
      partitionKey: msg.key,
      rawValue: msg.value,
      rawHeaders: msg.headers,
      handler: async () => {
        attempts++;
        throw Object.assign(new Error("downstream down"), {
          code: "DOWNSTREAM_ERR",
        });
      },
      publishDlq: async (d) => {
        dlqMessages.push(d);
      },
      retryDelaysMs: [5, 5, 5],
    });

    expect(outcome).toBe("dead_lettered");
    expect(attempts).toBe(3);
    expect(dlqMessages).toHaveLength(1);

    // Invalid payload goes straight to DLQ with 0 handler attempts
    const invalidDlq: { value: string }[] = [];
    const badOutcome = await processOneMessage({
      db,
      groupId: `test-invalid-${randomUUID()}`,
      topic: "br.sources",
      partitionKey: projectId,
      rawValue: JSON.stringify({ bad: "envelope" }),
      handler: async () => {
        throw new Error("should not run");
      },
      publishDlq: async (d) => {
        invalidDlq.push(d);
      },
      retryDelaysMs: [5, 5, 5],
    });
    expect(badOutcome).toBe("dead_lettered");
    expect(invalidDlq).toHaveLength(1);
    expect(JSON.parse(invalidDlq[0]!.value).errorCode).toBe("INVALID_EVENT");

    // Record into dead_letter table and mark replayed
    const dlId = await withInternal(db, async (tx) => {
      const row = await deadLetters.record(tx, {
        workspaceId,
        projectId,
        eventId: src.id,
        eventType: "source.created",
        topic: "br.sources",
        consumerGroup: "test-fail",
        partitionKey: projectId,
        envelope: outboxRow.payload as Record<string, unknown>,
        errorCode: "DOWNSTREAM_ERR",
        errorMessage: "downstream down",
        attempts: 3,
        firstFailedAt: new Date(),
      });
      return row.id;
    });
    const replayed = await withInternal(db, (tx) =>
      deadLetters.markReplayed(
        tx,
        { actor: { kind: "user", id: userId } },
        { workspaceId, projectId },
        dlId,
      ),
    );
    expect(replayed?.status).toBe("replayed");
  });

  it("polling relay publishes matching Kafka message format to Redpanda", async () => {
    // Flush any existing unpublished outbox rows
    while ((await runRelayBatch(db, async () => {})) > 0) {}

    await withInternal(db, async (tx) =>
      sources.create(
        tx,
        { actor: { kind: "user", id: userId } },
        { workspaceId, projectId },
        {
          kind: "message",
          author: "client",
          channelLabel: "Slack",
          receivedAt: new Date(),
          plainText: "Need mobile app MVP",
        },
      ),
    );

    const batchMessages: OutgoingKafkaMessage[] = [];
    const kafka = createKafka({
      brokers: ["localhost:19092"],
      clientId: "events-db-test",
    });
    const producer = kafka.producer();
    await producer.connect();
    try {
      const count = await runRelayBatch(db, async (m) => {
        batchMessages.push(m);
        await publishMessage(producer, m);
      });
      expect(count).toBeGreaterThanOrEqual(1);
      const mine = batchMessages.find((m) => m.key === projectId)!;
      expect(mine).toBeDefined();
      expect(mine.topic).toBe("br.sources");
      expect(mine.key).toBe(projectId);
      expect(JSON.parse(mine.headers.eventType)).toBe("source.created");
    } finally {
      await producer.disconnect();
    }
  });
});
