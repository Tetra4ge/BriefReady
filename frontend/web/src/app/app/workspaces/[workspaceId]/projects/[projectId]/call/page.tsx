"use client";

import type { Project } from "@briefready/contracts/v2";
import { createBrowserClient } from "@supabase/ssr";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Check, Mic } from "lucide-react";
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
          className="rounded-card bg-label-missing-bg text-label-missing px-4 py-3"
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
        <section className="rounded-dialog border-border bg-surface mx-auto max-w-2xl border p-8 text-center shadow-sm">
          <span
            aria-hidden
            className="bg-brand-yellow-soft text-brand-gold-ink inline-flex size-14 items-center justify-center rounded-full"
          >
            <Mic className="size-6" />
          </span>
          <h1 className="font-heading text-h1 mt-4 font-bold">
            Live discovery-call coach
          </h1>
          <p className="text-text-secondary mt-2">
            Confirm client consent to launch the live discovery-call coach.
          </p>
          <ul className="text-small text-text-secondary mx-auto mt-6 max-w-md space-y-2 text-left">
            <li className="flex items-start gap-2">
              <Check
                aria-hidden
                className="text-label-confirmed mt-0.5 size-4 shrink-0"
              />
              Your client agrees to live transcription before audio is captured.
            </li>
            <li className="flex items-start gap-2">
              <Check
                aria-hidden
                className="text-label-confirmed mt-0.5 size-4 shrink-0"
              />
              Use headphones so your microphone does not pick up the client.
            </li>
            <li className="flex items-start gap-2">
              <Check
                aria-hidden
                className="text-label-confirmed mt-0.5 size-4 shrink-0"
              />
              Findings from the call appear as suggestions you accept or ignore.
            </li>
          </ul>
          <button
            type="button"
            onClick={() => setConsentOpen(true)}
            className={`${buttonClass("primary")} mt-6 px-6`}
          >
            Confirm consent &amp; start call
          </button>
        </section>
      )}

      <ConsentModal
        open={consentOpen}
        onOpenChange={setConsentOpen}
        onConfirm={handleConfirmConsent}
        busy={starting}
      />
    </div>
  );
}
