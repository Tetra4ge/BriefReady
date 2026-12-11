import type { ReactNode } from "react";
import { Footer, SiteHeader } from "./shell";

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
      <SiteHeader />
      <main className="max-w-text mx-auto w-full flex-1 space-y-8 px-4 py-8 sm:px-6">
        <h1 className="font-heading text-h1 font-semibold">{title}</h1>
        {children}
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
      {children}
    </section>
  );
}
