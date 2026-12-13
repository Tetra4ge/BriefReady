"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Headphones, Mic, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { buttonClass } from "@/components/ui/ui";

export function ConsentModal({
  open,
  onOpenChange,
  onConfirm,
  busy = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (consentConfirmedAt: string) => Promise<void> | void;
  busy?: boolean;
}) {
  const [agreed, setAgreed] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="rounded-card border-border bg-surface shadow-card fixed top-1/2 left-1/2 z-50 w-[min(92vw,32rem)] -translate-x-1/2 -translate-y-1/2 border p-6 focus:outline-none">
          <Dialog.Title className="font-heading text-h2 flex items-center gap-2 font-semibold">
            <ShieldAlert aria-hidden className="text-brand-yellow size-5" />
            Confirm client transcription consent
          </Dialog.Title>
          <Dialog.Description className="text-small text-text-secondary mt-2">
            Audio capture cannot begin until your client has agreed to live
            transcription. Consent time is permanently recorded on the call.
          </Dialog.Description>

          <div className="bg-surface-muted border-border mt-4 space-y-2 rounded-lg border p-3 text-sm">
            <p className="font-medium">Optional line to read aloud:</p>
            <p className="text-text-secondary italic">
              &ldquo;Before we dive in, are you okay if I run live note-taking
              transcription so I don&apos;t miss any details?&rdquo;
            </p>
          </div>

          <div className="text-small text-text-secondary mt-3 flex items-center gap-2">
            <Headphones aria-hidden className="size-4 shrink-0" />
            <span>
              Tip: Use headphones so your microphone doesn&apos;t pick up the
              client&apos;s speaker audio.
            </span>
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-1 size-4 accent-brand-charcoal"
            />
            <span>
              I confirm the client has agreed to live transcription for this
              discovery call.
            </span>
          </label>

          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button
                type="button"
                className={buttonClass("secondary")}
                disabled={busy}
              >
                Cancel
              </button>
            </Dialog.Close>
            <button
              type="button"
              disabled={!agreed || busy}
              onClick={() => onConfirm(new Date().toISOString())}
              className={buttonClass("primary")}
            >
              <Mic aria-hidden className="size-4" />
              {busy ? "Starting call..." : "Confirm & start capture"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
