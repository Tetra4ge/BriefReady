import { EventEnvelope, parseEventPayload } from "@briefready/contracts/v2";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDb, portal, withInternal, withPortal } from "../src";
import { apiUrl, internalUrl } from "./helpers";

describe("portal security (DB)", () => {
  // the API role takes the portal role; seeding and clean-up run as the internal role
  const db = createDb(apiUrl);
  const internalDb = createDb(internalUrl);

  afterAll(async () => {
    await db.destroy();
    await internalDb.destroy();
  });

  it("denies br_portal direct table access and enforces token scoping", async () => {
    await expect(
      withPortal(db, (tx) =>
        sql`select id from public.portal_link limit 1`.execute(tx),
      ),
    ).rejects.toThrow();

    await expect(
      withPortal(db, (tx) =>
        sql`select id from public.project limit 1`.execute(tx),
      ),
    ).rejects.toThrow();

    await expect(
      withPortal(db, (tx) =>
        sql`select id from public.question limit 1`.execute(tx),
      ),
    ).rejects.toThrow();
  });

  it("treats unknown, expired, and revoked tokens as inaccessible", async () => {
    const unknown = await withPortal(db, (tx) =>
      portal.open(tx, "non-existent-token-0000000000000000"),
    );
    expect(unknown?.status).toBe("not_found");

    // Seed workspace, client, project, question, expired link, revoked link, and foreign question
    const seeded = await withInternal(internalDb, async (tx) => {
      const ws = await tx
        .insertInto("workspace")
        .values({ name: "Portal Sec Test", slug: `portal-sec-${Date.now()}` })
        .returning("id")
        .executeTakeFirstOrThrow();

      const client = await tx
        .insertInto("client")
        .values({ workspaceId: ws.id, displayName: "Client Sec" })
        .returning("id")
        .executeTakeFirstOrThrow();

      const projA = await tx
        .insertInto("project")
        .values({
          workspaceId: ws.id,
          clientId: client.id,
          title: "Project A",
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      const projB = await tx
        .insertInto("project")
        .values({
          workspaceId: ws.id,
          clientId: client.id,
          title: "Project B",
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      const qA = await tx
        .insertInto("question")
        .values({
          workspaceId: ws.id,
          projectId: projA.id,
          text: "Deadline?",
          why: "Schedule",
          textSource: "template",
          score: 10,
          tier: "ask_first",
          status: "draft",
          position: 0,
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      const qB = await tx
        .insertInto("question")
        .values({
          workspaceId: ws.id,
          projectId: projB.id,
          text: "Secret question B?",
          why: "Other project",
          textSource: "template",
          score: 10,
          tier: "ask_first",
          status: "draft",
          position: 0,
        })
        .returning("id")
        .executeTakeFirstOrThrow();

      const cause = {
        actor: { kind: "system" as const, id: "test" },
        traceParent: "00-00000000000000000000000000000000-0000000000000001-01",
      };
      const scopeA = { workspaceId: ws.id, projectId: projA.id };

      const expired = await portal.createLink(tx, cause, scopeA, {
        questionIds: [qA.id],
        expiresAt: new Date(Date.now() - 60_000),
      });

      const revoked = await portal.createLink(tx, cause, scopeA, {
        questionIds: [qA.id],
        expiresAt: new Date(Date.now() + 3_600_000),
      });
      await portal.revoke(tx, cause, scopeA, revoked.id);

      const valid = await portal.createLink(tx, cause, scopeA, {
        questionIds: [qA.id],
        expiresAt: new Date(Date.now() + 3_600_000),
      });

      return {
        workspaceId: ws.id,
        expiredToken: expired.token,
        revokedToken: revoked.token,
        validToken: valid.token,
        qAId: qA.id,
        qBId: qB.id,
      };
    });

    try {
      // Expired link
      const expiredOpen = await withPortal(db, (tx) =>
        portal.open(tx, seeded.expiredToken),
      );
      expect(expiredOpen?.status).toBe("expired");
      await expect(
        withPortal(db, (tx) =>
          portal.submit(tx, seeded.expiredToken, [
            { questionId: seeded.qAId, text: "20 December" },
          ]),
        ),
      ).rejects.toThrow();

      // Revoked link
      const revokedOpen = await withPortal(db, (tx) =>
        portal.open(tx, seeded.revokedToken),
      );
      expect(revokedOpen?.status).toBe("expired");
      await expect(
        withPortal(db, (tx) =>
          portal.submit(tx, seeded.revokedToken, [
            { questionId: seeded.qAId, text: "20 December" },
          ]),
        ),
      ).rejects.toThrow();

      // A question outside this link is ignored: no answer, no source
      const foreign = await withPortal(db, (tx) =>
        portal.submit(tx, seeded.validToken, [
          { questionId: seeded.qBId, text: "Leak attempt" },
        ]),
      );
      expect(foreign.answerCount).toBe(0);
      expect(foreign.sourceId).toBeNull();
      const leaked = await withInternal(internalDb, (tx) =>
        tx
          .selectFrom("question")
          .select("status")
          .where("id", "=", seeded.qBId)
          .executeTakeFirstOrThrow(),
      );
      expect(leaked.status).not.toBe("answered");

      // Valid token records opened_at and emits portal.opened exactly once
      const firstOpen = await withPortal(db, (tx) =>
        portal.open(tx, seeded.validToken),
      );
      expect(firstOpen?.status).toBe("active");
      await withPortal(db, (tx) => portal.open(tx, seeded.validToken));

      const openedEvents = await withInternal(internalDb, (tx) =>
        tx
          .selectFrom("outbox")
          .select("id")
          .where("workspaceId", "=", seeded.workspaceId)
          .where("eventType", "=", "portal.opened")
          .execute(),
      );
      expect(openedEvents).toHaveLength(1);

      // opening and submitting write valid event envelopes
      const submitted = await withPortal(db, (tx) =>
        portal.submit(tx, seeded.validToken, [
          { questionId: seeded.qAId, text: "20 December" },
        ]),
      );
      expect(submitted.answerCount).toBe(1);
      const written = await withInternal(internalDb, (tx) =>
        tx
          .selectFrom("outbox")
          .select(["eventType", "payload", "topic"])
          .where("workspaceId", "=", seeded.workspaceId)
          .execute(),
      );
      expect(written.map((e) => e.eventType).sort()).toEqual([
        "portal.opened",
        "portal.submitted",
        "source.created",
      ]);
      for (const row of written) {
        const envelope = EventEnvelope.parse(row.payload);
        expect(envelope.event_type).toBe(row.eventType);
        expect(envelope.actor.kind).toBe("client");
        parseEventPayload(row.eventType as never, envelope.payload);
        expect(row.topic).toBe(
          row.eventType.startsWith("source") ? "br.sources" : "br.client",
        );
      }
    } finally {
      await withInternal(internalDb, (tx) =>
        tx
          .deleteFrom("workspace")
          .where("id", "=", seeded.workspaceId)
          .execute(),
      );
    }
  });
});
