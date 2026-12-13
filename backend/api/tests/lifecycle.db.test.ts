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
  t = await testApp({ internalSecret: "retention-test-secret" });
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

const P = (f: Fixture) => `/v1/workspaces/${f.ws}/projects/${f.project}`;

describe("export", () => {
  it("gives a member everything stored about the project", async () => {
    const f = await fixture();
    const res = await t.call("GET", `${P(f)}/export`, f.viewer);
    expect(res.status).toBe(200);
    expect(res.body.project.id).toBe(f.project);
    expect(res.body.sources.length).toBeGreaterThan(0);
    expect(res.body.sources[0].segments.length).toBeGreaterThan(0);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(Array.isArray(res.body.briefVersions)).toBe(true);
    const outsider = await fixture();
    expect(
      (await t.call("GET", `${P(f)}/export`, outsider.viewer)).status,
    ).toBe(404);
  });
});

describe("deleting a project", () => {
  it("removes its vectors with it, and records the deletion", async () => {
    const f = await fixture();
    const count = async () =>
      Number(
        (
          await sql<{ n: string }>(
            "select count(*) n from embedding where project_id = $1",
            [f.project],
          )
        )[0]!.n,
      );
    expect(await count()).toBeGreaterThan(0);
    expect((await t.call("DELETE", P(f), f.editor)).status).toBe(204);
    expect(await count()).toBe(0);
    expect(
      await sql(
        "select 1 from audit_event where workspace_id = $1 and action = 'delete' and entity = 'project'",
        [f.ws],
      ),
    ).toHaveLength(1);
  });
});
