"use client";

import type { Settings } from "@briefready/contracts/v2";
import { useState, type FormEvent } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/ui";

type SettingsDto = z.infer<typeof Settings>;

export function SettingsPanel({
  workspaceName,
  settings,
  onSave,
  onInviteMember,
}: {
  workspaceName: string;
  settings: SettingsDto;
  onSave: (next: {
    retentionDays: number | null;
    redactPersonalDetails: boolean;
    followUpHours: number;
    standardTerms: string[];
  }) => Promise<void> | void;
  onInviteMember?: (email: string) => Promise<void> | void;
}) {
  const [retentionDays, setRetentionDays] = useState(
    settings.retentionDays?.toString() ?? "",
  );
  const [redact, setRedact] = useState(settings.redactPersonalDetails);
  const [followUpHours, setFollowUpHours] = useState(
    String(settings.followUpHours),
  );
  const [termsText, setTermsText] = useState(settings.standardTerms.join("\n"));
  const [inviteEmail, setInviteEmail] = useState("");

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const parsedRetention = retentionDays.trim()
      ? Number.parseInt(retentionDays, 10)
      : null;
    const parsedFollowUp = Number.parseInt(followUpHours, 10) || 48;
    const standardTerms = termsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 10);

    await onSave({
      retentionDays: parsedRetention,
      redactPersonalDetails: redact,
      followUpHours: Math.min(336, Math.max(12, parsedFollowUp)),
      standardTerms,
    });
  };

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !onInviteMember) return;
    await onInviteMember(inviteEmail.trim());
    setInviteEmail("");
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="rounded-card border-border bg-surface space-y-4 border p-4"
      >
        <h2 className="font-heading text-h2 font-semibold">
          {workspaceName} settings
        </h2>

        <label className="text-small flex items-center gap-2">
          <input
            type="checkbox"
            checked={redact}
            onChange={(e) => setRedact(e.target.checked)}
          />
          <span>Redact personal details before sending text to the AI</span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-small block space-y-1">
            <span className="font-medium">Retention (days, blank = keep)</span>
            <input
              type="number"
              min={1}
              max={3650}
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>
          <label className="text-small block space-y-1">
            <span className="font-medium">Follow-up delay (hours)</span>
            <input
              type="number"
              min={12}
              max={336}
              value={followUpHours}
              onChange={(e) => setFollowUpHours(e.target.value)}
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>
        </div>

        <label className="text-small block space-y-1">
          <span className="font-medium">
            Standard terms (one per line, max 10)
          </span>
          <textarea
            rows={4}
            value={termsText}
            onChange={(e) => setTermsText(e.target.value)}
            className="rounded-card border-border bg-surface w-full border p-3 text-sm"
          />
        </label>

        <Button type="submit" variant="primary">
          Save settings
        </Button>
      </form>

      {onInviteMember && (
        <form
          onSubmit={handleInvite}
          className="rounded-card border-border bg-surface space-y-3 border p-4"
        >
          <h3 className="font-heading text-h3 font-semibold">Invite member</h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@example.com"
              className="rounded-card border-border bg-surface flex-1 border px-3 py-2 text-sm"
            />
            <Button type="submit">Send invite</Button>
          </div>
        </form>
      )}
    </div>
  );
}
