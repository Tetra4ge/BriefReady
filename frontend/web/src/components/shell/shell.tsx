"use client";

import { Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useAppContext } from "@/components/analyse/store";
import { Button, Modal, column, cx } from "@/components/ui/ui";

const NAV = [
  ["/how-it-works", "How it works"],
  ["/trust", "Trust"],
];

export function SiteHeader({
  newTab = false,
  cta = false,
  children,
}: {
  /** Offers the way into the tool from reading pages. */
  cta?: boolean;
  /** In the workspace, links open beside it so the work in memory is not lost. */
  newTab?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="bg-brand-charcoal sticky top-0 z-30 shrink-0 border-b border-white/10 print:hidden">
      <div
        className={cx(
          column,
          "flex min-h-16 flex-wrap items-center justify-between gap-x-4",
        )}
      >
        <Link
          href="/"
          target={newTab ? "_blank" : undefined}
          className="font-heading text-h2 flex min-h-10 items-center font-bold text-white"
        >
          Brief<span className="text-brand-yellow">Ready</span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-4">
          <nav aria-label="Pages" className="flex gap-1 sm:gap-2">
            {NAV.map(([href, label]) => (
              <Link
                key={href}
                href={href!}
                target={newTab ? "_blank" : undefined}
                className="text-small flex min-h-10 items-center rounded-full px-3 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                {label}
              </Link>
            ))}
          </nav>
          {cta && (
            <Link
              href="/analyse"
              className="rounded-card bg-brand-yellow text-brand-charcoal hidden min-h-10 items-center px-4 font-semibold sm:inline-flex"
            >
              Analyse a request
            </Link>
          )}
          {children}
        </div>
      </div>
    </header>
  );
}

export function Header() {
  const { state, startOver } = useAppContext();
  const [confirming, setConfirming] = useState(false);
  const inWorkspace = state.status === "analysing" || state.status === "ready";

  return (
    <>
      <SiteHeader newTab={inWorkspace}>
        {inWorkspace && (
          <Button
            variant="dark"
            onClick={() => (state.dirty ? setConfirming(true) : startOver())}
          >
            New request
          </Button>
        )}
      </SiteHeader>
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
    </>
  );
}

export function Footer() {
  return (
    <footer className="bg-brand-charcoal text-small border-t border-white/10 text-white/70 print:hidden">
      <div
        className={cx(
          column,
          "flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-6",
        )}
      >
        <span className="max-w-md">
          Your request is sent to an AI model for analysis and is not stored by
          BriefReady.
        </span>
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-1"
        >
          <Link className="hover:text-white" href="/how-it-works">
            How it works
          </Link>
          <Link className="hover:text-white" href="/trust">
            Trust
          </Link>
          <Link className="hover:text-white" href="/status">
            Status
          </Link>
          <a
            className="hover:text-white"
            href="https://github.com/Tetra4ge/BriefReady"
          >
            Repository
          </a>
          <span>Version {process.env.NEXT_PUBLIC_APP_VERSION || "0.1.0"}</span>
        </nav>
      </div>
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
    <div
      className={cx(
        "print:hidden",
        tone === "info"
          ? "bg-info-bg text-info"
          : "bg-label-unclear-bg text-label-unclear",
      )}
    >
      <p className={cx(column, "flex items-start gap-2 py-2")}>
        <Icon
          aria-hidden
          data-testid="banner-icon"
          className="mt-1 size-4 shrink-0"
        />
        <span>{children}</span>
      </p>
    </div>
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
