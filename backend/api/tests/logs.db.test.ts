import { close as closeDb, fixture } from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testApp, type TestApp } from "./helpers";

const lines: string[] = [];
let t: TestApp;
beforeAll(async () => {
  t = await testApp({
    logger: true,
    logStream: { write: (line: string) => void lines.push(line) },
  });
});
afterAll(async () => {
  await t.close();
  await closeDb();
});

describe("logs hold no client text", () => {
  it("leaves out request bodies, search words, error messages and tokens", async () => {
    const f = await fixture();
    const P = `/v1/workspaces/${f.ws}/projects/${f.project}`;
    await t.call("GET", `${P}/memory?q=SECRETSEARCHWORD`, f.viewer);
    await t.call("POST", `${P}/sources`, f.editor, {
      text: "SECRETCLIENTTEXT we need a site",
      author: "client",
      channelLabel: "WhatsApp",
      receivedAt: "not a date",
    });
    await t.call("POST", `${P}/sources`, f.editor, {
      text: "SECRETCLIENTTEXT",
      author: "client",
      channelLabel: "WhatsApp",
      receivedAt: new Date().toISOString(),
    });
    await t.app.inject({
      method: "GET",
      url: "/v1/portal/SECRETPORTALTOKEN0123456789/brief",
    });
    const all = lines.join("");
    expect(lines.length).toBeGreaterThan(0);
    for (const secret of [
      "SECRETSEARCHWORD",
      "SECRETCLIENTTEXT",
      "SECRETPORTALTOKEN",
      "authorization",
    ])
      expect(all).not.toContain(secret);
    // every line is one JSON object
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  });
});
