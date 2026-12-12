"use client";

import { createBrowserClient } from "@supabase/ssr";
import { FolderPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Modal } from "@/components/ui/ui";
import {
  ApiV2ClientError,
  createApiV2Client,
} from "@/state/v2/api-client";

const PENDING_IMPORT_KEY = "briefready:pending-quick-import";

export const PROVENANCE_NOTE =
  "Your request will be analysed again as a full project with complete provenance. Results may differ slightly because it uses a newer model run, with every quote linked to a source.";

type PendingImport = {
  text: string;
  clientName: string;
  title: string;
};

type SessionSummary = {
  workspaces: { id: string; name: string; role: string }[];
};

function savePendingImport(draft: PendingImport): void {
  try {
    sessionStorage.setItem(PENDING_IMPORT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage failures (e.g., private browsing restrictions).
  }
}

function clearPendingImport(): void {
  try {
    sessionStorage.removeItem(PENDING_IMPORT_KEY);
  } catch {
    // Ignore storage failures.
  }
}

async function getBrowserAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;

  const client = createBrowserClient(url, key);
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export function SaveAsProjectButton({
  requestText,
  defaultTitle = "",
}: {
  requestText: string;
  defaultTitle?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [clientName, setClientName] = useState("");
  const [title, setTitle] = useState(defaultTitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const redirectToSignIn = () => {
    savePendingImport({
      text: requestText,
      clientName: clientName.trim(),
      title: title.trim(),
    });
    router.push("/signin?next=/analyse");
  };

  const handleOpen = () => {
    setError(null);
    setOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedClient = clientName.trim();
    if (!trimmedClient) return;

    setBusy(true);
    setError(null);

    try {
      const token = await getBrowserAccessToken();
      if (!token) {
        redirectToSignIn();
        return;
      }

      const api = createApiV2Client({
        getAccessToken: () => token,
      });
      const session = await api.request<SessionSummary>("/v1/session", {
        method: "POST",
      });
      const workspace = session.workspaces[0];
      if (!workspace) {
        setError("No workspace is available for this account.");
        return;
      }

      const created = await api.quickImport(workspace.id, {
        clientName: trimmedClient,
        ...(title.trim() ? { title: title.trim() } : {}),
        text: requestText,
      });

      clearPendingImport();
      setOpen(false);
      router.push(
        `/app/workspaces/${workspace.id}/projects/${created.projectId}?imported=1`,
      );
    } catch (err) {
      if (err instanceof ApiV2ClientError && err.code === "UNAUTHENTICATED") {
        redirectToSignIn();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Could not save this request as a project. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button onClick={handleOpen}>
        <FolderPlus aria-hidden className="size-4" />
        Save as project
      </Button>

      <Modal
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="Save as project"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="rounded-card border-border bg-info-bg text-info text-small border p-3">
            {PROVENANCE_NOTE}
          </p>

          <label className="text-small block space-y-1">
            <span className="font-medium">Client name</span>
            <input
              type="text"
              required
              maxLength={120}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ananya Rao"
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>

          <label className="text-small block space-y-1">
            <span className="font-medium">Project title (optional)</span>
            <input
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bakery website"
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>

          {error && (
            <p role="alert" className="text-label-missing text-small">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={busy || clientName.trim().length === 0}
            >
              {busy ? "Saving…" : "Save and open project"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
