"use client";

import type { Approval, Estimate } from "@briefready/contracts/v2";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/ui";
import type { AgreementsRequest } from "./agreements-tab";

type EstimateDto = z.infer<typeof Estimate>;
type ApprovalDto = z.infer<typeof Approval>;

export function ProposalTab({
  basePath,
  workspaceId,
  projectId,
  readiness,
  request,
}: {
  basePath: string;
  workspaceId: string;
  projectId: string;
  readiness: number;
  request: AgreementsRequest;
}) {
  const [force, setForce] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ApprovalDto | null>(null);
  const estimate = useQuery({
    queryKey: ["estimate", basePath],
    queryFn: () => request<EstimateDto>(`${basePath}/estimate`),
  });
  const create = useMutation({
    mutationFn: () =>
      request<ApprovalDto>(`${basePath}/proposals`, {
        method: "POST",
        body: { force },
      }),
    onSuccess: (approval) => {
      setDraft(approval);
      setError(null);
    },
    onError: (e) =>
      setError(e instanceof Error ? e.message : "That did not work."),
  });
  const text = draft
    ? String((draft.payload as { draft?: { text?: string } }).draft?.text ?? "")
    : "";

  return (
    <div className="space-y-4">
      <section className="rounded-card border-border bg-surface space-y-1 border p-4">
        <h2 className="font-heading text-lg font-semibold">Effort estimate</h2>
        {estimate.data?.kind === "estimate" ? (
          <>
            <p>
              About {estimate.data.medianHours} hours (range{" "}
              {estimate.data.minHours} to {estimate.data.maxHours} hours).
            </p>
            <p className="text-small text-text-secondary">Based on:</p>
            <ul className="text-small list-disc pl-5">
              {estimate.data.basis.map((b) => (
                <li key={b.id}>
                  {b.title}: {b.hours} hours (similarity{" "}
                  {Math.round(b.similarity * 100)}%)
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>{estimate.data?.reason ?? "Checking your past projects…"}</p>
        )}
        <p className="text-small text-text-secondary">
          The figure comes only from your own past projects.{" "}
          <Link
            className="underline"
            href={`/app/workspaces/${workspaceId}/past-projects?from=${projectId}`}
          >
            Add a past project
          </Link>
        </p>
      </section>

      <section className="space-y-3">
        <div className="no-print flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            disabled={create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? "Drafting…" : "Draft a proposal"}
          </Button>
          {readiness < 70 && (
            <label className="text-small flex items-center gap-2">
              <input
                type="checkbox"
                checked={force}
                onChange={(e) => setForce(e.target.checked)}
              />
              Draft even though readiness is {readiness}%
            </label>
          )}
        </div>
        {error && (
          <p role="alert" className="text-small text-label-unclear">
            {error}
          </p>
        )}
        {draft && (
          <div className="space-y-2">
            <p className="text-small no-print">
              The draft is waiting in your approvals. Nothing has been sent.
            </p>
            <pre className="rounded-card border-border bg-surface whitespace-pre-wrap border p-4 font-sans">
              {text}
            </pre>
            <Button className="no-print" onClick={() => window.print()}>
              Print or save as PDF
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
