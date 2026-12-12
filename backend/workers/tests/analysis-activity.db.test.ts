import {
  agentRuns,
  briefs,
  clients,
  createDb,
  items,
  projects,
  questions,
  sources,
  withInternal,
  type Db,
} from "@briefready/db";
import { segmentSourceById } from "@briefready/events";
import { createLlmGateway, createScriptedProvider } from "@briefready/llm";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAnalyzeActivity } from "../src/activities/analyze";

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

describe("analysis activity (db)", () => {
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
          name: "Workers Test WS",
          slug: `wk-${randomUUID().slice(0, 8)}`,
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
        { displayName: "Meera", contactEmail: "meera@example.test" },
      );
      const proj = await projects.create(
        tx,
        { actor: { kind: "user", id: userId } },
        workspaceId,
        { clientId: client.id, title: "Bakery Website" },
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

  it("persists verified items, brief, questions, and agent timeline in one transaction, idempotently", async () => {
    const src = await withInternal(db, async (tx) => {
      const created = await sources.create(
        tx,
        { actor: { kind: "user", id: userId } },
        { workspaceId, projectId },
        {
          kind: "message",
          author: "client",
          channelLabel: "WhatsApp",
          receivedAt: new Date(),
          plainText: "Need a bakery website by 15 January 2027.",
        },
      );
      await segmentSourceById(tx, { workspaceId, projectId }, created.id);
      return (await sources.detail(tx, projectId, created.id))!;
    });

    const segId = src.segments[0]!.id;
    const gateway = createLlmGateway({
      primary: createScriptedProvider([
        JSON.stringify({
          projectTypes: ["website"],
          sourceIntent: "new_request",
          language: "en",
        }),
        JSON.stringify({
          findings: [
            {
              slot: "deadline",
              label: "confirmed",
              summary: "Launch by 15 January 2027",
              reason: "Explicit date stated",
              quotes: [{ segmentId: segId, quote: "by 15 January 2027" }],
            },
          ],
        }),
      ]),
    });

    const activity = createAnalyzeActivity({ db, gateway });
    const triggerEventId = randomUUID();

    await activity.analyzeSources({
      workspaceId,
      projectId,
      sourceIds: [src.id],
      triggerEventId,
    });

    // Idempotent rerun with same triggerEventId must not create a second run
    await activity.analyzeSources({
      workspaceId,
      projectId,
      sourceIds: [src.id],
      triggerEventId,
    });

    const [runs, projItems, projQuestions, projBriefs] = await withInternal(
      db,
      (tx) =>
        Promise.all([
          agentRuns.list(tx, projectId),
          items.list(tx, projectId),
          questions.list(tx, projectId),
          briefs.list(tx, projectId),
        ]),
    );

    expect(runs).toHaveLength(1);
    expect(runs[0]!.status).toBe("succeeded");
    expect(runs[0]!.steps.length).toBeGreaterThanOrEqual(8);
    expect(
      projItems.some(
        (i) => i.slot === "deadline" && i.current.label === "confirmed",
      ),
    ).toBe(true);
    expect(projQuestions.length).toBeGreaterThan(0);
    expect(projBriefs).toHaveLength(1);
  });
});
