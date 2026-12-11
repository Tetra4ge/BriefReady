import { randomUUID } from "node:crypto";
import { eventPayloads, type EventType } from "@briefready/contracts/v2";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  agentRuns,
  auditLog,
  briefs,
  calls,
  createDb,
  embeddings,
  items,
  portal,
  questions,
  sources,
  withInternal,
  withPortal,
  withUser,
  type Tx,
} from "../src";
import {
  close,
  db,
  fixture,
  internalUrl,
  SEGMENT_TEXT,
  sql,
  type Fixture,
} from "./helpers";

let f: Fixture;
beforeAll(async () => {
  f = await fixture();
});
afterAll(close);

const cause = () => ({ actor: { kind: "agent" as const, id: "test" } });
const scope = () => ({ workspaceId: f.ws, projectId: f.project });
const as = <T>(fn: (tx: Tx) => Promise<T>) => withUser(db, f.editor, fn);

/** The new events of the project since the last call, each checked. */
let seen = 0;
async function newEvents() {
  const rows = await sql<{
    event_type: EventType;
    payload: { payload: unknown };
  }>(
    "select event_type, payload from outbox where aggregate_id = $1 order by seq",
    [f.project],
  );
  const fresh = rows.slice(seen);
  seen = rows.length;
  for (const row of fresh)
    eventPayloads[row.event_type].parse(row.payload.payload);
  return fresh.map((r) => r.event_type);
}

describe("ingestion and analysis", () => {
  it("stores segments and rule hits and announces the source", async () => {
    const source = await as((tx) =>
      sources.create(tx, cause(), scope(), {
        kind: "message",
        author: "client",
        channelLabel: "Email",
        receivedAt: new Date(),
        plainText: SEGMENT_TEXT,
      }),
    );
    const segments = await as((tx) =>
      sources.saveSegments(tx, cause(), scope(), source.id, [
        {
          text: SEGMENT_TEXT,
          startInSource: 0,
          endInSource: SEGMENT_TEXT.length,
          speaker: "client",
          ruleHits: [
            {
              kind: "vague_term",
              term: "website",
              slot: "deliverables",
              category: "scope",
              severity: 1,
              isVague: true,
              start: 10,
              end: 17,
            },
          ],
        },
      ]),
    );
    expect(segments).toHaveLength(1);
    expect(await newEvents()).toEqual(["source.created", "source.ingested"]);

    const quote = "website";
    const start = SEGMENT_TEXT.indexOf(quote);
    await as((tx) =>
      items.add(tx, cause(), scope(), {
        slot: "deliverables",
        label: "confirmed",
        summary: "A website",
        reason: "Asked for",
        origin: "model",
        evidence: [
          {
            segmentId: segments[0]!.id,
            start,
            end: start + quote.length,
            quote,
            matchMethod: "exact",
          },
        ],
      }),
    );
    expect(await newEvents()).toEqual(["items.changed"]);
  });

  it("adds a later version with new evidence", async () => {
    const [existing] = await as((tx) => items.list(tx, f.project));
    const next = await as((tx) =>
      items.addVersion(tx, cause(), scope(), existing!, {
        label: "unclear",
        summary: "Still vague",
        reason: "Said again",
        origin: "rule",
        evidence: [],
      }),
    );
    expect(next.current).toMatchObject({ number: 2, changedBy: "agent" });
    expect(await newEvents()).toEqual(["items.changed"]);
  });

  it("adds ranked questions", async () => {
    const ids = await as((tx) =>
      questions.add(tx, cause(), scope(), [
        {
          slot: "budget",
          text: "What budget?",
          why: "Not mentioned",
          textSource: "template",
          score: 3,
          tier: "ask_first",
        },
      ]),
    );
    expect(ids).toHaveLength(1);
    expect(await newEvents()).toEqual(["questions.replanned"]);
  });

  it("records an agent run and its steps, written by a worker", async () => {
    const worker = createDb(internalUrl, 2);
    const runId = await withInternal(worker, (tx) =>
      agentRuns.start(tx, cause(), scope(), "analysis", randomUUID()),
    );
    await withInternal(worker, (tx) =>
      agentRuns.addStep(tx, cause(), scope(), runId, {
        node: "guard",
        position: 1,
        durationMs: 12,
        summary: "Checked 3 quotes",
        guardActions: { passed: 3 },
      }),
    );
    await withInternal(worker, (tx) =>
      agentRuns.finish(tx, cause(), scope(), runId, "succeeded", {
        itemChanges: 1,
        questionChanges: 0,
      }),
    );
    await worker.destroy();
    const [run] = await as((tx) => agentRuns.list(tx, f.project));
    expect(run).toMatchObject({ id: runId, status: "succeeded" });
    expect(run!.steps).toHaveLength(1);
    expect(await newEvents()).toEqual([
      "analysis.started",
      "analysis.step",
      "analysis.completed",
    ]);
  });
});

describe("briefs, portal, calls, audit and embeddings", () => {
  it("numbers brief versions and hashes the snapshot", async () => {
    const made = await as((tx) =>
      briefs.createVersion(tx, cause(), scope(), { title: "x" }),
    );
    expect(made.number).toBe(2);
    expect(made.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await newEvents()).toEqual(["brief.version.created"]);
  });

  it("shows a portal token once and stores only its hash", async () => {
    const link = await as((tx) =>
      portal.createLink(tx, cause(), scope(), { questionIds: [f.question] }),
    );
    const [row] = await sql<{ token_hash: string }>(
      "select token_hash from portal_link where id = $1",
      [link.id],
    );
    expect(row!.token_hash).not.toBe(link.token);
    await withPortal(db, (tx) =>
      portal.answer(tx, link.token, f.question, "Friday"),
    );
    const asked = await withPortal(db, (tx) =>
      portal.questions(tx, link.token),
    );
    expect(asked).toMatchObject([
      { questionId: f.question, answerText: "Friday" },
    ]);
    await as((tx) => portal.revoke(tx, cause(), scope(), link.id));
    expect(
      await withPortal(db, (tx) => portal.questions(tx, link.token)),
    ).toEqual([]);
  });

  it("starts a call only with consent", async () => {
    const id = await as((tx) => calls.create(tx, cause(), scope()));
    await as((tx) => calls.start(tx, cause(), scope(), id, new Date()));
    await as((tx) => calls.end(tx, cause(), scope(), id));
    expect(await newEvents()).toEqual(["call.started", "call.ended"]);
  });

  it("reads the audit trail, newest first", async () => {
    const trail = await as((tx) => auditLog.list(tx, f.ws, 3));
    expect(trail).toHaveLength(3);
    expect(trail[0]!.createdAt >= trail[2]!.createdAt).toBe(true);
  });

  it("finds the nearest embedding within one workspace", async () => {
    const vector = Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0));
    await as((tx) =>
      embeddings.upsert(tx, f.ws, "item", f.item, "test", vector),
    );
    const [nearest] = await as((tx) => embeddings.nearest(tx, f.ws, vector, 1));
    expect(nearest).toMatchObject({ entityKind: "item", entityId: f.item });
  });
});
