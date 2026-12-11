import { randomUUID } from "node:crypto";
import {
  close as closeDb,
  fixture,
  sql,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audits, events, objects, testApp, type TestApp } from "./helpers";

let t: TestApp;
let f: Fixture;
let other: Fixture;
beforeAll(async () => {
  t = await testApp();
  f = await fixture();
  other = await fixture();
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

const W = () => `/v1/workspaces/${f.ws}`;

describe("clients", () => {
  it("creates, updates and deletes, keeping the email encrypted", async () => {
    const made = await t.call("POST", `${W()}/clients`, f.editor, {
      displayName: "Ravi",
      contactEmail: "ravi@example.test",
    });
    expect(made.status).toBe(201);
    expect(made.body.contactEmail).toBe("ravi@example.test");
    const [row] = await sql<{ raw: string }>(
      "select encode(contact_email, 'escape') as raw from client where id = $1",
      [made.body.id],
    );
    expect(row!.raw).not.toContain("ravi");

    const renamed = await t.call(
      "PATCH",
      `${W()}/clients/${made.body.id}`,
      f.editor,
      {
        displayName: "Ravi K",
        contactEmail: null,
      },
    );
    expect(renamed.body).toMatchObject({
      displayName: "Ravi K",
      contactEmail: null,
    });
    const list = await t.call("GET", `${W()}/clients`, f.viewer);
    expect(list.body.map((c: { id: string }) => c.id)).toContain(made.body.id);
    expect(
      (await t.call("DELETE", `${W()}/clients/${made.body.id}`, f.editor))
        .status,
    ).toBe(204);
    expect(
      (await audits(f.ws)).filter((a) => a.entity === "client"),
    ).toHaveLength(3);
  });

  it("denies viewers, validates input and keeps a client with projects", async () => {
    expect(
      (await t.call("POST", `${W()}/clients`, f.viewer, { displayName: "x" }))
        .status,
    ).toBe(403);
    expect((await t.call("POST", `${W()}/clients`, f.editor, {})).status).toBe(
      422,
    );
    expect(
      (await t.call("DELETE", `${W()}/clients/${f.client}`, f.editor)).status,
    ).toBe(409);
    expect(
      (await t.call("DELETE", `${W()}/clients/${other.client}`, f.editor))
        .status,
    ).toBe(404);
  });
});

describe("projects", () => {
  it("creates a project for a client of the same workspace only", async () => {
    const made = await t.call("POST", `${W()}/projects`, f.editor, {
      clientId: f.client,
      title: "Menu site",
    });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({
      status: "discovery",
      readinessPercent: 0,
    });
    expect(
      (
        await t.call("POST", `${W()}/projects`, f.editor, {
          clientId: other.client,
          title: "x",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await t.call("POST", `${W()}/projects`, f.viewer, {
          clientId: f.client,
          title: "x",
        })
      ).status,
    ).toBe(403);
    expect(await events(made.body.id)).toEqual([]);
  });

  it("answers 404, never 403, for another workspace's project", async () => {
    for (const user of [f.owner, f.viewer]) {
      const response = await t.call(
        "GET",
        `${W()}/projects/${other.project}`,
        user,
      );
      expect(response.status).toBe(404);
    }
    expect(
      (
        await t.call(
          "GET",
          `/v1/workspaces/${other.ws}/projects/${other.project}`,
          f.owner,
        )
      ).status,
    ).toBe(404);
  });

  it("follows the state machine", async () => {
    const c = await fixture();
    const status = `/v1/workspaces/${c.ws}/projects/${c.project}/status`;
    const move = (to: string, override?: boolean, user = c.editor) =>
      t.call("POST", status, user, { to, ...(override && { override }) });
    expect((await move("ready", false, c.viewer)).status).toBe(403);
    const early = await move("ready");
    expect(early.status).toBe(422);
    expect(early.body.error.code).toBe("INVALID_TRANSITION");
    expect((await move("ready", true)).body.status).toBe("ready");
    const skip = await move("signed");
    expect(skip.status).toBe(422);
    expect(skip.body.error.code).toBe("INVALID_TRANSITION");
  });

  it("marks ready without override once readiness reaches the threshold", async () => {
    const c = await fixture();
    await sql("update project set readiness_percent = 70 where id = $1", [
      c.project,
    ]);
    const done = await t.call(
      "POST",
      `/v1/workspaces/${c.ws}/projects/${c.project}/status`,
      c.editor,
      { to: "ready" },
    );
    expect(done.body.status).toBe("ready");
  });

  it("updates the title and deletes with everything below it", async () => {
    const c = await fixture();
    const P = `/v1/workspaces/${c.ws}/projects/${c.project}`;
    expect(
      (await t.call("PATCH", P, c.editor, { title: "New" })).body.title,
    ).toBe("New");
    const path = `${c.ws}/${c.project}/${randomUUID()}/a.pdf`;
    objects.set(path, { size: 1, mimeType: "application/pdf" });
    await sql("update source set storage_path = $1 where id = $2", [
      path,
      c.source,
    ]);
    expect((await t.call("DELETE", P, c.viewer)).status).toBe(403);
    expect((await t.call("DELETE", P, c.editor)).status).toBe(204);
    expect((await t.call("GET", P, c.owner)).status).toBe(404);
    expect(objects.has(path)).toBe(false);
    // embeddings have no foreign key to what they describe
    expect(
      await sql("select 1 from embedding where workspace_id = $1", [c.ws]),
    ).toEqual([]);
    expect(await audits(c.ws)).toContainEqual({
      action: "delete",
      entity: "project",
    });
  });
});
