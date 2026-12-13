import type { Metadata } from "next";
import type { Brief } from "@briefready/contracts";
import { BriefDocument } from "@/components/v2/brief-document";
import { SignForm } from "./sign-form";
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

type BriefPayload = {
  state: "ready" | "signed" | "outdated" | "expired";
  projectTitle: string;
  freelancerName: string;
  versionNumber: number | null;
  snapshot: { brief: Brief } | null;
  contentHash: string | null;
  signedByName: string | null;
  signedAt: string | null;
  expiresAt: string | null;
};

async function fetchBrief(token: string): Promise<BriefPayload | null> {
  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
  ).replace(/\/$/, "");
  try {
    const res = await fetch(
      `${apiBase}/v1/portal/${encodeURIComponent(token)}/brief`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return null;
    return (await res.json()) as BriefPayload;
  } catch {
    return null;
  }
}

function BriefPage({ token, brief }: { token: string; brief: BriefPayload }) {
  const messages = {
    outdated: `This brief changed. Ask ${brief.freelancerName} for the latest link.`,
    expired: `This link has expired. Ask ${brief.freelancerName} for a new one.`,
  } as const;
  if (
    brief.state === "outdated" ||
    brief.state === "expired" ||
    !brief.snapshot
  )
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <div
          role="alert"
          className="rounded-card border-border bg-surface space-y-3 border p-6"
        >
          <h1 className="font-heading text-h2 font-semibold">
            This link cannot be used
          </h1>
          <p className="text-text-secondary">
            {brief.state === "expired" ? messages.expired : messages.outdated}
          </p>
        </div>
      </main>
    );
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <header className="space-y-2">
        <p className="text-small text-text-secondary font-medium">
          {brief.freelancerName}
        </p>
        <h1 className="font-heading text-h1 font-semibold">
          {brief.projectTitle}
        </h1>
        <p className="text-small text-text-secondary">
          Please read the brief below. If it describes the project, you can sign
          at the bottom.
        </p>
      </header>
      <div className="rounded-card border-border bg-surface border p-4">
        <BriefDocument
          brief={brief.snapshot.brief}
          signature={
            brief.state === "signed" && brief.signedByName && brief.contentHash
              ? {
                  name: brief.signedByName,
                  signedAt: brief.signedAt ?? "",
                  version: brief.versionNumber ?? 0,
                  contentHash: brief.contentHash,
                }
              : null
          }
        />
      </div>
      {brief.state === "ready" ? (
        <SignForm token={token} freelancerName={brief.freelancerName} />
      ) : (
        <p role="status" className="text-small text-text-secondary">
          This brief is already signed.
        </p>
      )}
    </main>
  );
}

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
  const brief = await fetchBrief(token);
  if (brief) return <BriefPage token={token} brief={brief} />;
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
