import type { AuthUser } from "@briefready/auth";
import { atLeast } from "@briefready/auth";
import type { CallTicketRecord, MemberRole } from "@briefready/contracts/v2";
import {
  projects,
  withUser,
  workspaces,
  type Cause,
  type Db,
  type Tx,
} from "@briefready/db";
import type { createLlmGateway } from "@briefready/llm";
import { fail, found } from "./errors";
import type { Storage } from "./storage";

export type EventPublisher = (
  topic: string,
  key: string,
  value: string,
  headers?: Record<string, string>,
) => Promise<void>;

export type Services = {
  db: Db;
  storage: Storage;
  publishEvent?: EventPublisher;
  /** Where the web app lives; links sent to clients start with it. */
  webOrigin?: string;
  /** The language model; without it, proposals are written from templates. */
  gateway?: ReturnType<typeof createLlmGateway>;
  issueCallTicket?: (
    record: CallTicketRecord,
  ) => Promise<{ ticket: string; expiresInSeconds: number }>;
};

/** What a use case gets for one request. */
export type Request = Services & {
  user: AuthUser;
  cause: Cause;
  params: Record<string, string>;
  query: Record<string, string | undefined>;
};

/**
 * The only way a workspace use case reaches the database: one transaction with
 * the caller's identity, after checking membership and role.
 */
export const inWorkspace = <T>(
  request: Request,
  needed: MemberRole,
  fn: (tx: Tx, workspaceId: string) => Promise<T>,
) =>
  withUser(request.db, request.user, async (tx) => {
    const workspaceId = request.params["workspaceId"]!;
    const workspace = found(await workspaces.findMine(tx, workspaceId));
    if (!atLeast(workspace.role, needed))
      fail("FORBIDDEN", "Your role does not allow this.");
    return fn(tx, workspaceId);
  });

/** The same, for use cases inside one project. */
export const inProject = <T>(
  request: Request,
  needed: MemberRole,
  fn: (
    tx: Tx,
    scope: { workspaceId: string; projectId: string },
    project: NonNullable<Awaited<ReturnType<typeof projects.get>>>,
  ) => Promise<T>,
) =>
  inWorkspace(request, needed, async (tx, workspaceId) => {
    const projectId = request.params["projectId"]!;
    const project = found(await projects.get(tx, workspaceId, projectId));
    return fn(tx, { workspaceId, projectId }, project);
  });
