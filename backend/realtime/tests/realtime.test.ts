import { describe, expect, it, vi } from "vitest";
import {
  consumeTicket,
  createPubSub,
  eventToDiff,
  getMissedDiffs,
  handleRealtimeEvent,
  issueTicket,
  nextProjectVersion,
  recordProjectDiff,
  type RedisPubClient,
  type RedisSubClient,
  type TicketStore,
  type VersionStore,
} from "../src";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const WORKSPACE_ID = "22222222-2222-4222-8222-222222222222";
const PROJECT_ID = "33333333-3333-4333-8333-333333333333";
const EVENT_ID = "44444444-4444-4444-8444-444444444444";
const SOURCE_ID = "55555555-5555-4555-8555-555555555555";
const ITEM_ID = "66666666-6666-4666-8666-666666666666";

function createMemoryTicketStore(): TicketStore {
  const map = new Map<string, string>();
  return {
    async set(key, value) {
      map.set(key, value);
      return "OK";
    },
    async getdel(key) {
      const value = map.get(key) ?? null;
      map.delete(key);
      return value;
    },
    async get(key) {
      return map.get(key) ?? null;
    },
    async del(key) {
      return map.delete(key) ? 1 : 0;
    },
  };
}

function createMemoryVersionStore(): VersionStore {
  const counters = new Map<string, number>();
  const sortedSets = new Map<string, Array<{ score: number; member: string }>>();
  return {
    async incr(key) {
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      return next;
    },
    async get(key) {
      const val = counters.get(key);
      return val === undefined ? null : String(val);
    },
    async expire() {
      return 1;
    },
    async zadd(key, score, member) {
      const list = sortedSets.get(key) ?? [];
      list.push({ score, member });
      list.sort((a, b) => a.score - b.score);
      sortedSets.set(key, list);
      return 1;
    },
    async zremrangebyscore(key, min, max) {
      const list = sortedSets.get(key) ?? [];
      const minVal = min === "-inf" ? -Infinity : Number(min);
      const maxVal = max === "+inf" ? Infinity : Number(max);
      const kept = list.filter((e) => e.score < minVal || e.score > maxVal);
      const removed = list.length - kept.length;
      sortedSets.set(key, kept);
      return removed;
    },
    async zrange(key) {
      return (sortedSets.get(key) ?? []).map((e) => e.member);
    },
  };
}

function createMemoryBroker() {
  const listeners = new Map<
    string,
    Set<(channel: string, message: string) => void>
  >();
  const createClient = (): RedisPubClient & RedisSubClient => {
    const own = new Map<string, (channel: string, message: string) => void>();
    return {
      async publish(channel, message) {
        const set = listeners.get(channel);
        if (!set) return 0;
        for (const fn of set) fn(channel, message);
        return set.size;
      },
      async subscribe(channel) {
        let set = listeners.get(channel);
        if (!set) {
          set = new Set();
          listeners.set(channel, set);
        }
        for (const fn of own.values()) set.add(fn);
        return set.size;
      },
      async unsubscribe(channel) {
        const set = listeners.get(channel);
        if (!set) return 0;
        for (const fn of own.values()) set.delete(fn);
        return set.size;
      },
      on(event, listener) {
        if (event !== "message") return;
        own.set(String(listener), listener);
        for (const set of listeners.values()) set.add(listener);
      },
      off(event, listener) {
        if (event !== "message") return;
        own.delete(String(listener));
        for (const set of listeners.values()) set.delete(listener);
      },
    };
  };
  return { createClient };
}

describe("tickets", () => {
  it("issues and consumes a ticket exactly once", async () => {
    const store = createMemoryTicketStore();
    const { ticket, expiresInSeconds } = await issueTicket(store, {
      userId: USER_ID,
      workspaceId: WORKSPACE_ID,
    });

    expect(expiresInSeconds).toBe(60);
    const first = await consumeTicket(store, ticket);
    expect(first?.userId).toBe(USER_ID);
    expect(first?.workspaceId).toBe(WORKSPACE_ID);

    const second = await consumeTicket(store, ticket);
    expect(second).toBeNull();
  });

  it("rejects missing or short tickets", async () => {
    const store = createMemoryTicketStore();
    expect(await consumeTicket(store, null)).toBeNull();
    expect(await consumeTicket(store, "short")).toBeNull();
  });
});

describe("eventToDiff", () => {
  it("maps events across topics without client text", () => {
    const envelope = {
      event_id: EVENT_ID,
      event_type: "items.changed",
      schema_version: 1,
      project_id: PROJECT_ID,
      workspace_id: WORKSPACE_ID,
      occurred_at: "2026-12-12T12:00:00.000Z",
      actor: { kind: "agent" as const, id: "extractor" },
      trace_parent: "00-00000000000000000000000000000000-0000000000000001-01",
      payload: {},
    };

    const diff = eventToDiff(
      envelope,
      "items.changed",
      { items: [{ itemId: ITEM_ID, from: "unclear", to: "confirmed" }] },
      3,
    );

    expect(diff).toEqual({
      projectId: PROJECT_ID,
      kind: "item",
      ids: [ITEM_ID],
      versions: { event: 3 },
      hint: "refetch",
      eventId: EVENT_ID,
      eventType: "items.changed",
      eventVersion: 3,
      occurredAt: "2026-12-12T12:00:00.000Z",
    });
  });

  it("skips events without project_id", () => {
    const envelope = {
      event_id: EVENT_ID,
      event_type: "source.created",
      schema_version: 1,
      project_id: null,
      workspace_id: WORKSPACE_ID,
      occurred_at: "2026-12-12T12:00:00.000Z",
      actor: { kind: "user" as const, id: USER_ID },
      trace_parent: "00-00000000000000000000000000000000-0000000000000001-01",
      payload: {},
    };

    expect(
      eventToDiff(
        envelope,
        "source.created",
        { sourceId: SOURCE_ID, kind: "message", author: "client" },
        1,
      ),
    ).toBeNull();
  });
});

describe("versions and resume", () => {
  it("replays missed diffs within retention and emits refetch_all after pruning", async () => {
    const store = createMemoryVersionStore();
    const t0 = Date.parse("2026-12-12T10:00:00.000Z");

    const v1 = await nextProjectVersion(store, PROJECT_ID);
    await recordProjectDiff(
      store,
      {
        projectId: PROJECT_ID,
        kind: "source",
        ids: [SOURCE_ID],
        versions: { event: v1 },
        hint: "refetch",
        eventId: EVENT_ID,
        eventType: "source.created",
        eventVersion: v1,
        occurredAt: new Date(t0).toISOString(),
      },
      { retentionSeconds: 3600, nowMs: t0 },
    );

    const v2 = await nextProjectVersion(store, PROJECT_ID);
    await recordProjectDiff(
      store,
      {
        projectId: PROJECT_ID,
        kind: "source",
        ids: [SOURCE_ID],
        versions: { event: v2 },
        hint: "refetch",
        eventId: EVENT_ID,
        eventType: "source.ingested",
        eventVersion: v2,
        occurredAt: new Date(t0 + 2 * 3600 * 1000).toISOString(),
      },
      { retentionSeconds: 3600, nowMs: t0 + 2 * 3600 * 1000 },
    );

    const caughtUp = await getMissedDiffs(store, PROJECT_ID, 2);
    expect(caughtUp).toEqual({ status: "ok", latestVersion: 2, diffs: [] });

    const incremental = await getMissedDiffs(store, PROJECT_ID, 1);
    expect(incremental.status).toBe("ok");
    if (incremental.status === "ok") {
      expect(incremental.diffs).toHaveLength(1);
      expect(incremental.diffs[0]?.eventVersion).toBe(2);
    }

    const stale = await getMissedDiffs(store, PROJECT_ID, 0);
    expect(stale).toEqual({ status: "refetch_all", latestVersion: 2 });
  });
});

describe("pubsub fan-out across instances", () => {
  it("delivers a diff published on instance B to a subscriber on instance A", async () => {
    const broker = createMemoryBroker();
    const receivedA = vi.fn();
    const pubsubA = createPubSub(
      broker.createClient(),
      broker.createClient(),
      receivedA,
    );
    const pubsubB = createPubSub(
      broker.createClient(),
      broker.createClient(),
      () => {},
    );

    await pubsubA.retainProject(PROJECT_ID);

    const versionStore = createMemoryVersionStore();
    const rawEnvelope = JSON.stringify({
      event_id: EVENT_ID,
      event_type: "source.ingested",
      schema_version: 1,
      project_id: PROJECT_ID,
      workspace_id: WORKSPACE_ID,
      occurred_at: "2026-12-12T12:00:00.000Z",
      actor: { kind: "system", id: "segmenter" },
      trace_parent: "00-00000000000000000000000000000000-0000000000000001-01",
      payload: { sourceId: SOURCE_ID, segmentCount: 4, ruleHitCount: 2 },
    });

    await handleRealtimeEvent(rawEnvelope, undefined, {
      versionStore,
      publishDiff: pubsubB.publishDiff,
    });

    expect(receivedA).toHaveBeenCalledTimes(1);
    expect(receivedA.mock.calls[0]?.[0]).toMatchObject({
      projectId: PROJECT_ID,
      kind: "source",
      eventType: "source.ingested",
      eventVersion: 1,
      hint: "refetch",
    });

    await pubsubA.close();
    await pubsubB.close();
  });
});
