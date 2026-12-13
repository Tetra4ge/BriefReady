import {
  close as closeDb,
  fixture,
  sql,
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

const W = (f: Fixture) => `/v1/workspaces/${f.ws}`;
const P = (f: Fixture) => `${W(f)}/projects/${f.project}`;
const SCOPE = "Online ordering website with a menu page and a contact form";

async function confirm(f: Fixture) {
  await sql(
    "update item_version set label = 'confirmed', summary = $1 where item_id = $2",
    [SCOPE, f.item],
  );
  await sql("update project set readiness_percent = 80 where id = $1", [
    f.project,
  ]);
}
const addPast = (f: Fixture, i: number, hours: number | null) =>
  t.call("POST", `${W(f)}/past-projects`, f.editor, {
    title: `Cafe site ${i}`,
    projectTypes: ["website"],
    scopeSummary: SCOPE,
    actualEffortHours: hours,
  });

describe("ask your project", () => {
  it("returns the client's own words for an exact keyword, scoped to the project", async () => {
    const f = await fixture();
    const res = await t.call("GET", `${P(f)}/memory?q=Christmas`, f.viewer);
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({
      segmentId: f.segment,
      sourceId: f.source,
      speaker: "client",
    });
    expect(res.body[0].text).toContain("before Christmas");
    const other = await fixture();
    const none = await t.call(
      "GET",
      `${P(other)}/memory?q=Christmas`,
      f.viewer,
    );
    expect(none.status).toBe(404);
  });

  it("workspace-wide search is for owners and editors only", async () => {
    const f = await fixture();
    expect(
      (await t.call("GET", `${W(f)}/memory?q=Christmas`, f.viewer)).status,
    ).toBe(403);
    const ok = await t.call("GET", `${W(f)}/memory?q=Christmas`, f.editor);
    expect(ok.status).toBe(200);
    expect(ok.body.length).toBeGreaterThan(0);
    const b = await fixture();
    const crossed = await t.call("GET", `${W(b)}/memory?q=Christmas`, f.editor);
    expect(crossed.status).toBe(404);
  });
});

describe("past projects and the estimate", () => {
  it("records, edits and removes a past project", async () => {
    const f = await fixture();
    expect(
      (await t.call("POST", `${W(f)}/past-projects`, f.viewer, { title: "x" }))
        .status,
    ).toBe(403);
    const before = (await t.call("GET", `${W(f)}/past-projects`, f.viewer)).body
      .length;
    const made = await addPast(f, 1, 40);
    expect(made.status).toBe(201);
    expect(made.body.actualEffortHours).toBe(40);
    const url = `${W(f)}/past-projects/${made.body.id}`;
    const edited = await t.call("PATCH", url, f.editor, {
      actualEffortHours: 55,
    });
    expect(edited.body.actualEffortHours).toBe(55);
    expect(
      (await t.call("GET", `${W(f)}/past-projects`, f.viewer)).body,
    ).toHaveLength(before + 1);
    expect((await t.call("DELETE", url, f.editor)).status).toBe(204);
    expect(
      (await t.call("GET", `${W(f)}/past-projects`, f.viewer)).body,
    ).toHaveLength(before);
  });

  it.each([
    [0, "none"],
    [2, "none"],
    [3, "estimate"],
    [5, "estimate"],
  ])("with %i similar past projects the answer is %s", async (count, kind) => {
    const f = await fixture();
    await confirm(f);
    for (let i = 0; i < count; i++) await addPast(f, i, 40 + i * 10);
    const res = await t.call("GET", `${P(f)}/estimate`, f.viewer);
    expect(res.body.kind).toBe(kind);
    if (kind === "none")
      expect(res.body.reason).toBe(
        "No estimate: fewer than 3 similar past projects",
      );
    else expect(res.body.basis).toHaveLength(count);
  });

  it("ignores past projects without recorded hours", async () => {
    const f = await fixture();
    await confirm(f);
    for (let i = 0; i < 3; i++) await addPast(f, i, null);
    expect((await t.call("GET", `${P(f)}/estimate`, f.viewer)).body.kind).toBe(
      "none",
    );
  });

  it("never uses another workspace's past projects", async () => {
    const a = await fixture();
    const b = await fixture();
    await confirm(b);
    for (let i = 0; i < 4; i++) await addPast(a, i, 50);
    expect((await t.call("GET", `${P(b)}/estimate`, b.viewer)).body.kind).toBe(
      "none",
    );
  });

  it("pre-fills the closing form from what is confirmed", async () => {
    const f = await fixture();
    await confirm(f);
    const res = await t.call("GET", `${P(f)}/closing-prefill`, f.editor);
    expect(res.body.title).toBe("Bakery");
    expect(res.body.scopeSummary).toContain(SCOPE);
  });
});

describe("proposals", () => {
  it("files a draft as an approval and sends nothing, with the estimate's basis", async () => {
    const f = await fixture();
    await confirm(f);
    for (let i = 0; i < 3; i++) await addPast(f, i, 40 + i * 10);
    const res = await t.call("POST", `${P(f)}/proposals`, f.editor, {});
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ kind: "proposal", status: "pending" });
    const draft = res.body.payload.draft;
    expect(draft.estimate.kind).toBe("estimate");
    expect(draft.text).toContain("based on 3 similar past projects");
    expect(draft.text).toContain(SCOPE);
  });

  it("says no estimate when there is too little history", async () => {
    const f = await fixture();
    await confirm(f);
    const res = await t.call("POST", `${P(f)}/proposals`, f.editor, {});
    expect(res.body.payload.draft.text).toContain("No estimate: fewer than 3");
  });

  it("needs readiness or force, and an editor", async () => {
    const f = await fixture();
    await sql(
      "update item_version set label = 'confirmed' where item_id = $1",
      [f.item],
    );
    expect(
      (await t.call("POST", `${P(f)}/proposals`, f.viewer, {})).status,
    ).toBe(403);
    expect(
      (await t.call("POST", `${P(f)}/proposals`, f.editor, {})).status,
    ).toBe(422);
    expect(
      (await t.call("POST", `${P(f)}/proposals`, f.editor, { force: true }))
        .status,
    ).toBe(201);
  });
});
