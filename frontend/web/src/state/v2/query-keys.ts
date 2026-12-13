import type { ProjectStatus } from "@briefready/contracts/v2";

/**
 * Typed TanStack Query keys for every v2 project entity.
 * Hierarchical structure lets invalidations target one entity or a whole project.
 */
export const queryKeys = {
  all: ["v2"] as const,

  workspaces: () => [...queryKeys.all, "workspaces"] as const,

  projects: (workspaceId: string, status?: ProjectStatus) =>
    status
      ? ([
          ...queryKeys.all,
          "workspaces",
          workspaceId,
          "projects",
          { status },
        ] as const)
      : ([...queryKeys.all, "workspaces", workspaceId, "projects"] as const),

  project: (workspaceId: string, projectId: string) =>
    [
      ...queryKeys.all,
      "workspaces",
      workspaceId,
      "projects",
      projectId,
    ] as const,

  sources: (workspaceId: string, projectId: string) =>
    [...queryKeys.project(workspaceId, projectId), "sources"] as const,

  sourceSegments: (workspaceId: string, projectId: string, sourceId: string) =>
    [
      ...queryKeys.sources(workspaceId, projectId),
      sourceId,
      "segments",
    ] as const,

  items: (workspaceId: string, projectId: string) =>
    [...queryKeys.project(workspaceId, projectId), "items"] as const,

  questions: (workspaceId: string, projectId: string) =>
    [...queryKeys.project(workspaceId, projectId), "questions"] as const,

  brief: (workspaceId: string, projectId: string) =>
    [...queryKeys.project(workspaceId, projectId), "brief"] as const,

  runs: (workspaceId: string, projectId: string) =>
    [...queryKeys.project(workspaceId, projectId), "runs"] as const,

  approvals: (workspaceId: string, projectId: string) =>
    [...queryKeys.project(workspaceId, projectId), "approvals"] as const,
} as const;
