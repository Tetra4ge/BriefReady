import {
  approvals,
  clients,
  portal,
  projects,
  withPortal,
} from "@briefready/db";
import type { QuestionSet } from "@briefready/contracts/v2";
import type { z } from "zod";
import { inProject, type Request } from "../context";
import { fail, found } from "../errors";

const DEFAULT_EXPIRY_DAYS = 14;

export function buildPortalUrl(webOrigin: string, token: string): string {
  return `${webOrigin.replace(/\/$/, "")}/p/${token}`;
}

export const createPortalLink = (
  r: Request,
  body: z.infer<typeof QuestionSet>,
  webOrigin: string,
) =>
  inProject(r, "editor", async (tx, scope) => {
    const expiresAt = new Date(
      Date.now() + DEFAULT_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );
    const created = await portal.createLink(tx, r.cause, scope, {
      questionIds: body.questionIds,
      expiresAt,
    });
    const url = buildPortalUrl(webOrigin, created.token);

    // Create notification approval if the client has a contact email.
    const project = await projects.get(tx, scope.workspaceId, scope.projectId);
    const client = project
      ? await clients.get(tx, scope.workspaceId, project.clientId)
      : undefined;

    let notificationApproval = null;
    if (client?.contactEmail) {
      notificationApproval = await approvals.request(
        tx,
        r.cause,
        scope,
        "portal_link",
        {
          linkId: created.id,
          to: client.contactEmail,
          subject: `A few questions about ${project?.title ?? "your project"}`,
          message: `Hi ${client.displayName}, please answer these quick questions when you have a moment: ${url}`,
        },
      );
    }

    return {
      id: created.id,
      url,
      expiresAt: expiresAt.toISOString(),
      notificationApproval,
    };
  });

export const revokePortalLink = (r: Request) =>
  inProject(r, "editor", async (tx, scope) => {
    const linkId = r.params["linkId"]!;
    await portal.revoke(tx, r.cause, scope, linkId);
    return { revoked: true };
  });

export const regeneratePortalLink = (r: Request, webOrigin: string) =>
  inProject(r, "editor", async (tx, scope) => {
    const linkId = r.params["linkId"]!;
    const expiresAt = new Date(
      Date.now() + DEFAULT_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );
    const next = found(
      await portal.regenerate(tx, r.cause, scope, linkId, expiresAt),
    );
    return {
      id: next.id,
      url: buildPortalUrl(webOrigin, next.token),
      expiresAt: expiresAt.toISOString(),
    };
  });

export async function getPublicPortal(db: Request["db"], token: string) {
  return withPortal(db, async (tx) => {
    const meta = await portal.open(tx, token);
    if (!meta || meta.status === "not_found") {
      fail("NOT_FOUND", "This link is not valid.");
    }
    if (meta.status === "expired") {
      return {
        status: "expired" as const,
        freelancerName: meta.freelancerName,
        projectTitle: meta.projectTitle,
        expiresAt: meta.expiresAt?.toISOString() ?? null,
        questions: [],
      };
    }

    const rows = await portal.questions(tx, token);
    return {
      status: "active" as const,
      freelancerName: meta.freelancerName,
      projectTitle: meta.projectTitle,
      expiresAt: meta.expiresAt?.toISOString() ?? null,
      questions: rows,
    };
  });
}

export async function submitPublicPortal(
  db: Request["db"],
  token: string,
  answers: { questionId: string; text: string }[],
) {
  return withPortal(db, async (tx) => {
    try {
      return await portal.submit(tx, token, answers);
    } catch {
      fail("FORBIDDEN", "This link is expired or invalid.");
    }
  });
}
