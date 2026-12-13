import {
  approvals,
  briefs,
  changeRequests,
  clients,
  items,
  portal,
  projects,
  questions,
  withPortal,
} from "@briefready/db";
import {
  applyChange,
  buildSnapshot,
  diffSnapshots,
  snapshotHash,
  type BriefSnapshot,
  type SnapshotItem,
} from "@briefready/core/agreements";
import type { SlotId } from "@briefready/contracts";
import type { ChangeStatus } from "@briefready/contracts/v2";
import type { z } from "zod";
import type { SignBrief } from "@briefready/contracts/v2";
import { inProject, type Request } from "../context";
import { fail, found } from "../errors";
import { buildPortalUrl } from "./portal";

const SIGN_LINK_DAYS = 14;

const summary = (v: Awaited<ReturnType<typeof briefs.list>>[number]) => ({
  number: v.number,
  status: v.status,
  contentHash: v.contentHash,
  signedByName: v.signedByName,
  signedAt: v.signedAt?.toISOString() ?? null,
  createdAt: v.createdAt.toISOString(),
});

const full = (v: Awaited<ReturnType<typeof briefs.list>>[number]) => ({
  ...summary(v),
  snapshot: (typeof v.snapshot === "string"
    ? JSON.parse(v.snapshot)
    : v.snapshot) as BriefSnapshot,
});

export const listBriefs = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) =>
    (await briefs.list(tx, scope.projectId)).map(summary),
  );

const version = async (
  tx: Parameters<Parameters<typeof inProject>[2]>[0],
  projectId: string,
  number: string | undefined,
) => {
  const n = Number(number);
  if (!Number.isInteger(n))
    fail("NOT_FOUND", "There is no such brief version.");
  return found(await briefs.get(tx, projectId, n));
};

export const getBrief = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) =>
    full(await version(tx, scope.projectId, r.params["number"])),
  );

export const diffBriefs = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) => {
    const a = full(await version(tx, scope.projectId, r.params["number"]));
    const b = full(await version(tx, scope.projectId, r.params["other"]));
    return {
      from: a.number,
      to: b.number,
      ...diffSnapshots(a.snapshot, b.snapshot),
    };
  });

export const sendBrief = (r: Request) =>
  inProject(r, "editor", async (tx, scope, project) => {
    if (project.status !== "ready")
      fail(
        "INVALID_TRANSITION",
        "Only a project that is ready can be sent for signature.",
      );
    const target = await version(tx, scope.projectId, r.params["number"]);
    const latest = (await briefs.list(tx, scope.projectId))[0];
    if (target.status !== "draft" || latest?.number !== target.number)
      fail("CONFLICT", "Only the latest draft can be sent for signature.");
    const expiresAt = new Date(Date.now() + SIGN_LINK_DAYS * 86_400_000);
    const link = await briefs.send(
      tx,
      r.cause,
      scope,
      { id: target.id, number: target.number, contentHash: target.contentHash },
      expiresAt,
    );
    const client = await clients.get(tx, scope.workspaceId, project.clientId);
    const url = buildPortalUrl(
      r.webOrigin ?? "http://localhost:3000",
      link.token,
    );
    return approvals.request(tx, r.cause, scope, "brief_send", {
      linkId: link.id,
      briefVersionId: target.id,
      version: target.number,
      url,
      to: client?.contactEmail ?? null,
      subject: `Please review and sign: ${project.title}`,
      message: `Hi ${client?.displayName ?? "there"}, here is the brief for ${project.title}. Please read it and sign if it is right: ${url}`,
    });
  });

export const listChangeRequests = (r: Request) =>
  inProject(r, "viewer", async (tx, scope) =>
    (
      await changeRequests.list(
        tx,
        scope.projectId,
        r.query["status"] as ChangeStatus | undefined,
      )
    ).map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
  );

const openRequest = async (
  tx: Parameters<Parameters<typeof inProject>[2]>[0],
  projectId: string,
  id: string | undefined,
) => {
  const c = found(await changeRequests.get(tx, projectId, id!));
  if (c.status !== "open")
    fail("CONFLICT", "This change request was already decided.");
  return c;
};

const out = (
  c: NonNullable<Awaited<ReturnType<typeof changeRequests.get>>>,
) => ({
  ...c,
  createdAt: c.createdAt.toISOString(),
});

export const acceptChangeRequest = (r: Request) =>
  inProject(r, "editor", async (tx, scope) => {
    const c = await openRequest(tx, scope.projectId, r.params["changeId"]);
    const item = found(await items.get(tx, scope.projectId, c.itemId));
    const result = applyChange(
      c.kind as "addition" | "removal" | "change",
      item.current.summary,
      c.proposedValue,
    );
    await items.applyAccepted(
      tx,
      r.cause,
      scope,
      c.itemId,
      c.heldVersionId,
      result,
    );
    const decided = found(
      await changeRequests.decide(tx, r.cause, scope, c.id, "accepted"),
    );
    // a new draft that needs a new signature
    const inputs = await briefs.snapshotInputs(tx, scope.projectId);
    const snapshot = buildSnapshot({
      items: inputs.items as unknown as SnapshotItem[],
      activeSlots: inputs.activeSlots as SlotId[],
      types: [],
      standardTerms: inputs.standardTerms,
    });
    await briefs.createVersion(
      tx,
      r.cause,
      scope,
      snapshot,
      snapshotHash(snapshot),
    );
    const project = found(
      await projects.get(tx, scope.workspaceId, scope.projectId),
    );
    if (project.status === "signed")
      await projects.setStatus(
        tx,
        r.cause,
        scope.workspaceId,
        scope.projectId,
        "signed",
        "ready",
      );
    return out(decided);
  });

export const rejectChangeRequest = (r: Request) =>
  inProject(r, "editor", async (tx, scope) => {
    const c = await openRequest(tx, scope.projectId, r.params["changeId"]);
    return out(
      found(await changeRequests.decide(tx, r.cause, scope, c.id, "rejected")),
    );
  });

export const askAboutChangeRequest = (r: Request) =>
  inProject(r, "editor", async (tx, scope) => {
    const c = await openRequest(tx, scope.projectId, r.params["changeId"]);
    await questions.add(tx, r.cause, scope, [
      {
        slot: c.slot,
        tensionId: null,
        text: `You said "${c.evidenceQuote}". This differs from what was signed (${c.signedValue}). Which one should the project follow?`,
        why: "A signed point may be changing.",
        textSource: "template",
        score: 0,
        tier: "ask_first",
      },
    ]);
    return out(
      found(await changeRequests.decide(tx, r.cause, scope, c.id, "rejected")),
    );
  });

export async function getPublicBrief(db: Request["db"], token: string) {
  return withPortal(db, async (tx) => {
    const b = await portal.briefForSigning(tx, token);
    if (!b || b.state === "not_found")
      fail("NOT_FOUND", "This link is not valid.");
    return {
      state: b.state,
      projectTitle: b.projectTitle,
      freelancerName: b.freelancerName,
      versionNumber: b.versionNumber,
      snapshot:
        b.state === "ready" || b.state === "signed"
          ? typeof b.snapshot === "string"
            ? JSON.parse(b.snapshot)
            : b.snapshot
          : null,
      contentHash: b.contentHash,
      signedByName: b.signedByName,
      signedAt: b.signedAt?.toISOString() ?? null,
      expiresAt: b.expiresAt?.toISOString() ?? null,
    };
  });
}

export async function signPublicBrief(
  db: Request["db"],
  token: string,
  body: z.infer<typeof SignBrief>,
) {
  return withPortal(db, async (tx) => {
    try {
      const done = await portal.sign(tx, token, body.signerName, body.comment);
      return {
        signed: true as const,
        versionNumber: done.versionNumber,
        signedAt: done.signedAt.toISOString(),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/changed|already signed|not valid/i.test(message))
        fail("CONFLICT", message.replace(/^error: /, ""));
      throw error;
    }
  });
}
