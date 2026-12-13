"use client";

import type { Approval } from "@briefready/contracts/v2";
import { Check, Copy, Edit3, X } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { Button, copyText, cx } from "@/components/ui/ui";

type ApprovalDto = z.infer<typeof Approval>;

function previewTextFromPayload(payload: Record<string, unknown>): string {
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.body === "string") return payload.body;
  if (Array.isArray(payload.questions)) {
    return payload.questions
      .map((q, index) => {
        const text =
          q && typeof q === "object" && "text" in q
            ? String((q as { text: unknown }).text)
            : String(q);
        return `${index + 1}. ${text}`;
      })
      .join("\n");
  }
  return JSON.stringify(payload, null, 2);
}

function buildEditedPayload(
  original: Record<string, unknown>,
  editedText: string,
): Record<string, unknown> {
  if (typeof original.message === "string") {
    return { ...original, message: editedText };
  }
  if (typeof original.body === "string") {
    return { ...original, body: editedText };
  }
  const originalQuestions: unknown = original.questions;
  if (Array.isArray(originalQuestions)) {
    const lines = editedText
      .split("\n")
      .map((line) => line.replace(/^\d+\.\s*/, "").trim())
      .filter(Boolean);
    const updated = lines.map((text, idx) => {
      const prev: unknown = originalQuestions[idx];
      if (prev && typeof prev === "object") {
        return { ...(prev as Record<string, unknown>), text };
      }
      return { text };
    });
    return { ...original, questions: updated };
  }
  return { ...original, message: editedText };
}

export function ApprovalsInbox({
  approvals,
  emailConfigured = false,
  onDecide,
  onNotify,
}: {
  approvals: ApprovalDto[];
  emailConfigured?: boolean;
  onDecide: (input: {
    approvalId: string;
    decision: "approved" | "rejected";
    payload?: Record<string, unknown>;
  }) => Promise<void> | void;
  onNotify?: (message: string) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingCount = approvals.filter((a) => a.status === "pending").length;

  const startEdit = (approval: ApprovalDto) => {
    setEditingId(approval.id);
    setDraftText(previewTextFromPayload(approval.payload));
  };

  const handleDecision = async (
    approval: ApprovalDto,
    decision: "approved" | "rejected",
  ) => {
    setBusyId(approval.id);
    try {
      const editedPayload =
        decision === "approved" && editingId === approval.id
          ? buildEditedPayload(approval.payload, draftText)
          : undefined;
      await onDecide({
        approvalId: approval.id,
        decision,
        ...(editedPayload ? { payload: editedPayload } : {}),
      });
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-label="Approvals inbox" className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-h2 font-semibold">Approvals</h2>
        <span className="rounded-chip bg-brand-yellow-soft text-brand-charcoal text-small px-2.5 py-0.5 font-semibold">
          {pendingCount} {pendingCount === 1 ? "draft" : "drafts"} waiting
        </span>
      </header>

      {approvals.length === 0 ? (
        <p className="text-small text-text-secondary rounded-card border-border border p-4">
          No approvals waiting. Nothing is sent to a client without your
          approval.
        </p>
      ) : (
        <ul className="space-y-3">
          {approvals.map((approval) => {
            const preview = previewTextFromPayload(approval.payload);
            const isEditing = editingId === approval.id;
            const isBusy = busyId === approval.id;
            const isPending = approval.status === "pending";

            return (
              <li
                key={approval.id}
                className="rounded-card border-border bg-surface shadow-card space-y-3 border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-heading font-semibold capitalize">
                      {approval.kind.replaceAll("_", " ")}
                    </h3>
                    <p className="text-small text-text-secondary">
                      Created {new Date(approval.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={cx(
                      "rounded-chip text-small px-2 py-0.5 font-medium capitalize",
                      approval.status === "approved"
                        ? "bg-label-confirmed-bg text-label-confirmed"
                        : approval.status === "rejected"
                          ? "bg-label-missing-bg text-label-missing"
                          : "bg-label-unclear-bg text-label-unclear",
                    )}
                  >
                    {approval.status === "approved"
                      ? emailConfigured
                        ? "Sent"
                        : "Ready to copy"
                      : approval.status}
                  </span>
                </div>

                {isEditing ? (
                  <label className="block space-y-1">
                    <span className="text-small font-medium">
                      Edit draft before approving
                    </span>
                    <textarea
                      rows={5}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      className="rounded-card border-border bg-surface w-full border p-3 text-sm"
                    />
                  </label>
                ) : (
                  <pre className="rounded-card border-border bg-surface-muted border p-3 font-sans text-sm whitespace-pre-wrap">
                    {preview}
                  </pre>
                )}

                {isPending ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      disabled={isBusy}
                      onClick={() => void handleDecision(approval, "approved")}
                    >
                      <Check aria-hidden className="size-4" />
                      {isEditing ? "Save & approve" : "Approve"}
                    </Button>
                    <Button
                      disabled={isBusy}
                      onClick={() =>
                        isEditing ? setEditingId(null) : startEdit(approval)
                      }
                    >
                      <Edit3 aria-hidden className="size-4" />
                      {isEditing ? "Cancel edit" : "Edit text"}
                    </Button>
                    <Button
                      disabled={isBusy}
                      onClick={() => void handleDecision(approval, "rejected")}
                    >
                      <X aria-hidden className="size-4" />
                      Reject
                    </Button>
                  </div>
                ) : (
                  approval.status === "approved" && (
                    <div className="flex items-center gap-2">
                      <Button
                        onClick={async () => {
                          if (await copyText(preview)) {
                            onNotify?.("Approved draft copied.");
                          }
                        }}
                      >
                        <Copy aria-hidden className="size-4" />
                        Copy message
                      </Button>
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
