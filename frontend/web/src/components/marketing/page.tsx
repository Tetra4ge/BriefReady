import type { ReactNode } from "react";
import { Footer, SiteHeader } from "@/components/shell/shell";
import { column, cx } from "@/components/ui/cx";

/** A reading page: header, title band and body share the header's column. */
export function Page({
  title,
  intro,
  wide = false,
  children,
}: {
  title: string;
  /** One sentence under the title. */
  intro?: string;
  /** Use the full column, for lists and cards. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader cta />
      <main className="w-full flex-1">
        <div className="bg-brand-charcoal relative overflow-hidden text-white">
          <div className={cx(column, "py-12")}>
            <h1 className="font-heading text-display rise font-bold">
              {title}
            </h1>
            {intro && <p className="mt-3 max-w-xl text-white/70">{intro}</p>}
            <span aria-hidden className="bg-brand-yellow mt-4 block h-1 w-16" />
          </div>
          <span
            aria-hidden
            className="dot-grid text-brand-yellow/60 absolute top-8 right-8 hidden h-24 w-36 lg:block"
          />
        </div>
        <div className={cx(column, "py-12")}>
          <div className={cx("space-y-10", !wide && "max-w-text")}>
            {children}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

/** A centred card for sign-in and other single-purpose forms. */
export function AuthPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader cta />
      <main className="from-brand-yellow-soft/60 to-surface-muted flex flex-1 items-start justify-center bg-gradient-to-b via-transparent px-4 py-16 sm:py-24">
        <div className="rounded-dialog border-border bg-surface rise w-full max-w-md border p-8 shadow-xl">
          <h1 className="font-heading text-h1 font-bold">{title}</h1>
          {intro && <p className="text-text-secondary mt-2">{intro}</p>}
          <div className="mt-6 space-y-5">{children}</div>
        </div>
      </main>
      <Footer />
    </>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-dialog border-border bg-surface space-y-3 border p-6 shadow-sm sm:p-8">
      <h2 className="font-heading text-h2 font-semibold">{title}</h2>
      <span aria-hidden className="bg-brand-yellow block h-1 w-10" />
      {children}
    </section>
  );
}
