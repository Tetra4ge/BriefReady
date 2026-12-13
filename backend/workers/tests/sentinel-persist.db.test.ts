import type { AnalysisOutput, SentinelOutput } from "@briefready/agents";
import {
  changeRequests,
  clients,
  createDb,
  items,
  projects,
  sources,
  withInternal,
  type Db,
} from "@briefready/db";
import { segmentSourceById } from "@briefready/events";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { persistSentinel } from "../src/activities/sentinel";

const url = () => {
  const vars = Object.fromEntries(
    readFileSync(
      new URL("../../../infra/compose/.env", import.meta.url),
      "utf8",
    )
      .trim()
      .split("\n")
      .map((l) => l.split("=")),
  );
  return `postgresql://br_internal:${vars.INTERNAL_DB_PASSWORD}@127.0.0.1:54322/postgres`;
};

describe("persistSentinel (db)", () => {
  let db: Db;
  const userId = randomUUID();
  const cause = { actor: { kind: "agent" as const, id: "scope-sentinel" } };
  let scope: { workspaceId: string; projectId: string };

  beforeAll(async () => {
    db = createDb(url());
    scope = await withInternal(db, async (tx) => {
      const ws = await tx
        .insertInto("workspace")
        .values({ name: "Sentinel WS", slug: `se-${randomUUID().slice(0, 8)}` })
        .returning("id")
        .executeTakeFirstOrThrow();
      await tx
        .insertInto("workspaceSettings")
        .values({ workspaceId: ws.id })
        .execute();
      const client = await clients.create(
        tx,
        { actor: { kind: "user", id: userId } },
        ws.id,
        { displayName: "Meera" },
      );
      const project = await projects.create(
        tx,
        { actor: { kind: "user", id: userId } },
        ws.id,
        { clientId: client.id, title: "Bakery" },
      );
      return { workspaceId: ws.id, projectId: project.id };
    });
  });

  afterAll(async () => {
    await withInternal(db, (tx) =>
      tx.deleteFrom("workspace").where("id", "=", scope.workspaceId).execute(),
    );
    await db.destroy();
  });

  it("keeps the signed value, holds the proposal with the client's words, and raises a change request", async () => {
    const text = "Actually make it 22 January 2027.";
    const { itemId, segmentId } = await withInternal(db, async (tx) => {
      const first = await sources.create(tx, cause, scope, {
        kind: "message",
        author: "client",
        channelLabel: "WhatsApp",
        receivedAt: new Date(),
        plainText: "Launch by 15 January 2027.",
      });
      await segmentSourceById(tx, scope, first.id);
      const firstSegment = (await sources.detail(
        tx,
        scope.projectId,
        first.id,
      ))!.segments[0]!;
      const item = await items.add(tx, cause, scope, {
        slot: "deadline",
        label: "confirmed",
        summary: "Launch by 15 January 2027",
        reason: "Explicit date",
        origin: "model",
        evidence: [
          {
            segmentId: firstSegment.id,
            start: 10,
            end: 25,
            quote: "15 January 2027",
            matchMethod: "exact",
          },
        ],
      });
      const later = await sources.create(tx, cause, scope, {
        kind: "message",
        author: "client",
        channelLabel: "WhatsApp",
        receivedAt: new Date(),
        plainText: text,
      });
      await segmentSourceById(tx, scope, later.id);
      const laterSegment = (await sources.detail(
        tx,
        scope.projectId,
        later.id,
      ))!.segments[0]!;
      return { itemId: item.id, segmentId: laterSegment.id };
    });

    const analysed = {
      verifiedFindings: [
        {
          slot: "deadline",
          label: "confirmed",
          summary: "22 January 2027",
          reason: "client changed it",
          evidence: [
            {
              segmentId,
              quote: "22 January 2027",
              startInSegment: 17,
              endInSegment: 32,
              matchMethod: "exact",
            },
          ],
        },
      ],
    } as unknown as AnalysisOutput;
    const sentinel: SentinelOutput = {
      raised: [
        {
          slot: "deadline",
          kind: "change",
          evidenceRef: "0",
          quote: text,
          proposedValue: "22 January 2027",
          signedValue: "Launch by 15 January 2027",
          impactNote: "Moves the signed deadline.",
        },
      ],
      asks: [],
      clarifications: 0,
      degraded: false,
      accounting: [],
    };

    await withInternal(db, (tx) =>
      persistSentinel(tx, cause, scope, 1, sentinel, analysed),
    );

    await withInternal(db, async (tx) => {
      const open = await changeRequests.list(tx, scope.projectId, "open");
      expect(open).toHaveLength(1);
      expect(open[0]).toMatchObject({
        kind: "change",
        slot: "deadline",
        againstVersion: 1,
        signedValue: "Launch by 15 January 2027",
        evidenceQuote: "22 January 2027",
        proposedValue: "22 January 2027",
        impactNote: "Moves the signed deadline.",
      });
      const item = await items.get(tx, scope.projectId, itemId);
      expect(item!.current.summary).toBe("Launch by 15 January 2027");
    });
  });
});
