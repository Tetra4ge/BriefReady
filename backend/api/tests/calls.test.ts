import { describe, expect, it } from "vitest";
import type { Redis } from "ioredis";
import { buildApp } from "../src/app";
import { DEFAULT_LIMITS } from "../src/config";
import type { Storage } from "../src/storage";

const fakeRedis = {
  multi: () => ({
    incr: function () {
      return this;
    },
    expire: function () {
      return this;
    },
    ttl: function () {
      return this;
    },
    exec: async () => [
      [null, 1],
      [null, 1],
      [null, 60],
    ],
  }),
  set: async () => "OK",
} as unknown as Redis;

const fakeStorage: Storage = {
  createUpload: async () => ({ path: "", url: "", token: "" }),
  stat: async () => null,
  remove: async () => {},
};

describe("calls API routes", () => {
  it("rejects starting a call without consentConfirmedAt", async () => {
    const app = await buildApp({
      db: {} as never,
      redis: fakeRedis,
      storage: fakeStorage,
      verify: async () => ({
        userId: "11111111-1111-4111-8111-111111111111",
        email: "owner@example.test",
      }),
      health: {},
      webOrigins: ["http://localhost:3000"],
      limits: DEFAULT_LIMITS,
      logger: false,
    });

    const res = await app.inject({
      method: "POST",
      url: "/v1/workspaces/22222222-2222-4222-8222-222222222222/projects/33333333-3333-4333-8333-333333333333/calls",
      headers: { authorization: "Bearer test-token" },
      payload: {},
    });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({
      error: { code: "VALIDATION_FAILED" },
    });
    await app.close();
  });

  it("rejects unauthenticated call listing", async () => {
    const app = await buildApp({
      db: {} as never,
      redis: fakeRedis,
      storage: fakeStorage,
      verify: async () => {
        throw new Error("no token");
      },
      health: {},
      webOrigins: ["http://localhost:3000"],
      limits: DEFAULT_LIMITS,
      logger: false,
    });

    const res = await app.inject({
      method: "GET",
      url: "/v1/workspaces/22222222-2222-4222-8222-222222222222/projects/33333333-3333-4333-8333-333333333333/calls",
    });

    expect(res.statusCode).toBe(401);
    await app.close();
  });
});
