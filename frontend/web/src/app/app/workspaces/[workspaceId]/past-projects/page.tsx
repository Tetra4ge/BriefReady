"use client";

import type { ClosingPrefill, PastProject } from "@briefready/contracts/v2";
import { createBrowserClient } from "@supabase/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { z } from "zod";
import { Button, PageHeading, inputClass } from "@/components/ui/ui";
import { createApiV2Client } from "@/state/v2";

type Past = z.infer<typeof PastProject>;
type Prefill = z.infer<typeof ClosingPrefill>;

async function getAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const client = createBrowserClient(url, key);
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function PastProjectsPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const from = useSearchParams().get("from");
  const queryClient = useQueryClient();
  const api = useMemo(() => createApiV2Client({ getAccessToken }), []);
  const base = `/v1/workspaces/${workspaceId}`;
  const key = ["past-projects", workspaceId];

  const list = useQuery({
    queryKey: key,
    queryFn: () => api.request<Past[]>(`${base}/past-projects`),
  });
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [hours, setHours] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  // "Mark project closed": the form starts from the signed brief
  useEffect(() => {
    if (!from) return;
    void api
      .request<Prefill>(`${base}/projects/${from}/closing-prefill`)
      .then((p) => {
        setTitle(p.title);
        setSummary(p.scopeSummary);
        setTypes(p.projectTypes);
      })
      .catch(() => {});
  }, [api, base, from]);

  const add = useMutation({
    mutationFn: () =>
      api.request<Past>(`${base}/past-projects`, {
        method: "POST",
        body: {
          title,
          projectTypes: types,
          scopeSummary: summary,
          actualEffortHours: hours === "" ? null : Number(hours),
        },
      }),
    onSuccess: () => {
      setTitle("");
      setSummary("");
      setHours("");
      setError(null);
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e) =>
      setError(e instanceof Error ? e.message : "Could not save."),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      api.request(`${base}/past-projects/${id}`, { method: "DELETE" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeading
        title="Past projects"
        description="Proposals base their effort estimate only on projects you record here. With fewer than three similar ones there is no estimate."
      />
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
        <form
          onSubmit={submit}
          className="rounded-dialog border-border bg-surface space-y-4 border p-6 shadow-sm"
        >
          <h2 className="font-heading text-h3 font-semibold">
            Record a past project
          </h2>
          <label className="block space-y-1">
            <span className="text-small font-medium">Title</span>
            <input
              required
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-small font-medium">What it covered</span>
            <textarea
              rows={4}
              value={summary}
              maxLength={4000}
              onChange={(e) => setSummary(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-small font-medium">Actual hours</span>
            <input
              type="number"
              min={0}
              step="0.5"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className={`${inputClass} sm:w-40`}
            />
          </label>
          {error && (
            <p role="alert" className="text-small text-label-unclear">
              {error}
            </p>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={add.isPending || !title.trim()}
          >
            Save past project
          </Button>
        </form>

        <ul className="space-y-3" aria-label="Past projects">
          {list.data?.map((p) => (
            <li
              key={p.id}
              className="rounded-dialog border-border bg-surface flex items-start justify-between gap-3 border p-5 shadow-sm"
            >
              <div>
                <p className="font-heading font-semibold">{p.title}</p>
                <p className="text-small text-text-secondary">
                  {p.actualEffortHours === null
                    ? "Hours not recorded"
                    : `${p.actualEffortHours} hours`}
                </p>
                <p className="text-small mt-2 whitespace-pre-line">
                  {p.scopeSummary}
                </p>
              </div>
              <Button onClick={() => remove.mutate(p.id)}>Delete</Button>
            </li>
          ))}
          {list.data?.length === 0 && (
            <li className="text-small text-text-secondary rounded-dialog border-border border border-dashed p-8 text-center">
              No past projects recorded yet.
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
