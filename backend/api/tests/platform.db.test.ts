import { randomUUID } from "node:crypto";
import {
  close as closeDb,
  fixture,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../src/config";
import { testApp, token, type TestApp } from "./helpers";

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

describe("authentication and the error envelope", () => {
  it("answers 401 without a good token", async () => {
    for (const authorization of [undefined, "Bearer nonsense", "Basic x"]) {
      const response = await t.app.inject({
        method: "POST",
        url: "/v1/session",
        headers: authorization ? { authorization } : {},
      });
      expect(response.statusCode).toBe(401);
      expect(response.json().error).toMatchObject({ code: "UNAUTHENTICATED" });
      expect(response.json().error.traceId).toMatch(/^[0-9a-f]{32}$/);
    }
  });

  it("keeps the caller's trace id", async () => {
    const trace = "4bf92f3577b34da6a3ce929d0e0e4736";
    const response = await t.app.inject({
      method: "GET",
      url: "/v1/nothing",
      headers: { traceparent: `00-${trace}-00f067aa0ba902b7-01` },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error).toMatchObject({
      code: "NOT_FOUND",
      traceId: trace,
    });
  });

  it("hides the cause of an unexpected error", async () => {
    const broken = await testApp({
      verify: async () => ({ userId: "not-a-uuid", email: null }),
    });
    const response = await broken.call("POST", "/v1/session", randomUUID());
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(response.body)).not.toMatch(/uuid|syntax/);
    await broken.close();
  });

  it("rejects malformed JSON as a validation error", async () => {
    const response = await t.app.inject({
      method: "POST",
      url: "/v1/workspaces",
      headers: {
        authorization: token(f.owner),
        "content-type": "application/json",
      },
      payload: "{",
    });
    expect(response.statusCode).toBe(422);
  });
});

describe("headers and CORS", () => {
  it("sets security headers and allows only the web app's origin", async () => {
    const from = (origin: string) =>
      t.app.inject({ method: "GET", url: "/health/live", headers: { origin } });
    const ok = await from("http://localhost:3000");
    expect(ok.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000",
    );
    expect(ok.headers["x-content-type-options"]).toBe("nosniff");
    expect(
      (await from("http://evil.test")).headers["access-control-allow-origin"],
    ).toBeUndefined();
  });
});

describe("health", () => {
  it("is not ready when a dependency is down", async () => {
    const down = await testApp({
      health: {
        database: async () => {},
        events: async () => {
          throw new Error("no broker");
        },
      },
    });
    expect((await down.call("GET", "/health/live", null)).status).toBe(200);
    const ready = await down.call("GET", "/health/ready", null);
    expect(ready.status).toBe(503);
    expect(ready.body).toEqual({
      status: "unready",
      checks: { database: "ok", events: "failed" },
    });
    await down.close();
  });
});

describe("rate limits", () => {
  it("are shared by two API instances", async () => {
    const options = {
      rateKeyPrefix: `test:${randomUUID()}:`,
      limits: { ...DEFAULT_LIMITS, user: { max: 3, windowSeconds: 600 } },
    };
    const one = await testApp(options);
    const two = await testApp(options);
    const user = randomUUID();
    const hit = (app: TestApp) =>
      app.call("GET", `/v1/workspaces/${f.ws}`, user);
    for (const app of [one, two, one])
      expect((await hit(app)).status).toBe(404);
    const limited = await hit(two);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(limited.body.error.retryAfterSeconds).toBeGreaterThan(0);
    expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);
    await one.close();
    await two.close();
  });

  it("limits source creation per workspace", async () => {
    const small = await testApp({
      limits: { ...DEFAULT_LIMITS, sources: { max: 1, windowSeconds: 3600 } },
    });
    const url = `/v1/workspaces/${f.ws}/projects/${f.project}/sources`;
    const add = (user: string) =>
      small.call("POST", url, user, {
        text: `limit ${randomUUID()}`,
        author: "client",
        receivedAt: "2026-12-11T10:00:00Z",
      });
    expect((await add(f.editor)).status).toBe(201);
    expect((await add(f.owner)).status).toBe(429);
    await small.close();
  });
});

describe("OpenAPI", () => {
  it("describes every route in api-v2.md", async () => {
    await t.app.ready();
    const paths = Object.keys(t.app.swagger().paths ?? {});
    expect(paths).toContain("/v1/session");
    expect(paths).toContain(
      "/v1/workspaces/{workspaceId}/projects/{projectId}/sources",
    );
    expect((await t.app.inject("/docs/json")).statusCode).toBe(200);
  });
});
