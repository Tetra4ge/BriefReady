"use client";

import type {
  Approval,
  BriefDiff,
  BriefVersion,
  BriefVersionSummary,
  ChangeRequest,
} from "@briefready/contracts/v2";
import type { Brief } from "@briefready/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { z } from "zod";
import { Button, copyText, cx } from "@/components/ui/ui";
import { BriefDocument } from "./brief-document";

type VersionSummary = z.infer<typeof BriefVersionSummary>;
type VersionDetail = z.infer<typeof BriefVersion>;
type DiffDto = z.infer<typeof BriefDiff>;
type ChangeDto = z.infer<typeof ChangeRequest>;
type ApprovalDto = z.infer<typeof Approval>;

export type AgreementsRequest = <T>(
  path: string,
  init?: { method?: "GET" | "POST"; body?: unknown },
) => Promise<T>;

const STATUS_TEXT: Record<VersionSummary["status"], string> = {
  draft: "Draft",
  sent: "Sent, waiting for signature",
  signed: "Signed",
  superseded: "Replaced",
};

const KIND_TEXT: Record<ChangeDto["kind"], string> = {
  addition: "Adds something",
  removal: "Removes something",
  change: "Changes something",
  clarification: "Clarifies something",
};

export function AgreementsTab({
  basePath,
  projectStatus,
  request,
  onChanged,
}: {
  basePath: string;
  projectStatus: string;
  request: AgreementsRequest;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<number | null>(null);
  const [compareWith, setCompareWith] = useState<number | null>(null);
  const [sent, setSent] = useState<ApprovalDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const versions = useQuery({
    queryKey: ["agreements", basePath, "versions"],
    queryFn: () => request<VersionSummary[]>(`${basePath}/briefs`),
  });
  const changes = useQuery({
    queryKey: ["agreements", basePath, "changes"],
    queryFn: () => request<ChangeDto[]>(`${basePath}/change-requests`),
  });
  const list = versions.data ?? [];
  const current = selected ?? list[0]?.number ?? null;
  const detail = useQuery({
    queryKey: ["agreements", basePath, "version", current],
    queryFn: () => request<VersionDetail>(`${basePath}/briefs/${current}`),
    enabled: current !== null,
  });
  const diff = useQuery({
    queryKey: ["agreements", basePath, "diff", compareWith, current],
    queryFn: () =>
      request<DiffDto>(`${basePath}/briefs/${compareWith}/diff/${current}`),
    enabled: current !== null && compareWith !== null,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["agreements", basePath] });
    onChanged();
  };
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : "That did not work.");

  const send = useMutation({
    mutationFn: (number: number) =>
      request<ApprovalDto>(`${basePath}/briefs/${number}/send`, {
        method: "POST",
      }),
    onSuccess: (approval) => {
      setSent(approval);
      setError(null);
      refresh();
    },
    onError: fail,
  });
  const decide = useMutation({
    mutationFn: (input: { id: string; action: "accept" | "reject" | "ask" }) =>
      request<ChangeDto>(
        `${basePath}/change-requests/${input.id}/${input.action}`,
        { method: "POST" },
      ),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: fail,
  });

  const open = (changes.data ?? []).filter((c) => c.status === "open");
  const latest = list[0];
  const canSend =
    projectStatus === "ready" && latest?.status === "draft" && !send.isPending;
  const version = detail.data;
  const url = sent ? String((sent.payload as { url?: string }).url ?? "") : "";

  return (
    <div className="space-y-6">
      {error && (
        <p role="alert" className="text-small text-label-unclear">
          {error}
        </p>
      )}

      <section aria-labelledby="changes-heading" className="space-y-3 no-print">
        <h2 id="changes-heading" className="font-heading text-lg font-semibold">
          Change requests{open.length ? ` (${open.length} open)` : ""}
        </h2>
        {open.length === 0 && (
          <p className="text-small text-text-secondary">
            Nothing in the signed brief is being questioned.
          </p>
        )}
        {open.map((c) => (
          <div
            key={c.id}
            className="rounded-card border-border bg-surface space-y-2 border p-4"
          >
            <p className="text-small text-text-secondary font-medium">
              {KIND_TEXT[c.kind]} · {c.slot.replaceAll("_", " ")} · signed
              version {c.againstVersion}
            </p>
            <blockquote className="border-border border-l-2 pl-3">
              &ldquo;{c.evidenceQuote}&rdquo;
            </blockquote>
            <dl className="text-small grid gap-1 sm:grid-cols-2">
              <div>
                <dt className="text-text-secondary">Signed</dt>
                <dd>{c.signedValue}</dd>
              </div>
              <div>
                <dt className="text-text-secondary">Now proposed</dt>
                <dd>{c.proposedValue}</dd>
              </div>
            </dl>
            <p className="text-small text-text-secondary">{c.impactNote}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: c.id, action: "accept" })}
              >
                Accept and make a new draft
              </Button>
              <Button
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: c.id, action: "reject" })}
              >
                Keep what was signed
              </Button>
              <Button
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: c.id, action: "ask" })}
              >
                Ask the client
              </Button>
            </div>
          </div>
        ))}
      </section>

      <section aria-labelledby="versions-heading" className="space-y-3">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <h2
            id="versions-heading"
            className="font-heading text-lg font-semibold"
          >
            Brief versions
          </h2>
          <div className="flex gap-2">
            <Button
              variant="primary"
              disabled={!canSend}
              title={
                canSend
                  ? undefined
                  : "Needs a ready project and a latest version that is a draft"
              }
              onClick={() => latest && send.mutate(latest.number)}
            >
              Send for signature
            </Button>
            {version?.status === "signed" && (
              <Button onClick={() => window.print()}>
                Print or save as PDF
              </Button>
            )}
          </div>
        </div>

        {sent && (
          <div className="rounded-card border-border bg-surface-muted no-print space-y-2 border p-3">
            <p className="text-small">
              The approval is in your inbox. Nothing reaches the client until
              you approve it. The signing link is below if you would rather send
              it yourself.
            </p>
            <div className="flex items-center gap-2">
              <code className="text-small break-all">{url}</code>
              <Button onClick={() => void copyText(url)}>Copy link</Button>
            </div>
          </div>
        )}

        <ul className="no-print flex flex-wrap gap-2" aria-label="Versions">
          {list.map((v) => (
            <li key={v.number}>
              <button
                type="button"
                aria-pressed={current === v.number}
                onClick={() => setSelected(v.number)}
                className={cx(
                  "rounded-chip border-border text-small border px-3 py-1",
                  current === v.number && "bg-brand-yellow font-semibold",
                )}
              >
                Version {v.number} · {STATUS_TEXT[v.status]}
              </button>
            </li>
          ))}
        </ul>

        {list.length > 1 && current !== null && (
          <label className="text-small no-print flex items-center gap-2">
            Compare version {current} with
            <select
              className="border-border rounded border px-2 py-1"
              value={compareWith ?? ""}
              onChange={(e) =>
                setCompareWith(e.target.value ? Number(e.target.value) : null)
              }
            >
              <option value="">nothing</option>
              {list
                .filter((v) => v.number !== current)
                .map((v) => (
                  <option key={v.number} value={v.number}>
                    version {v.number}
                  </option>
                ))}
            </select>
          </label>
        )}

        {diff.data && <DiffView diff={diff.data} />}

        {version && (
          <div className="rounded-card border-border bg-surface border p-4">
            <BriefDocument
              brief={version.snapshot.brief as unknown as Brief}
              signature={
                version.status === "signed" && version.signedByName
                  ? {
                      name: version.signedByName,
                      signedAt: version.signedAt ?? "",
                      version: version.number,
                      contentHash: version.contentHash,
                    }
                  : null
              }
            />
          </div>
        )}
        {list.length === 0 && (
          <p className="text-small text-text-secondary">
            No brief version yet. One is made as soon as something is confirmed.
          </p>
        )}
      </section>
    </div>
  );
}

function DiffView({ diff }: { diff: DiffDto }) {
  const none =
    !diff.fields.length &&
    !diff.checklist.added.length &&
    !diff.checklist.removed.length &&
    !diff.notCovered.added.length &&
    !diff.notCovered.removed.length;
  return (
    <div
      className="rounded-card border-border no-print space-y-2 border p-4"
      aria-label={`Differences between version ${diff.from} and version ${diff.to}`}
    >
      <h3 className="font-heading font-semibold">
        Version {diff.from} → version {diff.to}
      </h3>
      {none && <p className="text-small">No differences.</p>}
      {diff.fields.map((f) => (
        <div
          key={`${f.sectionId}-${f.fieldId}`}
          className="text-small grid gap-2 sm:grid-cols-2"
        >
          <p className="sm:col-span-2 font-medium">
            {f.label} ({f.kind})
          </p>
          <p className="bg-surface-muted rounded p-2">
            {f.before ?? <em>nothing</em>}
          </p>
          <p className="bg-surface-muted rounded p-2">
            {f.after ?? <em>nothing</em>}
          </p>
        </div>
      ))}
      {diff.notCovered.added.length > 0 && (
        <p className="text-small">
          Now not covered: {diff.notCovered.added.join(", ")}
        </p>
      )}
      {diff.notCovered.removed.length > 0 && (
        <p className="text-small">
          No longer not covered: {diff.notCovered.removed.join(", ")}
        </p>
      )}
    </div>
  );
}
