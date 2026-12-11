import { randomUUID } from "node:crypto";
import {
  close as closeDb,
  fixture,
  sql,
  type Fixture,
} from "@briefready/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { events, objects, testApp, type TestApp } from "./helpers";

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

const P = (c: Fixture = f) => `/v1/workspaces/${c.ws}/projects/${c.project}`;
const message = (text = `Please add online orders ${randomUUID()}`) => ({
  text,
  author: "client",
  channelLabel: "WhatsApp",
  receivedAt: "2026-12-11T10:00:00Z",
});

describe("message sources", () => {
  it("stores the text and writes source.created in the same change", async () => {
    const c = await fixture();
    const made = await t.call(
      "POST",
      `${P(c)}/sources`,
      c.editor,
      message("  Hello there  "),
    );
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ kind: "message", status: "pending" });
    expect(await events(c.project)).toEqual([
      {
        type: "source.created",
        actor: c.editor,
        payload: { sourceId: made.body.id, kind: "message", author: "client" },
      },
    ]);
    const full = await t.call(
      "GET",
      `${P(c)}/sources/${made.body.id}`,
      c.viewer,
    );
    expect(full.body).toMatchObject({ plainText: "Hello there", segments: [] });
  });

  it("names when a duplicate was first added", async () => {
    const body = message();
    await t.call("POST", `${P()}/sources`, f.editor, body);
    const before = (await events(f.project)).length;
    const again = await t.call("POST", `${P()}/sources`, f.editor, {
      ...body,
      text: `\n ${body.text} `,
    });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("CONFLICT");
    expect(again.body.error.details.firstAddedAt).toMatch(/^2\d{3}-/);
    expect(await events(f.project)).toHaveLength(before);
  });

  it("denies viewers and rejects empty or over-long text", async () => {
    expect(
      (await t.call("POST", `${P()}/sources`, f.viewer, message())).status,
    ).toBe(403);
    expect(
      (await t.call("POST", `${P()}/sources`, f.editor, message("   "))).status,
    ).toBe(422);
    expect(
      (
        await t.call(
          "POST",
          `${P()}/sources`,
          f.editor,
          message("a".repeat(20_001)),
        )
      ).status,
    ).toBe(422);
    const huge = await t.call(
      "POST",
      `${P()}/sources`,
      f.editor,
      message("a".repeat(200_000)),
    );
    expect(huge.status).toBe(413);
    expect(huge.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("lists sources and returns segments in order", async () => {
    const list = await t.call("GET", `${P()}/sources`, f.viewer);
    expect(list.body.map((s: { id: string }) => s.id)).toContain(f.source);
    const one = await t.call("GET", `${P()}/sources/${f.source}`, f.viewer);
    expect(one.body.segments).toHaveLength(1);
  });

  it("retries only a failed source", async () => {
    const c = await fixture();
    const retry = `${P(c)}/sources/${c.source}/retry`;
    expect((await t.call("POST", retry, c.editor)).status).toBe(409);
    await sql(
      "update source set status = 'failed', failure_reason = 'x' where id = $1",
      [c.source],
    );
    expect((await t.call("POST", retry, c.viewer)).status).toBe(403);
    const done = await t.call("POST", retry, c.editor);
    expect(done.body).toMatchObject({ status: "pending", failureReason: null });
    expect((await events(c.project)).map((e) => e.type)).toEqual([
      "source.created",
    ]);
  });
});

describe("file uploads", () => {
  const pdf = {
    fileName: "../My brief.pdf",
    mimeType: "application/pdf",
    sizeBytes: 1000,
  };

  it("issues a path inside the project and creates the source on confirm", async () => {
    const c = await fixture();
    const upload = await t.call("POST", `${P(c)}/uploads`, c.editor, pdf);
    expect(upload.status).toBe(201);
    expect(upload.body.path.startsWith(`${c.ws}/${c.project}/`)).toBe(true);
    expect(upload.body.path).not.toContain("..");
    const minutes = (Date.parse(upload.body.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(9);
    expect(minutes).toBeLessThanOrEqual(10);

    const confirm = {
      path: upload.body.path,
      author: "client",
      receivedAt: "2026-12-11T10:00:00Z",
    };
    const missing = await t.call(
      "POST",
      `${P(c)}/uploads/confirm`,
      c.editor,
      confirm,
    );
    expect(missing.status).toBe(422);
    expect(missing.body.error.code).toBe("VALIDATION_FAILED");

    objects.set(upload.body.path, { size: 1000, mimeType: "application/pdf" });
    const made = await t.call(
      "POST",
      `${P(c)}/uploads/confirm`,
      c.editor,
      confirm,
    );
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ kind: "file", status: "pending" });
    expect((await events(c.project)).map((e) => e.type)).toEqual([
      "source.created",
    ]);
    expect(
      (await t.call("POST", `${P(c)}/uploads/confirm`, c.editor, confirm))
        .status,
    ).toBe(409);
  });

  it("checks the stored object, not the request", async () => {
    const upload = await t.call("POST", `${P()}/uploads`, f.editor, pdf);
    const confirm = () =>
      t.call("POST", `${P()}/uploads/confirm`, f.editor, {
        path: upload.body.path,
        author: "you",
        receivedAt: "2026-12-11T10:00:00Z",
      });
    objects.set(upload.body.path, {
      size: 30_000_000,
      mimeType: "application/pdf",
    });
    expect((await confirm()).status).toBe(413);
    objects.set(upload.body.path, { size: 10, mimeType: "application/zip" });
    expect((await confirm()).status).toBe(415);
  });

  it("refuses a path of another project", async () => {
    const response = await t.call("POST", `${P()}/uploads/confirm`, f.editor, {
      path: `${f.ws}/${randomUUID()}/x/a.pdf`,
      author: "you",
      receivedAt: "2026-12-11T10:00:00Z",
    });
    expect(response.status).toBe(422);
  });

  it("limits type, size and audio length", async () => {
    const ask = (body: object, user = f.editor) =>
      t.call("POST", `${P()}/uploads`, user, body);
    expect((await ask(pdf, f.viewer)).status).toBe(403);
    expect((await ask({ ...pdf, mimeType: "application/zip" })).status).toBe(
      415,
    );
    expect((await ask({ ...pdf, sizeBytes: 21 * 1024 * 1024 })).status).toBe(
      413,
    );
    const audio = {
      fileName: "a.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: 1000,
    };
    expect((await ask(audio)).status).toBe(422);
    expect((await ask({ ...audio, durationSeconds: 3601 })).status).toBe(413);
    expect((await ask({ ...audio, durationSeconds: 60 })).status).toBe(201);
  });
});

describe("quick analyse import", () => {
  it("creates the client, project and source together", async () => {
    const c = await fixture();
    const url = `/v1/workspaces/${c.ws}/quick-import`;
    const body = { clientName: "Meena", text: "Need a website for my shop." };
    expect((await t.call("POST", url, c.viewer, body)).status).toBe(403);
    expect(
      (await t.call("POST", url, c.editor, { clientName: "Meena" })).status,
    ).toBe(422);
    const made = await t.call("POST", url, c.editor, body);
    expect(made.status).toBe(201);
    expect((await events(made.body.projectId)).map((e) => e.type)).toEqual([
      "source.created",
    ]);
    const project = await t.call(
      "GET",
      `/v1/workspaces/${c.ws}/projects/${made.body.projectId}`,
      c.viewer,
    );
    expect(project.body).toMatchObject({
      clientId: made.body.clientId,
      title: "Meena",
    });
  });
});
