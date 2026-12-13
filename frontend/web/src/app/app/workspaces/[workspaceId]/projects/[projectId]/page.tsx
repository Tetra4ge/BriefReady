"use client";

import type {
  AgentRun,
  Item,
  ItemVersion,
  Project,
  Question,
  Source,
  SourceDetail,
} from "@briefready/contracts/v2";
import { createBrowserClient } from "@supabase/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import { ItemHistoryDrawer, ProjectWorkspace } from "@/components/v2";
import { buttonClass } from "@/components/ui/ui";
import {
  ApiV2ClientError,
  createApiV2Client,
  createRealtimeClient,
  queryKeys,
} from "@/state/v2";

type ProjectDto = z.infer<typeof Project>;
type ItemDto = z.infer<typeof Item>;
type ItemVersionDto = z.infer<typeof ItemVersion>;
type QuestionDto = z.infer<typeof Question>;
type SourceDto = z.infer<typeof Source>;
type SourceDetailDto = z.infer<typeof SourceDetail>;
type AgentRunDto = z.infer<typeof AgentRun>;

async function getAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const client = createBrowserClient(url, key);
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function ProjectDetailPage() {
  const { workspaceId, projectId } = useParams<{
    workspaceId: string;
    projectId: string;
  }>();
  const queryClient = useQueryClient();
  const api = useMemo(() => createApiV2Client({ getAccessToken }), []);

  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [historyItem, setHistoryItem] = useState<ItemDto | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [forbiddenMessage, setForbiddenMessage] = useState<string | null>(null);

  const basePath = `/v1/workspaces/${workspaceId}/projects/${projectId}`;

  const projectQuery = useQuery({
    queryKey: queryKeys.project(workspaceId, projectId),
    queryFn: () => api.request<ProjectDto>(basePath),
    enabled: !forbiddenMessage,
  });

  const itemsQuery = useQuery({
    queryKey: queryKeys.items(workspaceId, projectId),
    queryFn: () => api.request<ItemDto[]>(`${basePath}/items`),
    enabled: !forbiddenMessage,
  });

  const questionsQuery = useQuery({
    queryKey: queryKeys.questions(workspaceId, projectId),
    queryFn: () => api.request<QuestionDto[]>(`${basePath}/questions`),
    enabled: !forbiddenMessage,
  });

  const sourcesQuery = useQuery({
    queryKey: queryKeys.sources(workspaceId, projectId),
    queryFn: () => api.request<SourceDto[]>(`${basePath}/sources`),
    enabled: !forbiddenMessage,
  });

  const runsQuery = useQuery({
    queryKey: queryKeys.runs(workspaceId, projectId),
    queryFn: () => api.request<AgentRunDto[]>(`${basePath}/runs`),
    enabled: !forbiddenMessage,
  });

  const sourceDetailQuery = useQuery({
    queryKey: selectedSourceId
      ? queryKeys.sourceSegments(workspaceId, projectId, selectedSourceId)
      : ["v2", "source-none"],
    queryFn: () =>
      api.request<SourceDetailDto>(`${basePath}/sources/${selectedSourceId}`),
    enabled: Boolean(selectedSourceId) && !forbiddenMessage,
  });

  const historyQuery = useQuery({
    queryKey: ["v2", "item-history", workspaceId, projectId, historyItem?.id],
    queryFn: () =>
      api.request<ItemVersionDto[]>(
        `${basePath}/items/${historyItem!.id}/history`,
      ),
    enabled: Boolean(historyItem) && !forbiddenMessage,
  });

  // Derived during render, so no effect is needed to copy the error into state.
  const accessError =
    projectQuery.error ??
    itemsQuery.error ??
    questionsQuery.error ??
    sourcesQuery.error ??
    runsQuery.error;
  if (
    !forbiddenMessage &&
    accessError instanceof ApiV2ClientError &&
    accessError.code === "FORBIDDEN"
  ) {
    setForbiddenMessage(
      "You no longer have access to this project. It has been closed.",
    );
  }

  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_REALTIME_URL;
    if (!wsUrl || forbiddenMessage) return;

    const client = createRealtimeClient({
      wsUrl,
      queryClient,
      workspaceId,
      getTicket: async () => {
        const res = await api.requestRealtimeTicket(workspaceId);
        return res.ticket;
      },
      onForbidden: (pid) => {
        if (!pid || pid === projectId) {
          setForbiddenMessage(
            "You no longer have access to this project. It has been closed.",
          );
        }
      },
    });

    client.subscribe(projectId);
    void client.connect();

    return () => {
      client.disconnect();
    };
  }, [api, forbiddenMessage, projectId, queryClient, workspaceId]);

  const handleAddMessage = async (input: {
    text: string;
    author: "client" | "you";
    channelLabel: string;
  }) => {
    await api.request<SourceDto>(`${basePath}/sources/messages`, {
      method: "POST",
      body: {
        ...input,
        receivedAt: new Date().toISOString(),
      },
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.sources(workspaceId, projectId),
    });
    setToastMessage("Message added — processing started.");
  };

  if (forbiddenMessage) {
    return (
      <div
        role="alert"
        className="rounded-card border-border bg-label-missing-bg space-y-3 border p-6"
      >
        <h1 className="font-heading text-h2 text-label-missing font-semibold">
          Access removed
        </h1>
        <p className="text-small">{forbiddenMessage}</p>
        <Link
          href={`/app/workspaces/${workspaceId}/projects`}
          className={buttonClass()}
        >
          Back to projects
        </Link>
      </div>
    );
  }

  if (projectQuery.isLoading || !projectQuery.data) {
    return <p className="text-small text-text-secondary">Loading project…</p>;
  }

  return (
    <>
      <ProjectWorkspace
        project={projectQuery.data}
        items={itemsQuery.data ?? []}
        questions={questionsQuery.data ?? []}
        sources={sourcesQuery.data ?? []}
        selectedSourceDetail={sourceDetailQuery.data ?? null}
        runs={runsQuery.data ?? []}
        toastMessage={toastMessage}
        onDismissToast={() => setToastMessage(null)}
        onSelectSource={(id) => setSelectedSourceId(id)}
        onOpenHistory={(item) => setHistoryItem(item)}
        onAddMessage={handleAddMessage}
        agreements={{
          basePath,
          request: (path, init) => api.request(path, init),
          onChanged: () => {
            void queryClient.invalidateQueries({
              queryKey: queryKeys.project(workspaceId, projectId),
            });
            void queryClient.invalidateQueries({
              queryKey: queryKeys.items(workspaceId, projectId),
            });
          },
        }}
      />

      <ItemHistoryDrawer
        open={Boolean(historyItem)}
        slotName={historyItem?.slot ?? ""}
        versions={historyQuery.data ?? []}
        onClose={() => setHistoryItem(null)}
      />
    </>
  );
}
