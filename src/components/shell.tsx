"use client";

import { Info, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAppContext } from "./store";
import { Button, Modal, cx } from "./ui";

export function Header() {
  const { state, startOver } = useAppContext();
  const [confirming, setConfirming] = useState(false);
  const inWorkspace = state.status === "analysing" || state.status === "ready";

  return (
    <header className="bg-brand-charcoal flex h-14 shrink-0 items-center justify-between px-4 sm:px-6 print:hidden">
      <span className="font-heading text-h2 font-bold text-white">
        Brief<span className="text-brand-yellow">Ready</span>
      </span>
      {inWorkspace && (
        <Button
          variant="dark"
          onClick={() => (state.dirty ? setConfirming(true) : startOver())}
        >
          New request
        </Button>
      )}
      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="New request"
      >
        <p>Start over? Your edits to this brief will be lost.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button onClick={() => setConfirming(false)}>Keep editing</Button>
          <Button
            variant="primary"
            onClick={() => {
              setConfirming(false);
              startOver();
            }}
          >
            Start over
          </Button>
        </div>
      </Modal>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="bg-brand-charcoal text-small flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-4 text-white sm:px-6 print:hidden">
      <span>
        Your request is sent to an AI model for analysis and is not stored by
        BriefReady.
      </span>
      <span>Version {process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1.0"}</span>
      <a className="underline" href="https://github.com/Tetra4ge/BriefReady">
        Repository
      </a>
    </footer>
  );
}

export function Banner({
  tone,
  children,
}: {
  tone: "info" | "warning";
  children: ReactNode;
}) {
  const Icon = tone === "info" ? Info : TriangleAlert;
  return (
    <p
      className={cx(
        "flex items-start gap-2 px-4 py-2 print:hidden",
        tone === "info"
          ? "bg-info-bg text-info"
          : "bg-label-unclear-bg text-label-unclear",
      )}
    >
      <Icon aria-hidden className="mt-1 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** One live region for the whole app, and the visible toast. */
export function Toaster() {
  const { toast, dismissToast, announcement } = useAppContext();
  return (
    <>
      <div role="status" className="sr-only">
        {announcement}
      </div>
      {toast && (
        <div
          key={toast.key}
          className="rounded-card bg-brand-charcoal fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-3 px-4 py-2 text-white shadow-lg print:hidden"
        >
          <span aria-hidden>{toast.message}</span>
          {toast.undo && (
            <Button
              variant="dark"
              onClick={() => {
                toast.undo!();
                dismissToast();
              }}
            >
              Undo
            </Button>
          )}
        </div>
      )}
    </>
  );
}
