import { createDb } from "@briefready/db";
import { apiUrl, close as closeDb } from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStatus } from "../src/services/status";
import { testApp, type TestApp } from "./helpers";

let t: TestApp;
beforeAll(async () => {
  t = await testApp({
    health: {
      database: async () => {},
      events: async () => {
        throw new Error("down");
      },
    },
  });
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

describe("status", () => {
  it("is public and shows up or down per service plus two counts", async () => {
    const res = await t.app.inject({ method: "GET", url: "/v1/status" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.services).toEqual({ database: "up", events: "down" });
    expect(body.pipeline).toEqual({
      unpublishedEvents: expect.any(Number),
      oldestUnpublishedSeconds: expect.any(Number),
      openDeadLetters: expect.any(Number),
    });
    expect(Object.keys(body).sort()).toEqual([
      "checkedAt",
      "pipeline",
      "services",
      "version",
    ]);
  });
  it("is cached for a few seconds", async () => {
    const a = (await t.app.inject({ method: "GET", url: "/v1/status" })).json();
    const b = (await t.app.inject({ method: "GET", url: "/v1/status" })).json();
    expect(b.checkedAt).toBe(a.checkedAt);
  });
  it("does not count unpublished events when Debezium relays them", async () => {
    const db = createDb(apiUrl, 1);
    try {
      const polling = await createStatus(db, {}, "t", "polling")();
      const debezium = await createStatus(db, {}, "t", "debezium")();
      expect(polling.pipeline?.unpublishedEvents).toEqual(expect.any(Number));
      expect(debezium.pipeline).toEqual({
        unpublishedEvents: null,
        oldestUnpublishedSeconds: null,
        openDeadLetters: expect.any(Number),
      });
    } finally {
      await db.destroy();
    }
  });
});
