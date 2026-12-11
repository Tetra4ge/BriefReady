import { randomUUID } from "node:crypto";
import {
  close as closeDb,
  fixture,
  sql,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { events, testApp, type TestApp } from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await testApp();
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

const P = (f: Fixture) => `/v1/workspaces/${f.ws}/projects/${f.project}`;

describe("items", () => {
  it("lists the current version with its evidence", async () => {
    const f = await fixture();
    const list = await t.call("GET", `${P(f)}/items`, f.viewer);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].current).toMatchObject({ label: "unclear", number: 1 });
    expect(list.body[0].current.evidence[0]).toMatchObject({
      quote: "before Christmas",
      sourceId: f.source,
    });
  });

  it("overrides with a new version that keeps the evidence", async () => {
    const f = await fixture();
    const [item] = (await t.call("GET", `${P(f)}/items`, f.viewer)).body;
    const url = `${P(f)}/items/${f.item}/override`;
    const body = { revision: item.revision, label: "confirmed" };
    expect((await t.call("POST", url, f.viewer, body)).status).toBe(403);
    expect(
      (await t.call("POST", url, f.editor, { ...body, label: "yes" })).status,
    ).toBe(422);
    const done = await t.call("POST", url, f.editor, body);
    expect(done.body.current).toMatchObject({
      number: 2,
      label: "confirmed",
      changedBy: "user",
      overridden: true,
    });
    expect(done.body.current.evidence).toHaveLength(1);
    const stale = await t.call("POST", url, f.editor, body);
    expect(stale.status).toBe(409);
    expect(await events(f.project)).toEqual([
      {
        type: "items.changed",
        actor: f.editor,
        payload: {
          items: [{ itemId: f.item, from: "unclear", to: "confirmed" }],
        },
      },
    ]);
    const history = await t.call(
      "GET",
      `${P(f)}/items/${f.item}/history`,
      f.viewer,
    );
    expect(history.body.map((v: { number: number }) => v.number)).toEqual([
      2, 1,
    ]);
  });

  it("hides an item and records assumptions", async () => {
    const f = await fixture();
    const [item] = (await t.call("GET", `${P(f)}/items`, f.viewer)).body;
    const hidden = await t.call(
      "POST",
      `${P(f)}/items/${f.item}/hidden`,
      f.editor,
      {
        revision: item.revision,
        hidden: true,
      },
    );
    expect(hidden.body).toMatchObject({ hidden: true, current: { number: 2 } });
    const assumption = await t.call("POST", `${P(f)}/assumptions`, f.editor, {
      slot: "budget",
      summary: "About 25k",
    });
    expect(assumption.status).toBe(201);
    expect(assumption.body).toMatchObject({
      isAssumption: true,
      current: { label: "assumption", origin: "user", evidence: [] },
    });
    expect(
      (
        await t.call("POST", `${P(f)}/assumptions`, f.viewer, {
          slot: "budget",
          summary: "x",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await t.call("POST", `${P(f)}/assumptions`, f.editor, {
          slot: "nope",
          summary: "x",
        })
      ).status,
    ).toBe(422);
    expect((await events(f.project)).map((e) => e.payload)).toEqual([
      { items: [{ itemId: f.item, from: "unclear", to: null }] },
      { items: [{ itemId: assumption.body.id, from: null, to: "assumption" }] },
    ]);
    const missing = await t.call(
      "POST",
      `${P(f)}/items/${randomUUID()}/hidden`,
      f.editor,
      {
        revision: 1,
        hidden: true,
      },
    );
    expect(missing.status).toBe(404);
  });
});

describe("questions and approvals", () => {
  const second = async (f: Fixture) =>
    (
      await f.insert("question", {
        workspace_id: f.ws,
        project_id: f.project,
        slot: "budget",
        text: "What budget?",
        text_source: "template",
        tier: "next",
        position: 1,
      })
    ).id;

  it("edits, reorders and dismisses, keeping the user's changes", async () => {
    const f = await fixture();
    const q2 = await second(f);
    const url = `${P(f)}/questions`;
    const [first] = (await t.call("GET", url, f.viewer)).body;
    const edit = { revision: first.revision, text: "Which day exactly?" };
    expect(
      (await t.call("PATCH", `${url}/${f.question}`, f.viewer, edit)).status,
    ).toBe(403);
    expect(
      (
        await t.call("PATCH", `${url}/${f.question}`, f.editor, {
          ...edit,
          text: "",
        })
      ).status,
    ).toBe(422);
    const edited = await t.call(
      "PATCH",
      `${url}/${f.question}`,
      f.editor,
      edit,
    );
    expect(edited.body).toMatchObject({
      text: "Which day exactly?",
      userEdited: true,
    });
    expect(
      (await t.call("PATCH", `${url}/${f.question}`, f.editor, edit)).status,
    ).toBe(409);

    const order = await t.call("POST", `${url}/order`, f.editor, {
      questionIds: [q2, f.question],
    });
    expect(order.body.map((q: { id: string }) => q.id)).toEqual([
      q2,
      f.question,
    ]);
    expect(
      (
        await t.call("POST", `${url}/order`, f.editor, {
          questionIds: [randomUUID()],
        })
      ).status,
    ).toBe(404);

    const dismissed = await t.call("POST", `${url}/${q2}/dismiss`, f.editor, {
      revision: order.body[0].revision,
    });
    expect(dismissed.body.status).toBe("dismissed");
    expect((await events(f.project)).map((e) => e.type)).toEqual([
      "questions.replanned",
      "questions.replanned",
      "questions.replanned",
    ]);
  });

  it("approves a set as a portal link approval, which can be decided once", async () => {
    const f = await fixture();
    const url = `${P(f)}/questions/approve`;
    expect(
      (await t.call("POST", url, f.viewer, { questionIds: [f.question] }))
        .status,
    ).toBe(403);
    expect(
      (await t.call("POST", url, f.editor, { questionIds: [] })).status,
    ).toBe(422);
    const made = await t.call("POST", url, f.editor, {
      questionIds: [f.question],
    });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ kind: "portal_link", status: "pending" });
    expect(
      (await t.call("POST", url, f.editor, { questionIds: [f.question] }))
        .status,
    ).toBe(409);

    const pending = await t.call(
      "GET",
      `/v1/workspaces/${f.ws}/approvals`,
      f.viewer,
    );
    expect(pending.body.map((a: { id: string }) => a.id)).toContain(
      made.body.id,
    );

    const decide = `/v1/workspaces/${f.ws}/approvals/${made.body.id}/decision`;
    expect(
      (await t.call("POST", decide, f.viewer, { decision: "approved" })).status,
    ).toBe(403);
    const rejected = await t.call("POST", decide, f.editor, {
      decision: "rejected",
    });
    expect(rejected.body.status).toBe("rejected");
    expect(
      (await t.call("POST", decide, f.editor, { decision: "approved" })).status,
    ).toBe(409);
    const [row] = await sql("select status from question where id = $1", [
      f.question,
    ]);
    expect(row).toEqual({ status: "draft" });
    expect(await events(f.project)).toMatchObject([
      {
        type: "approval.requested",
        payload: { approvalId: made.body.id, kind: "portal_link" },
      },
      {
        type: "approval.decided",
        payload: { approvalId: made.body.id, decision: "rejected" },
      },
    ]);
  });
});

describe("agent runs", () => {
  it("lists runs with their steps", async () => {
    const f = await fixture();
    const runs = await t.call("GET", `${P(f)}/runs`, f.viewer);
    expect(runs.body).toHaveLength(1);
    expect(runs.body[0]).toMatchObject({ graph: "analysis", costEstimate: 0 });
    expect(runs.body[0].steps).toMatchObject([{ node: "n", position: 1 }]);
  });
});
