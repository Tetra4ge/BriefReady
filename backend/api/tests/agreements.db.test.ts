import {
  close as closeDb,
  fixture,
  sql,
  SEGMENT_TEXT,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testApp, type TestApp } from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await testApp();
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

const P = (f: Fixture) => `/v1/workspaces/${f.ws}/projects/${f.project}`;
const brief = (title: string) => ({
  brief: {
    title,
    sections: [],
    notCovered: [],
    standardTerms: [],
    assumptions: [],
  },
  checklist: [],
  items: [],
});

async function readyProject(f: Fixture) {
  await sql(
    `insert into brief_version (workspace_id, project_id, number, snapshot, content_hash)
     values ($1, $2, 2, $3, 'hash-two')`,
    [f.ws, f.project, JSON.stringify(brief("Second"))],
  );
  await sql("update project set status = 'ready' where id = $1", [f.project]);
}

const tokenOf = (approval: { payload: { url: string } }) =>
  approval.payload.url.split("/p/")[1]!;

describe("brief versions", () => {
  it("lists, reads and compares versions", async () => {
    const f = await fixture();
    await readyProject(f);
    const list = await t.call("GET", `${P(f)}/briefs`, f.viewer);
    expect(list.body.map((v: { number: number }) => v.number)).toEqual([2, 1]);
    const one = await t.call("GET", `${P(f)}/briefs/2`, f.viewer);
    expect(one.body.snapshot.brief.title).toBe("Second");
    expect((await t.call("GET", `${P(f)}/briefs/9`, f.viewer)).status).toBe(
      404,
    );
  });
});

describe("sending for signature", () => {
  it("needs an editor, a ready project and the latest draft", async () => {
    const f = await fixture();
    const url = `${P(f)}/briefs/1/send`;
    expect((await t.call("POST", url, f.editor)).status).toBe(422);
    await readyProject(f);
    expect((await t.call("POST", url, f.viewer)).status).toBe(403);
    expect((await t.call("POST", url, f.editor)).status).toBe(409);
  });

  it("makes an approval, and the client signs once with the hash check", async () => {
    const f = await fixture();
    await readyProject(f);
    const sent = await t.call("POST", `${P(f)}/briefs/2/send`, f.editor);
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ kind: "brief_send", status: "pending" });
    const project = await t.call(
      "GET",
      `/v1/workspaces/${f.ws}/projects/${f.project}`,
      f.viewer,
    );
    expect(project.body.status).toBe("awaiting_signature");

    const token = tokenOf(sent.body);
    const page = await t.app.inject({
      method: "GET",
      url: `/v1/portal/${token}/brief`,
    });
    expect(page.json()).toMatchObject({ state: "ready", versionNumber: 2 });

    const bad = await t.app.inject({
      method: "POST",
      url: `/v1/portal/${token}/sign`,
      payload: { signerName: "Asha Rao", agreed: false },
    });
    expect(bad.statusCode).toBe(422);
    const signed = await t.app.inject({
      method: "POST",
      url: `/v1/portal/${token}/sign`,
      payload: { signerName: "Asha Rao", agreed: true },
    });
    expect(signed.json()).toMatchObject({ signed: true, versionNumber: 2 });
    const again = await t.app.inject({
      method: "POST",
      url: `/v1/portal/${token}/sign`,
      payload: { signerName: "Asha Rao", agreed: true },
    });
    expect(again.statusCode).toBe(409);
    const after = await t.call("GET", `${P(f)}/briefs/2`, f.viewer);
    expect(after.body).toMatchObject({
      status: "signed",
      signedByName: "Asha Rao",
    });
  });

  it("rejecting the approval revokes the link and returns the project to ready", async () => {
    const f = await fixture();
    await readyProject(f);
    const sent = await t.call("POST", `${P(f)}/briefs/2/send`, f.editor);
    const decided = await t.call(
      "POST",
      `/v1/workspaces/${f.ws}/approvals/${sent.body.id}/decision`,
      f.editor,
      { decision: "rejected" },
    );
    expect(decided.status).toBe(200);
    const project = await t.call(
      "GET",
      `/v1/workspaces/${f.ws}/projects/${f.project}`,
      f.viewer,
    );
    expect(project.body.status).toBe("ready");
    const page = await t.app.inject({
      method: "GET",
      url: `/v1/portal/${tokenOf(sent.body)}/brief`,
    });
    expect(page.json().state).not.toBe("ready");
  });
});

describe("change requests", () => {
  async function raised(f: Fixture, kind: string, proposed: string) {
    const held = (
      await sql<{ id: string }>(
        `insert into item_version (workspace_id, item_id, number, label, summary, reason, origin, changed_by)
         values ($1, $2, 2, 'confirmed', $3, 'held', 'model', 'agent') returning id`,
        [f.ws, f.item, proposed],
      )
    )[0]!;
    const quote = "before Christmas";
    const start = SEGMENT_TEXT.indexOf(quote);
    const evidence = (
      await sql<{ id: string }>(
        `insert into evidence (workspace_id, item_version_id, segment_id, start, "end", quote, match_method)
         values ($1, $2, $3, $4, $5, $6, 'exact') returning id`,
        [f.ws, held.id, f.segment, start, start + quote.length, quote],
      )
    )[0]!;
    await sql(
      "update project set status = 'signed', signed_brief_version = 1 where id = $1",
      [f.project],
    );
    return (
      await sql<{ id: string }>(
        `insert into change_request (workspace_id, project_id, against_version, kind, slot, evidence_id, signed_value, impact_note)
         values ($1, $2, 1, $3, 'deadline', $4, 'Before Christmas', 'Moves the deadline.') returning id`,
        [f.ws, f.project, kind, evidence.id],
      )
    )[0]!.id;
  }

  it("lists open requests with the client's words", async () => {
    const f = await fixture();
    const id = await raised(f, "change", "22 December");
    const list = await t.call(
      "GET",
      `${P(f)}/change-requests?status=open`,
      f.viewer,
    );
    const mine = list.body.find((c: { id: string }) => c.id === id);
    expect(mine).toMatchObject({
      kind: "change",
      evidenceQuote: "before Christmas",
      proposedValue: "22 December",
      signedValue: "Before Christmas",
    });
  });

  it("accepting makes the proposal current, a new draft, and the project ready again", async () => {
    const f = await fixture();
    const id = await raised(f, "change", "22 December");
    const url = `${P(f)}/change-requests/${id}/accept`;
    expect((await t.call("POST", url, f.viewer)).status).toBe(403);
    const done = await t.call("POST", url, f.editor);
    expect(done.body.status).toBe("accepted");
    const items = await t.call("GET", `${P(f)}/items`, f.viewer);
    expect(items.body[0].current.summary).toBe("22 December");
    const project = await t.call(
      "GET",
      `/v1/workspaces/${f.ws}/projects/${f.project}`,
      f.viewer,
    );
    expect(project.body.status).toBe("ready");
    expect((await t.call("POST", url, f.editor)).status).toBe(409);
  });

  it("rejecting keeps the signed value", async () => {
    const f = await fixture();
    const id = await raised(f, "change", "22 December");
    const done = await t.call(
      "POST",
      `${P(f)}/change-requests/${id}/reject`,
      f.editor,
    );
    expect(done.body.status).toBe("rejected");
    const items = await t.call("GET", `${P(f)}/items`, f.viewer);
    expect(items.body[0].current.summary).toBe("Before Christmas");
  });

  it("asking adds a draft question and closes the request", async () => {
    const f = await fixture();
    const id = await raised(f, "addition", "a blog");
    await t.call("POST", `${P(f)}/change-requests/${id}/ask`, f.editor);
    const questions = await t.call("GET", `${P(f)}/questions`, f.viewer);
    expect(
      questions.body.some((q: { text: string }) =>
        q.text.includes("before Christmas"),
      ),
    ).toBe(true);
    const open = await t.call(
      "GET",
      `${P(f)}/change-requests?status=open`,
      f.viewer,
    );
    expect(open.body.some((c: { id: string }) => c.id === id)).toBe(false);
  });
});
