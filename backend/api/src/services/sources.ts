import {
  AddMessageSource,
  ConfirmUpload,
  LIMITS,
  QuickImport,
  RequestUpload,
  UPLOAD_TYPES,
} from "@briefready/contracts/v2";
import { clients, projects, sources, type Tx } from "@briefready/db";
import { createHash, randomUUID } from "node:crypto";
import type { z } from "zod";
import { UPLOAD_MINUTES } from "../config";
import { inProject, inWorkspace, type Request } from "../context";
import { fail, found } from "../errors";

export const listSources = (r: Request) =>
  inProject(r, "viewer", (tx, scope) => sources.list(tx, scope.projectId));

export const getSource = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) =>
    found(await sources.detail(tx, scope.projectId, r.params["sourceId"]!)),
  );

async function addMessage(
  tx: Tx,
  r: Request,
  scope: { workspaceId: string; projectId: string },
  input: {
    text: string;
    author: "client" | "you";
    channelLabel: string;
    receivedAt: Date;
  },
) {
  const plainText = input.text.trim();
  const contentHash = createHash("sha256").update(plainText).digest("hex");
  const earlier = await sources.findByHash(tx, scope.projectId, contentHash);
  if (earlier)
    fail(
      "CONFLICT",
      `This text was already added on ${earlier.createdAt.toISOString()}.`,
      {
        details: {
          sourceId: earlier.id,
          firstAddedAt: earlier.createdAt.toISOString(),
        },
      },
    );
  return sources.create(tx, r.cause, scope, {
    kind: "message",
    author: input.author,
    channelLabel: input.channelLabel,
    receivedAt: input.receivedAt,
    plainText,
    contentHash,
  });
}

export const addMessageSource = (
  r: Request,
  body: z.infer<typeof AddMessageSource>,
) =>
  inProject(r, "editor", (tx, scope) =>
    addMessage(tx, r, scope, {
      ...body,
      receivedAt: new Date(body.receivedAt),
    }),
  );

export const retrySource = (r: Request) =>
  inProject(r, "editor", async (tx, scope) => {
    const id = r.params["sourceId"]!;
    found(await sources.get(tx, scope.projectId, id));
    return (
      (await sources.retry(tx, r.cause, scope, id)) ??
      fail("CONFLICT", "Only a failed source can be retried.")
    );
  });

const allowedType = (mimeType: string) =>
  (UPLOAD_TYPES as readonly string[]).includes(mimeType) ||
  fail("UNSUPPORTED_FILE", "This kind of file is not supported.");

const allowedSize = (bytes: number) =>
  bytes <= LIMITS.fileBytes ||
  fail("PAYLOAD_TOO_LARGE", "A file can be at most 20 MB.");

/** The name becomes part of a storage path, so it keeps only safe characters. */
const safeName = (fileName: string) =>
  fileName
    .split(/[/\\]/)
    .pop()!
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^\.+/, "")
    .slice(-100) || "file";

export const requestUpload = async (
  r: Request,
  body: z.infer<typeof RequestUpload>,
) => {
  const scope = await inProject(r, "editor", async (_tx, s) => s);
  allowedType(body.mimeType);
  allowedSize(body.sizeBytes);
  if (body.mimeType.startsWith("audio/")) {
    if (body.durationSeconds === undefined)
      fail("VALIDATION_FAILED", "Send durationSeconds for audio.");
    if (body.durationSeconds! > LIMITS.audioSeconds)
      fail("PAYLOAD_TOO_LARGE", "Audio can be at most 60 minutes.");
  }
  const issued = Date.now();
  // the issue time is part of the path, so confirm can enforce the 10 minutes
  const path = `${scope.workspaceId}/${scope.projectId}/${issued}-${randomUUID()}/${safeName(body.fileName)}`;
  return {
    path,
    ...(await r.storage.createUpload(path)),
    expiresAt: new Date(issued + UPLOAD_MINUTES * 60_000).toISOString(),
  };
};

export const confirmUpload = async (
  r: Request,
  body: z.infer<typeof ConfirmUpload>,
) => {
  const scope = await inProject(r, "editor", async (_tx, s) => s);
  const prefix = `${scope.workspaceId}/${scope.projectId}/`;
  const parts = body.path.startsWith(prefix)
    ? /^(\d{13})-[0-9a-f-]{36}\/([A-Za-z0-9._-]+)$/.exec(
        body.path.slice(prefix.length),
      )
    : null;
  if (!parts || parts[2]!.startsWith("."))
    fail("VALIDATION_FAILED", "That upload does not belong to this project.");
  if (Date.now() - Number(parts![1]) > UPLOAD_MINUTES * 60_000)
    fail("VALIDATION_FAILED", "The upload link expired. Upload again.");
  const object =
    (await r.storage.stat(body.path)) ??
    fail("VALIDATION_FAILED", "The file has not been uploaded.");
  allowedType(object.mimeType);
  allowedSize(object.size);

  return inProject(r, "editor", async (tx, s) => {
    if (await sources.findByPath(tx, s.projectId, body.path))
      fail("CONFLICT", "This upload was already added.");
    return sources.create(tx, r.cause, s, {
      kind: object.mimeType.startsWith("audio/")
        ? "voice_note"
        : object.mimeType === "message/rfc822"
          ? "email"
          : "file",
      author: body.author,
      channelLabel: body.channelLabel,
      receivedAt: new Date(body.receivedAt),
      fileName: parts![2]!,
      mimeType: object.mimeType,
      sizeBytes: object.size,
      storagePath: body.path,
    });
  });
};

/** "Save as project" from Quick analyse: the text is stored, the v1 result is not. */
export const quickImport = (r: Request, body: z.infer<typeof QuickImport>) =>
  inWorkspace(r, "editor", async (tx, workspaceId) => {
    const client = await clients.create(tx, r.cause, workspaceId, {
      displayName: body.clientName,
    });
    const project = await projects.create(tx, r.cause, workspaceId, {
      clientId: client.id,
      title: body.title ?? body.clientName,
    });
    const source = await addMessage(
      tx,
      r,
      { workspaceId, projectId: project.id },
      {
        text: body.text,
        author: "client",
        channelLabel: "Quick analyse",
        receivedAt: new Date(),
      },
    );
    return { clientId: client.id, projectId: project.id, sourceId: source.id };
  });
