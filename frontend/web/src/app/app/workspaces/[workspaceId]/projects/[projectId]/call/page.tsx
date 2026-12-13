"use client";

import type { Project } from "@briefready/contracts/v2";
import { createBrowserClient } from "@supabase/ssr";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { z } from "zod";
import { buttonClass } from "@/components/ui/ui";
import { CallScreen } from "@/components/v2/call/call-screen";
import { ConsentModal } from "@/components/v2/call/consent-modal";
import { createApiV2Client, queryKeys } from "@/state/v2";

type ProjectDto = z.infer<typeof Project>;

async function getAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const client = createBrowserClient(url, key);
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function LiveCallPage() {
  const { workspaceId, projectId } = useParams<{
    workspaceId: string;
    projectId: string;
  }>();
  const router = useRouter();
  const api = useMemo(() => createApiV2Client({ getAccessToken }), []);

  const [consentOpen, setConsentOpen] = useState(true);
  const [starting, setStarting] = useState(false);
  const [activeCall, setActiveCall] = useState<{
    callId: string;
    callTicket: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const projectQuery = useQuery({
    queryKey: queryKeys.project(workspaceId, projectId),
    queryFn: () =>
      api.request<ProjectDto>(
        `/v1/workspaces/${workspaceId}/projects/${projectId}`,
      ),
  });

  const handleConfirmConsent = async (consentConfirmedAt: string) => {
    setStarting(true);
    setError(null);
    try {
      const started = await api.startCall(workspaceId, projectId, {
        consentConfirmedAt,
        sttProvider: "deepgram",
        sttModel: "nova-2",
      });
      setActiveCall({
        callId: started.call.id,
        callTicket: started.callTicket,
      });
      setConsentOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start call.");
    } finally {
      setStarting(false);
    }
  };

  const handleEndCall = async () => {
    if (!activeCall) return;
    await api.endCall(workspaceId, projectId, activeCall.callId);
    router.push(`/app/workspaces/${workspaceId}/projects/${projectId}`);
  };

  const wsUrl = process.env.NEXT_PUBLIC_REALTIME_URL ?? "ws://localhost:4100";

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex items-center justify-between">
        <Link
          href={`/app/workspaces/${workspaceId}/projects/${projectId}`}
          className={buttonClass("secondary")}
        >
          ← Back to project
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-card border border-red-300 bg-red-50 p-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {activeCall ? (
        <CallScreen
          callId={activeCall.callId}
          callTicket={activeCall.callTicket}
          wsBaseUrl={wsUrl}
          projectTitle={projectQuery.data?.title ?? "Discovery Call"}
          onEndCall={handleEndCall}
        />
      ) : (
        <div className="rounded-card border-border bg-surface border p-6 text-center">
          <p className="font-medium">
            Confirm client consent to launch the live discovery-call coach.
          </p>
          <button
            type="button"
            onClick={() => setConsentOpen(true)}
            className={`${buttonClass("primary")} mt-3`}
          >
            Confirm consent &amp; start call
          </button>
        </div>
      )}

      <ConsentModal
        open={consentOpen}
        onOpenChange={setConsentOpen}
        onConfirm={handleConfirmConsent}
        busy={starting}
      />
    </main>
  );
}
