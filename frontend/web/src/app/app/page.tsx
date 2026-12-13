import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Page, Section } from "@/components/marketing/page";
import { buttonClass } from "@/components/ui/cx";
import { supabase } from "@/server/auth";

export const metadata: Metadata = { title: "Your workspaces · BriefReady" };
export const dynamic = "force-dynamic";

type Session = {
  email: string | null;
  workspaces: { id: string; name: string; role: string }[];
};

/** Creates the personal workspace on first sign-in, then lists what the user has. */
async function session(token: string): Promise<Session | null> {
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/v1/session`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      },
    );
    return response.ok ? ((await response.json()) as Session) : null;
  } catch {
    return null;
  }
}

// The working screens (clients, projects, review) are built in Phase 13.
export default async function App() {
  const { data } = await (await supabase()).auth.getSession();
  // src/proxy.ts has already verified the token; the API verifies it again
  if (!data.session) redirect("/signin");
  const mine = await session(data.session.access_token);

  return (
    <Page
      wide
      title="Your workspaces"
      intro={mine?.email ? `Signed in as ${mine.email}` : undefined}
    >
      {mine ? (
        <Section title="Workspaces">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {mine.workspaces.map((w) => (
              <li key={w.id}>
                <Link
                  href={`/app/workspaces/${w.id}/projects`}
                  className="rounded-dialog border-border bg-surface lift hover:border-brand-yellow block border p-5"
                >
                  <span className="font-heading text-h3 block font-semibold">
                    {w.name}
                  </span>
                  <span className="text-small text-text-secondary mt-1 block capitalize">
                    {w.role} · Open projects →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <p
          role="alert"
          className="rounded-card bg-label-missing-bg text-label-missing px-4 py-3"
        >
          We could not reach the BriefReady service. Try again in a moment.
        </p>
      )}
      <div className="border-border flex flex-wrap items-center gap-4 border-t pt-6">
        <Link
          href="/app/dead-letters"
          className="text-small text-text-secondary hover:text-text-primary underline"
        >
          Dead letters
        </Link>
        <form action="/auth/signout" method="post">
          <button type="submit" className={buttonClass()}>
            Sign out
          </button>
        </form>
      </div>
    </Page>
  );
}
