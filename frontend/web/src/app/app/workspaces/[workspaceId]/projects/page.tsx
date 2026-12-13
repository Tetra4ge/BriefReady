"use client";

import type { Client, Project } from "@briefready/contracts/v2";
import { createBrowserClient } from "@supabase/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import { useMemo } from "react";
import type { z } from "zod";
import { ProjectsDashboard } from "@/components/v2";
import { createApiV2Client, queryKeys } from "@/state/v2";

type ProjectDto = z.infer<typeof Project>;
type ClientDto = z.infer<typeof Client>;

async function getAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const client = createBrowserClient(url, key);
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function ProjectsPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const api = useMemo(() => createApiV2Client({ getAccessToken }), []);

  const {
    data: projects = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: queryKeys.projects(workspaceId),
    queryFn: () =>
      api.request<ProjectDto[]>(`/v1/workspaces/${workspaceId}/projects`),
  });

  const handleCreateProject = async (input: {
    title: string;
    clientName: string;
  }) => {
    const client = await api.request<ClientDto>(
      `/v1/workspaces/${workspaceId}/clients`,
      { method: "POST", body: { displayName: input.clientName } },
    );
    const created = await api.request<ProjectDto>(
      `/v1/workspaces/${workspaceId}/projects`,
      { method: "POST", body: { clientId: client.id, title: input.title } },
    );
    await queryClient.invalidateQueries({
      queryKey: queryKeys.projects(workspaceId),
    });
    router.push(`/app/workspaces/${workspaceId}/projects/${created.id}`);
  };

  if (isLoading) {
    return <p className="text-small text-text-secondary">Loading projects…</p>;
  }

  if (error) {
    return (
      <p role="alert" className="text-label-missing text-small">
        Could not load projects. Check your connection and try again.
      </p>
    );
  }

  return (
    <ProjectsDashboard
      projects={projects}
      onOpenProject={(projectId) =>
        router.push(`/app/workspaces/${workspaceId}/projects/${projectId}`)
      }
      onCreateProject={handleCreateProject}
    />
  );
}
