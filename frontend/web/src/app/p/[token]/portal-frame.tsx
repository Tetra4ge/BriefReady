import type { ReactNode } from "react";
import { cx } from "@/components/ui/cx";

/** What a client sees: a quiet brand bar and one readable column, no sign-in and no navigation. */
export function PortalFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="from-brand-yellow-soft/50 to-surface-muted flex min-h-screen flex-col bg-gradient-to-b via-transparent">
      <header className="bg-brand-charcoal">
        <div className="mx-auto flex min-h-14 max-w-3xl items-center px-4">
          <span className="font-heading text-h3 font-bold text-white">
            Brief<span className="text-brand-yellow">Ready</span>
          </span>
        </div>
      </header>
      <main
        className={cx(
          "mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-10",
          className,
        )}
      >
        {children}
      </main>
    </div>
  );
}
