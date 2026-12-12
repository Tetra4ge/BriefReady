import type { Metadata } from "next";
import { PortalForm, type PortalQuestionItem } from "./portal-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Project questions · BriefReady",
  robots: { index: false, follow: false },
};

type PortalPayload =
  | {
      status: "active";
      freelancerName: string;
      projectTitle: string;
      expiresAt: string | null;
      questions: PortalQuestionItem[];
    }
  | {
      status: "expired";
      freelancerName: string;
      projectTitle: string;
      expiresAt: string | null;
      questions: [];
    };

async function fetchPortal(token: string): Promise<PortalPayload | null> {
  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
  ).replace(/\/$/, "");
  try {
    const res = await fetch(
      `${apiBase}/v1/portal/${encodeURIComponent(token)}`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return null;
    return (await res.json()) as PortalPayload;
  } catch {
    return null;
  }
}

export default async function ClientPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const portal = await fetchPortal(token);

  if (!portal || portal.status === "expired") {
    const freelancer = portal?.freelancerName || "the freelancer";
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div
          role="alert"
          className="rounded-card border-border bg-surface space-y-3 border p-6"
        >
          <h1 className="font-heading text-h2 font-semibold">Link expired</h1>
          <p className="text-text-secondary">
            This link has expired. Ask {freelancer} for a new one.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <header className="space-y-2">
        <p className="text-small text-text-secondary font-medium">
          {portal.freelancerName}
        </p>
        <h1 className="font-heading text-h1 font-semibold">
          {portal.projectTitle}
        </h1>
        <p className="text-small text-text-secondary">
          Your answers are sent directly to {portal.freelancerName} and are only
          used to clarify this project brief. No sign-in or tracking is used.
        </p>
        {portal.expiresAt && (
          <p className="text-small text-text-secondary">
            Link expires {new Date(portal.expiresAt).toLocaleDateString()}.
          </p>
        )}
      </header>

      <PortalForm
        token={token}
        freelancerName={portal.freelancerName}
        questions={portal.questions}
      />
    </main>
  );
}
