import {
  canTransition,
  ChangeProjectStatus,
  CreateClient,
  CreateProject,
  UpdateClient,
  UpdateProject,
} from "@briefready/contracts/v2";
import { clients, projects, workspaces } from "@briefready/db";
import type { z } from "zod";
import { inProject, inWorkspace, type Request } from "../context";
import { fail, found, stale } from "../errors";

export const listClients = (r: Request) =>
  inWorkspace(r, "viewer", (tx, ws) => clients.list(tx, ws));

export const createClient = (r: Request, body: z.infer<typeof CreateClient>) =>
  inWorkspace(r, "editor", (tx, ws) => clients.create(tx, r.cause, ws, body));

export const updateClient = (r: Request, body: z.infer<typeof UpdateClient>) =>
  inWorkspace(r, "editor", async (tx, ws) =>
    found(await clients.update(tx, r.cause, ws, r.params["clientId"]!, body)),
  );

export const deleteClient = (r: Request) =>
  inWorkspace(r, "editor", async (tx, ws) => {
    const id = r.params["clientId"]!;
    found(await clients.get(tx, ws, id));
    if (await clients.hasProjects(tx, id))
      fail("CONFLICT", "Delete this client's projects first.");
    await clients.remove(tx, r.cause, ws, id);
  });

export const listProjects = (r: Request) =>
  inWorkspace(r, "viewer", (tx, ws) => projects.list(tx, ws));

export const getProject = (r: Request) =>
  inProject(r, "viewer", async (_tx, _scope, project) => project);

export const createProject = (
  r: Request,
  body: z.infer<typeof CreateProject>,
) =>
  inWorkspace(r, "editor", async (tx, ws) => {
    found(await clients.get(tx, ws, body.clientId));
    return projects.create(tx, r.cause, ws, body);
  });

export const updateProject = (
  r: Request,
  body: z.infer<typeof UpdateProject>,
) =>
  inProject(r, "editor", async (tx, scope) => {
    if (body.clientId)
      found(await clients.get(tx, scope.workspaceId, body.clientId));
    return projects.update(
      tx,
      r.cause,
      scope.workspaceId,
      scope.projectId,
      body,
    );
  });

export const changeStatus = (
  r: Request,
  body: z.infer<typeof ChangeProjectStatus>,
) =>
  inProject(r, "editor", async (tx, scope, project) => {
    const { status: from } = project;
    if (!canTransition(from, body.to, "user"))
      fail(
        "INVALID_TRANSITION",
        `A project cannot go from ${from} to ${body.to}.`,
      );
    if (from === "discovery" && body.to === "ready" && !body.override) {
      const { readinessThreshold } = await workspaces.settings(
        tx,
        scope.workspaceId,
      );
      if (project.readinessPercent < readinessThreshold)
        fail(
          "INVALID_TRANSITION",
          `Readiness is ${project.readinessPercent}%, below ${readinessThreshold}%. Send override to mark it ready anyway.`,
        );
    }
    return (
      (await projects.setStatus(
        tx,
        r.cause,
        scope.workspaceId,
        scope.projectId,
        from,
        body.to,
      )) ?? stale()
    );
  });

export const deleteProject = async (r: Request) => {
  const files = await inProject(r, "editor", (tx, scope) =>
    projects.remove(tx, r.cause, scope.workspaceId, scope.projectId),
  );
  // only after the rows are gone for good
  await r.storage.remove(files);
};
