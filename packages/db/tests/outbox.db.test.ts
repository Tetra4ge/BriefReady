import {
  eventPayloads,
  topicFor,
  type EventType,
} from "@briefready/contracts/v2";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser, writeEvent } from "../src";
import { close, db, fixture, sql, type Fixture } from "./helpers";

let a: Fixture;
beforeAll(async () => {
  a = await fixture();
});
afterAll(close);

const rows = (project: string) =>
  sql<{ id: string; topic: string; payload: Record<string, unknown> }>(
    "select id, topic, payload from outbox where aggregate_id = $1 order by seq",
    [project],
  );

describe("outbox writer", () => {
  const event = () => ({
    type: "source.created" as const,
    workspaceId: a.ws,
    projectId: a.project,
    actor: { kind: "user" as const, id: a.editor },
    payload: {
      sourceId: a.source,
      kind: "message" as const,
      author: "client" as const,
    },
  });

  it("stores the complete envelope under the right topic", async () => {
    await withUser(db, a.editor, (tx) => writeEvent(tx, event()));
    const [row] = await rows(a.project);
    expect(row!.topic).toBe("br.sources");
    expect(row!.payload).toMatchObject({
      event_id: row!.id,
      event_type: "source.created",
      schema_version: 1,
      workspace_id: a.ws,
      project_id: a.project,
      actor: { kind: "user", id: a.editor },
      payload: { sourceId: a.source },
    });
    expect(row!.payload["occurred_at"]).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it("aborts the transaction on an invalid payload", async () => {
    const before = (await rows(a.project)).length;
    await expect(
      withUser(db, a.editor, async (tx) => {
        await writeEvent(tx, event());
        await writeEvent(tx, {
          ...event(),
          payload: { sourceId: "no" } as never,
        });
      }),
    ).rejects.toThrow();
    expect(await rows(a.project)).toHaveLength(before);
  });

  it("agrees with the contract about every topic", async () => {
    for (const type of Object.keys(eventPayloads) as EventType[]) {
      const [row] = await sql<{ topic: string }>(
        "select br_topic($1) as topic",
        [type],
      );
      expect(row!.topic, type).toBe(topicFor(type));
    }
  });
});
