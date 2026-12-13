"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/ui";

export function SignForm({
  token,
  freelancerName,
}: {
  token: string;
  freelancerName: string;
}) {
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
  ).replace(/\/$/, "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiBase}/v1/portal/${encodeURIComponent(token)}/sign`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            signerName: name.trim(),
            agreed: true,
            ...(comment.trim() ? { comment: comment.trim() } : {}),
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(body?.error?.message ?? "Signing did not work. Try again.");
        return;
      }
      setDone(true);
    } catch {
      setError("Could not reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <p
        role="status"
        className="rounded-card border-border bg-surface border p-4"
      >
        Thank you. Your agreement has been recorded and {freelancerName} has
        been told.
      </p>
    );

  return (
    <form
      onSubmit={submit}
      className="rounded-card border-border bg-surface space-y-4 border p-4"
    >
      <h2 className="font-heading text-lg font-semibold">Agree and sign</h2>
      <label className="block space-y-1">
        <span className="text-small font-medium">Your full name</span>
        <input
          required
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          className="border-border w-full rounded border px-3 py-2"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-small font-medium">
          Anything to add? (optional)
        </span>
        <textarea
          maxLength={2000}
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="border-border w-full rounded border px-3 py-2"
        />
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
          className="mt-1"
        />
        <span>I agree this brief describes the project.</span>
      </label>
      <p className="text-small text-text-secondary">
        Typing your name records your agreement for project clarity. It is not a
        legally verified e-signature.
      </p>
      {error && (
        <p role="alert" className="text-small text-label-unclear">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        disabled={busy || !agreed || name.trim().length === 0}
      >
        {busy ? "Signing…" : "Agree and sign"}
      </Button>
    </form>
  );
}
