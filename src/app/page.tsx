export default function Home() {
  return (
    <>
      <header className="bg-brand-charcoal px-6 py-4">
        <span className="font-heading text-h2 text-brand-yellow font-bold">
          BriefReady
        </span>
      </header>
      <main className="max-w-text mx-auto w-full flex-1 px-6 py-12">
        <h1 className="font-heading text-h1 sm:text-display font-bold">
          Turn a vague request into a clear brief
        </h1>
        <p className="text-text-secondary mt-4">
          Every point is labelled Confirmed, Unclear or Missing, and backed by
          the client&apos;s own words.
        </p>
        <p className="rounded-card border-border bg-surface shadow-card mt-8 border p-4">
          Hello BriefReady. The paste box arrives in Phase 1.
        </p>
      </main>
      <footer className="bg-brand-charcoal text-small px-6 py-4 text-white">
        Version {process.env.NEXT_PUBLIC_APP_VERSION ?? "0.1.0"}
      </footer>
    </>
  );
}
