import {
  embeddings,
  items,
  memory,
  pastProjects,
  workspaces,
  briefs,
  approvals,
  clients,
  type Tx,
} from "@briefready/db";
import { draftProposal } from "@briefready/agents";
import type {
  CreatePastProject,
  UpdatePastProject,
} from "@briefready/contracts/v2";
import {
  estimateEffort,
  fuseRanks,
  LOCAL_EMBEDDING_MODEL,
  localEmbed,
} from "@briefready/core/memory";
import { createHash } from "node:crypto";
import type { z } from "zod";
import { inProject, inWorkspace, type Request } from "../context";
import { fail, found } from "../errors";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

async function search(
  tx: Tx,
  workspaceId: string,
  q: string,
  projectId?: string,
) {
  const vector = (
    await memory.vectorSegments(
      tx,
      workspaceId,
      LOCAL_EMBEDDING_MODEL,
      localEmbed(q),
      20,
      projectId,
    )
  )
    // a hashed embedding gives every segment some similarity; weak ones are noise
    .filter((h) => h.similarity >= 0.15)
    .map((h) => h.id);
  const keyword = await memory.keywordSegments(
    tx,
    workspaceId,
    q,
    20,
    projectId,
  );
  const cards = await memory.segmentCards(
    tx,
    workspaceId,
    fuseRanks([vector, keyword], 10),
  );
  return cards.map((c) => ({ ...c, receivedAt: c.receivedAt.toISOString() }));
}

export const searchProject = (r: Request) =>
  inProject(r, "viewer", (tx, scope) =>
    search(tx, scope.workspaceId, r.query["q"]!, scope.projectId),
  );

export const searchWorkspace = (r: Request) =>
  inWorkspace(r, "editor", (tx, workspaceId) =>
    search(tx, workspaceId, r.query["q"]!),
  );

const pastView = (
  p: NonNullable<Awaited<ReturnType<typeof pastProjects.get>>>,
) => ({
  id: p.id,
  title: p.title,
  projectTypes: p.projectTypes,
  scopeSummary: p.scopeSummary,
  actualEffortHours: p.actualEffortHours,
  completedAt: p.completedAt?.toISOString() ?? null,
  createdAt: p.createdAt.toISOString(),
});

async function embedPast(
  tx: Tx,
  workspaceId: string,
  p: { id: string; title: string; scopeSummary: string },
) {
  const text = `${p.title}\n${p.scopeSummary}`;
  await embeddings.upsert(
    tx,
    workspaceId,
    "past_project",
    p.id,
    LOCAL_EMBEDDING_MODEL,
    localEmbed(text),
    sha(text),
  );
}

export const listPastProjects = (r: Request) =>
  inWorkspace(r, "viewer", async (tx, ws) =>
    (await pastProjects.list(tx, ws)).map(pastView),
  );

export const createPastProject = (
  r: Request,
  body: z.infer<typeof CreatePastProject>,
) =>
  inWorkspace(r, "editor", async (tx, ws) => {
    const made = await pastProjects.create(tx, r.cause, ws, body);
    await embedPast(tx, ws, made);
    return pastView(made);
  });

export const updatePastProject = (
  r: Request,
  body: z.infer<typeof UpdatePastProject>,
) =>
  inWorkspace(r, "editor", async (tx, ws) => {
    const made = found(
      await pastProjects.update(
        tx,
        r.cause,
        ws,
        r.params["pastProjectId"]!,
        body,
      ),
    );
    await embedPast(tx, ws, made);
    return pastView(made);
  });

export const deletePastProject = (r: Request) =>
  inWorkspace(r, "editor", async (tx, ws) => {
    if (
      !(await pastProjects.remove(tx, r.cause, ws, r.params["pastProjectId"]!))
    )
      fail("NOT_FOUND", "There is no such past project.");
  });

const confirmed = async (tx: Tx, projectId: string) =>
  (await items.list(tx, projectId)).filter(
    (i) => !i.hidden && i.current.label === "confirmed",
  );

export const closingPrefill = (r: Request) =>
  inProject(r, "editor", async (tx, scope, project) => ({
    title: project.title,
    projectTypes: project.projectTypes,
    scopeSummary: (await confirmed(tx, scope.projectId))
      .map((i) => `${i.slot.replaceAll("_", " ")}: ${i.current.summary}`)
      .join("\n"),
  }));

async function estimateFor(
  tx: Tx,
  project: { workspaceId?: string; projectTypes: string[] },
  workspaceId: string,
  projectId: string,
) {
  const text = (await confirmed(tx, projectId))
    .map((i) => i.current.summary)
    .join("\n");
  const matches = await memory.similarPastProjects(
    tx,
    workspaceId,
    LOCAL_EMBEDDING_MODEL,
    localEmbed(text),
    project.projectTypes,
    10,
  );
  return estimateEffort(
    matches.map((m) => ({
      id: m.id,
      title: m.title,
      similarity: m.similarity,
      hours: m.hours,
    })),
  );
}

export const getEstimate = (r: Request) =>
  inProject(r, "viewer", (tx, scope, project) =>
    estimateFor(tx, project, scope.workspaceId, scope.projectId),
  );

export const createProposal = (r: Request, body: { force: boolean }) => {
  // the draft is only filed as an approval; nothing is sent
  return inProject(r, "editor", async (tx, scope, project) => {
    const facts = await confirmed(tx, scope.projectId);
    if (!facts.length)
      fail(
        "INVALID_TRANSITION",
        "Nothing is confirmed yet, so there is nothing to propose.",
      );
    const { readinessThreshold, standardTerms } = await workspaces.settings(
      tx,
      scope.workspaceId,
    );
    if (project.readinessPercent < readinessThreshold && !body.force)
      fail(
        "INVALID_TRANSITION",
        `Readiness is ${project.readinessPercent}%, below ${readinessThreshold}%. Send force to draft anyway.`,
      );
    const latest = (await briefs.list(tx, scope.projectId))[0];
    const snapshot = latest
      ? typeof latest.snapshot === "string"
        ? JSON.parse(latest.snapshot)
        : latest.snapshot
      : null;
    const estimate = await estimateFor(
      tx,
      project,
      scope.workspaceId,
      scope.projectId,
    );
    const client = await clients.get(tx, scope.workspaceId, project.clientId);
    const draft = await draftProposal(
      {
        projectTitle: project.title,
        clientName: client?.displayName ?? null,
        items: facts.map((i) => ({
          id: i.id,
          slot: i.slot,
          summary: i.current.summary,
        })),
        notCovered: (snapshot?.brief?.notCovered as string[] | undefined) ?? [],
        standardTerms: standardTerms ?? [],
        estimate,
      },
      r.gateway ?? null,
    );
    return approvals.request(tx, r.cause, scope, "proposal", {
      draft,
      to: client?.contactEmail ?? null,
      subject: `Proposal: ${project.title}`,
      message: draft.text,
    });
  });
};
