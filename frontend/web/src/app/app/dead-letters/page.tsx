import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Page, Section } from "@/components/marketing/page";
import { supabase } from "@/server/auth";
import { DeadLetterConsole } from "./dead-letter-console";

export const metadata: Metadata = { title: "Dead letters · BriefReady" };
export const dynamic = "force-dynamic";

type Session = {
  workspaces: { id: string; name: string; role: string }[];
};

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

export default async function DeadLettersPage() {
  const { data } = await (await supabase()).auth.getSession();
  if (!data.session) redirect("/signin");
  const mine = await session(data.session.access_token);

  return (
    <Page title="Dead letters">
      <p className="text-sm">
        <Link href="/app" className="underline">
          ← Back to workspaces
        </Link>
      </p>
      {mine ? (
        <Section title="Failed deliveries">
          <DeadLetterConsole
            apiUrl={process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}
            token={data.session.access_token}
            workspaces={mine.workspaces}
          />
        </Section>
      ) : (
        <p role="alert">
          We could not reach the BriefReady service. Try again in a moment.
        </p>
      )}
    </Page>
  );
}
