"use client";

import type { WorkspaceDetail } from "@briefready/contracts/v2";
import { createBrowserClient } from "@supabase/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { z } from "zod";
import { LiveToast, SettingsPanel } from "@/components/v2";
import { createApiV2Client } from "@/state/v2";

type WorkspaceDetailDto = z.infer<typeof WorkspaceDetail>;

async function getAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const client = createBrowserClient(url, key);
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function WorkspaceSettingsPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const queryClient = useQueryClient();
  const api = useMemo(() => createApiV2Client({ getAccessToken }), []);
  const [toast, setToast] = useState<string | null>(null);

  const key = ["v2", "workspace-detail", workspaceId] as const;

  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: () =>
      api.request<WorkspaceDetailDto>(`/v1/workspaces/${workspaceId}`),
  });

  if (isLoading || !data) {
    return (
      <p className="text-small text-text-secondary">
        {error ? "Could not load workspace settings." : "Loading settings…"}
      </p>
    );
  }

  return (
    <>
      <SettingsPanel
        workspaceName={data.name}
        settings={data.settings}
        onSave={async (next) => {
          await api.request(`/v1/workspaces/${workspaceId}/settings`, {
            method: "PATCH",
            body: { revision: data.settings.revision, ...next },
          });
          await queryClient.invalidateQueries({ queryKey: key });
          setToast("Settings saved.");
        }}
        onInviteMember={async (email) => {
          await api.request(`/v1/workspaces/${workspaceId}/invites`, {
            method: "POST",
            body: { email, role: "editor" },
          });
          await queryClient.invalidateQueries({ queryKey: key });
          setToast(`Invite sent to ${email}.`);
        }}
      />
      <LiveToast message={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
