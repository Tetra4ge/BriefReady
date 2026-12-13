import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  briefs,
  changeRequests,
  items,
  portal,
  withPortal,
  withUser,
  type Tx,
} from "../src";
import { close, db, fixture, sql, type Fixture } from "./helpers";

let f: Fixture;
beforeAll(async () => {
  f = await fixture();
});
afterAll(close);

const cause = () => ({ actor: { kind: "user" as const, id: f.editor } });
const scope = () => ({ workspaceId: f.ws, projectId: f.project });
const as = <T>(fn: (tx: Tx) => Promise<T>) => withUser(db, f.editor, fn);
const snapshot = (deadline: string) => ({
  brief: {
    sections: [
      { id: "timeline", fields: [{ id: "deadline", value: deadline }] },
    ],
  },
  checklist: [],
  items: [],
});
const projectRow = async () =>
  (
    await sql<{ status: string; signed_brief_version: number | null }>(
      "select status, signed_brief_version from project where id = $1",
      [f.project],
    )
  )[0]!;

async function sendNew(deadline: string) {
  const version = await as((tx) =>
    briefs.createVersion(tx, cause(), scope(), snapshot(deadline)),
  );
  const link = await as((tx) => briefs.send(tx, cause(), scope(), version));
  return { version, link };
}

describe("sending a brief for signature", () => {
  it("makes a sign link tied to the version's content hash and waits for the client", async () => {
    const { version, link } = await sendNew("20 December 2026");
    const [row] = await sql<{ content_hash: string; brief_version_id: string }>(
      "select content_hash, brief_version_id from portal_link where id = $1",
      [link.id],
    );
    expect(row).toEqual({
      content_hash: version.contentHash,
      brief_version_id: version.id,
    });
    expect((await projectRow()).status).toBe("awaiting_signature");
    const [sent] = await sql<{ status: string }>(
      "select status from brief_version where id = $1",
      [version.id],
    );
    expect(sent!.status).toBe("sent");
    const events = await sql<{ event_type: string }>(
      "select event_type from outbox where aggregate_id = $1 and event_type like 'brief.%'",
      [f.project],
    );
    expect(events.map((e) => e.event_type)).toContain("brief.sent");
  });
});

describe("signing", () => {
  it("shows the client the brief that is ready to sign", async () => {
    const { version, link } = await sendNew("21 December 2026");
    const page = await withPortal(db, (tx) =>
      portal.briefForSigning(tx, link.token),
    );
    expect(page.state).toBe("ready");
    expect(page.versionNumber).toBe(version.number);
    expect(page.contentHash).toBe(version.contentHash);
  });

  it("signs once: the version, the project and the link all move", async () => {
    const { version, link } = await sendNew("22 December 2026");
    const signed = await withPortal(db, (tx) =>
      portal.sign(tx, link.token, "  Asha Rao  "),
    );
    expect(signed.versionNumber).toBe(version.number);
    const [row] = await sql<{
      status: string;
      signed_by_name: string;
      signed_at: Date | null;
    }>(
      "select status, signed_by_name, signed_at from brief_version where id = $1",
      [version.id],
    );
    expect(row).toMatchObject({ status: "signed", signed_by_name: "Asha Rao" });
    expect(row!.signed_at).not.toBeNull();
    expect(await projectRow()).toEqual({
      status: "signed",
      signed_brief_version: version.number,
    });
    const events = await sql<{ event_type: string }>(
      "select event_type from outbox where aggregate_id = $1 and event_type = 'brief.signed'",
      [f.project],
    );
    expect(events.length).toBeGreaterThan(0);
    const audit = await sql(
      "select 1 from audit_event where entity = 'brief_version' and entity_id = $1 and action = 'sign'",
      [version.id],
    );
    expect(audit).toHaveLength(1);
    await expect(
      withPortal(db, (tx) => portal.sign(tx, link.token, "Asha Rao")),
    ).rejects.toThrow(/already signed/);
  });

  it("needs a name", async () => {
    const { link } = await sendNew("23 December 2026");
    await expect(
      withPortal(db, (tx) => portal.sign(tx, link.token, "   ")),
    ).rejects.toThrow(/name is required/);
  });

  it("turns the comment into a client source", async () => {
    const { link } = await sendNew("24 December 2026");
    await withPortal(db, (tx) =>
      portal.sign(tx, link.token, "Asha Rao", "Please keep the logo small."),
    );
    const found = await sql<{ plain_text: string; author: string }>(
      "select plain_text, author from source where project_id = $1 and channel_label = 'Brief signature comment'",
      [f.project],
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ author: "client" });
    expect(found[0]!.plain_text).toContain("Please keep the logo small.");
  });
});

describe("a brief that changed after it was sent", () => {
  it("cannot be signed from the old link", async () => {
    const { link } = await sendNew("25 December 2026");
    await as((tx) =>
      briefs.createVersion(tx, cause(), scope(), snapshot("26 December 2026")),
    );
    const page = await withPortal(db, (tx) =>
      portal.briefForSigning(tx, link.token),
    );
    expect(page.state).toBe("outdated");
    await expect(
      withPortal(db, (tx) => portal.sign(tx, link.token, "Asha Rao")),
    ).rejects.toThrow(/This brief changed; ask for the latest link/);
  });
});

describe("immutability", () => {
  it("never lets a signed version change", async () => {
    const { version, link } = await sendNew("27 December 2026");
    await withPortal(db, (tx) => portal.sign(tx, link.token, "Asha Rao"));
    for (const change of [
      "snapshot = '{}'::jsonb",
      "content_hash = 'x'",
      "signed_by_name = 'Someone else'",
      "status = 'draft'",
    ]) {
      await expect(
        sql(`update brief_version set ${change} where id = $1`, [version.id]),
      ).rejects.toThrow(/signed brief version cannot be changed/);
    }
  });

  it("freezes the content of a sent version", async () => {
    const { version } = await sendNew("28 December 2026");
    await expect(
      sql("update brief_version set snapshot = '{}'::jsonb where id = $1", [
        version.id,
      ]),
    ).rejects.toThrow(/sent brief version cannot be changed/);
  });

  it("supersedes the earlier signed version when a new one is signed", async () => {
    const first = await sendNew("29 December 2026");
    await withPortal(db, (tx) => portal.sign(tx, first.link.token, "Asha Rao"));
    const second = await sendNew("30 December 2026");
    await withPortal(db, (tx) =>
      portal.sign(tx, second.link.token, "Asha Rao"),
    );
    const [old] = await sql<{ status: string }>(
      "select status from brief_version where id = $1",
      [first.version.id],
    );
    expect(old!.status).toBe("superseded");
    expect((await as((tx) => briefs.latestSigned(tx, f.project)))?.id).toBe(
      second.version.id,
    );
  });
});

describe("change requests", () => {
  async function held(summary: string) {
    const existing = (await as((tx) => items.list(tx, f.project)))[0]!;
    const segment = (
      await sql<{ id: string }>(
        "select id from segment where source_id in (select id from source where project_id = $1) limit 1",
        [f.project],
      )
    )[0]!.id;
    return as((tx) =>
      items.addHeldVersion(tx, cause(), scope(), existing.id, {
        label: "confirmed",
        summary,
        reason: "Proposed after signing",
        origin: "model",
        evidence: [
          {
            segmentId: segment,
            start: 0,
            end: 7,
            quote: "We need",
            matchMethod: "exact",
          },
        ],
      }),
    );
  }

  it("keeps the proposed value beside the signed one and never makes it current", async () => {
    const existing = (await as((tx) => items.list(tx, f.project)))[0]!;
    const { itemVersionId } = await held("22 December 2026");
    const after = (await as((tx) => items.list(tx, f.project)))[0]!;
    expect(after.current.id).toBe(existing.current.id);
    expect(after.current.id).not.toBe(itemVersionId);
    // a later revision still gets a fresh number
    await as((tx) =>
      items.revise(tx, cause(), scope(), after, after.revision, {
        label: "unclear",
      }),
    );
    const history = await as((tx) => items.history(tx, existing.id));
    expect(new Set(history.map((h) => h.number)).size).toBe(history.length);
  });

  it("raises, lists, and decides once, with audit and events", async () => {
    const { evidenceIds } = await held("a blog");
    const id = await as((tx) =>
      changeRequests.raise(tx, cause(), scope(), {
        againstVersion: 1,
        kind: "addition",
        slot: "deadline",
        evidenceId: evidenceIds[0]!,
        signedValue: "20 December 2026",
        impactNote: "Adds a blog to the signed scope.",
      }),
    );
    const open = await as((tx) => changeRequests.list(tx, f.project, "open"));
    expect(open.map((c) => c.id)).toContain(id);
    expect(open.find((c) => c.id === id)).toMatchObject({
      kind: "addition",
      evidenceQuote: "We need",
      proposedValue: "a blog",
    });
    expect(
      await as((tx) => changeRequests.openCount(tx, f.project)),
    ).toBeGreaterThan(0);

    const decided = await as((tx) =>
      changeRequests.decide(tx, cause(), scope(), id, "rejected"),
    );
    expect(decided?.status).toBe("rejected");
    expect(
      await as((tx) =>
        changeRequests.decide(tx, cause(), scope(), id, "accepted"),
      ),
    ).toBeUndefined();
    const events = await sql<{ event_type: string }>(
      "select event_type from outbox where aggregate_id = $1 and event_type like 'changerequest.%' order by seq",
      [f.project],
    );
    expect(events.map((e) => e.event_type)).toEqual(
      expect.arrayContaining(["changerequest.raised", "changerequest.decided"]),
    );
  });
});
