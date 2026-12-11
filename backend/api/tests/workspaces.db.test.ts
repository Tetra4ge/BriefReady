import { randomUUID } from "node:crypto";
import {
  close as closeDb,
  fixture,
  sql,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audits, testApp, token, type TestApp } from "./helpers";

let t: TestApp;
let f: Fixture;
beforeAll(async () => {
  t = await testApp();
  f = await fixture();
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

const W = () => `/v1/workspaces/${f.ws}`;

describe("session", () => {
  it("creates a personal workspace on first sign-in, once", async () => {
    const user = randomUUID();
    const first = await t.call("POST", "/v1/session", user);
    expect(first.status).toBe(200);
    expect(first.body.userId).toBe(user);
    expect(first.body.workspaces).toHaveLength(1);
    expect(first.body.workspaces[0].role).toBe("owner");
    const again = await t.call("POST", "/v1/session", user);
    expect(again.body.workspaces).toEqual(first.body.workspaces);
  });

  it("accepts a pending invitation instead of creating a workspace", async () => {
    const email = `${randomUUID()}@example.test`;
    const invited = await t.call("POST", `${W()}/invites`, f.owner, {
      email: email.toUpperCase(),
      role: "editor",
    });
    expect(invited.status).toBe(201);
    const response = await t.app.inject({
      method: "POST",
      url: "/v1/session",
      headers: { authorization: token(randomUUID(), email) },
    });
    expect(response.json().workspaces).toEqual([
      expect.objectContaining({ id: f.ws, role: "editor" }),
    ]);
  });
});

describe("workspaces", () => {
  it("makes the creator the owner and records it", async () => {
    const user = randomUUID();
    const made = await t.call("POST", "/v1/workspaces", user, {
      name: "  Studio  ",
    });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ name: "Studio", role: "owner" });
    expect(await audits(made.body.id)).toContainEqual({
      action: "create",
      entity: "workspace",
    });
    const bad = await t.call("POST", "/v1/workspaces", user, { name: " " });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("shows invitations to the owner only", async () => {
    const owner = await t.call("GET", W(), f.owner);
    expect(owner.status).toBe(200);
    expect(owner.body.members.length).toBeGreaterThanOrEqual(3);
    expect(owner.body.invites.length).toBeGreaterThan(0);
    const viewer = await t.call("GET", W(), f.viewer);
    expect(viewer.body.invites).toEqual([]);
    expect(viewer.body.settings.followUpHours).toBe(48);
  });

  it("is not found for a stranger", async () => {
    const response = await t.call("GET", W(), randomUUID());
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    const malformed = await t.call("GET", "/v1/workspaces/nope", f.owner);
    expect(malformed.status).toBe(422);
  });

  it("lets only the owner change settings, with the revision read", async () => {
    const body = {
      revision: 1,
      followUpHours: 72,
      standardTerms: ["50% up front"],
    };
    expect(
      (await t.call("PATCH", `${W()}/settings`, f.editor, body)).status,
    ).toBe(403);
    const done = await t.call("PATCH", `${W()}/settings`, f.owner, body);
    expect(done.body).toMatchObject({ revision: 2, followUpHours: 72 });
    const stale = await t.call("PATCH", `${W()}/settings`, f.owner, body);
    expect(stale.status).toBe(409);
    expect(
      (
        await t.call("PATCH", `${W()}/settings`, f.owner, {
          revision: 2,
          followUpHours: 1,
        })
      ).status,
    ).toBe(422);
  });

  it("refuses a second invitation for the same email", async () => {
    const body = { email: `${randomUUID()}@example.test`, role: "viewer" };
    expect(
      (await t.call("POST", `${W()}/invites`, f.editor, body)).status,
    ).toBe(403);
    expect((await t.call("POST", `${W()}/invites`, f.owner, body)).status).toBe(
      201,
    );
    expect((await t.call("POST", `${W()}/invites`, f.owner, body)).status).toBe(
      409,
    );
  });

  it("changes roles and removes members, but never the last owner", async () => {
    const c = await fixture();
    const members = `/v1/workspaces/${c.ws}/members`;
    expect(
      (
        await t.call("PATCH", `${members}/${c.viewer}`, c.editor, {
          role: "editor",
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await t.call("PATCH", `${members}/${c.viewer}`, c.owner, {
          role: "editor",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await t.call("PATCH", `${members}/${c.owner}`, c.owner, {
          role: "viewer",
        })
      ).status,
    ).toBe(409);
    expect(
      (await t.call("DELETE", `${members}/${c.owner}`, c.owner)).status,
    ).toBe(409);
    expect(
      (await t.call("DELETE", `${members}/${c.editor}`, c.owner)).status,
    ).toBe(204);
    expect(
      (await t.call("DELETE", `${members}/${randomUUID()}`, c.owner)).status,
    ).toBe(404);
    const [row] = await sql<{ n: string }>(
      "select count(*) as n from member where workspace_id = $1",
      [c.ws],
    );
    expect(Number(row!.n)).toBe(2);
  });

  it("lets an owner step down or leave once there is another owner", async () => {
    const c = await fixture();
    const members = `/v1/workspaces/${c.ws}/members`;
    await t.call("PATCH", `${members}/${c.editor}`, c.owner, { role: "owner" });
    expect(
      (
        await t.call("PATCH", `${members}/${c.owner}`, c.owner, {
          role: "viewer",
        })
      ).status,
    ).toBe(200);
    expect(
      (await t.call("DELETE", `${members}/${c.editor}`, c.editor)).status,
    ).toBe(409);
    await t.call("PATCH", `${members}/${c.owner}`, c.editor, { role: "owner" });
    expect(
      (await t.call("DELETE", `${members}/${c.editor}`, c.editor)).status,
    ).toBe(204);
  });
});
