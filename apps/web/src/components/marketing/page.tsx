import type { ReactNode } from "react";
import { Footer, SiteHeader } from "@/components/shell/shell";

/** A reading page: header, narrow column, footer. */
export function Page({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader cta />
      <main className="w-full flex-1">
        <div className="bg-brand-charcoal relative overflow-hidden text-white">
          <div className="max-w-text mx-auto px-4 py-10 sm:px-6">
            <h1 className="font-heading text-display rise font-bold">
              {title}
            </h1>
            <span aria-hidden className="bg-brand-yellow mt-3 block h-1 w-16" />
          </div>
          <span
            aria-hidden
            className="dot-grid text-brand-yellow absolute top-6 right-6 hidden h-24 w-36 sm:block"
          />
        </div>
        <div className="max-w-text mx-auto space-y-10 px-4 py-10 sm:px-6">
          {children}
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
    <section className="space-y-3">
      <h2 className="font-heading text-h2 font-semibold">{title}</h2>
      <span aria-hidden className="bg-brand-yellow block h-1 w-10" />
      {children}
    </section>
  );
}
