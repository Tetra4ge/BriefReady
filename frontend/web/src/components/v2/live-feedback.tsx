"use client";

import { cx } from "@/components/ui/ui";

/** Brief highlight pulse for cards updated by a live analysis run (respects reduced motion). */
export const changedCardClass = (changed: boolean): string =>
  cx(
    changed &&
      "ring-2 ring-brand-yellow bg-brand-yellow-soft/40 motion-safe:animate-pulse",
  );

/** Polite live region for screen-reader status announcements. */
export function LiveAnnouncer({ message }: { message: string | null }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="sr-only"
    >
      {message ?? ""}
    </div>
  );
}

/** Transient inline toast banner respecting accessible focus and contrast rules. */
export function LiveToast({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-card border-border bg-brand-charcoal fixed right-4 bottom-4 z-50 flex items-center gap-3 border px-4 py-3 text-sm text-white shadow-lg"
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-brand-yellow hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Dismiss
      </button>
    </div>
  );
}
