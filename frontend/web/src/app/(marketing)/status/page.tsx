import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Page, Section } from "@/components/marketing/page";

export const metadata: Metadata = { title: "Status · BriefReady" };
export const dynamic = "force-dynamic";

type Status = {
  checkedAt: string;
  version: string;
  services: Record<string, "up" | "down">;
  pipeline: {
    unpublishedEvents: number | null;
    oldestUnpublishedSeconds: number | null;
    openDeadLetters: number;
  } | null;
};

async function fetchStatus(): Promise<Status | null> {
  const base = (
    process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"
  ).replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/v1/status`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? ((await res.json()) as Status) : null;
  } catch {
    return null;
  }
}

function lastEvaluation(): string | null {
  const file = join(
    /*turbopackIgnore: true*/ process.cwd(),
    "../..",
    "eval/results-v2/latest.json",
  );
  if (!existsSync(file)) return null;
  return (JSON.parse(readFileSync(file, "utf8")) as { runAt: string }).runAt;
}

export default async function StatusPage() {
  const status = await fetchStatus();
  const evaluated = lastEvaluation();
  return (
    <Page title="Status">
      {!status ? (
        <p role="alert">
          The status service could not be reached. The API may be down.
        </p>
      ) : (
        <>
          <p>
            Checked {new Date(status.checkedAt).toLocaleTimeString()}. Version{" "}
            {status.version}. Nothing on this page comes from a client project.
          </p>
          <Section title="Services">
            <ul className="space-y-1">
              {Object.entries(status.services).map(([name, state]) => (
                <li key={name} className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={`inline-block size-3 rounded-full ${state === "up" ? "bg-label-confirmed" : "bg-red-600"}`}
                  />
                  <span className="capitalize">{name}</span>:{" "}
                  <strong>{state}</strong>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Event pipeline">
            {status.pipeline ? (
              <ul className="list-disc pl-5">
                {status.pipeline.unpublishedEvents !== null && (
                  <li>
                    Events waiting to be published:{" "}
                    {status.pipeline.unpublishedEvents}
                  </li>
                )}
                {status.pipeline.oldestUnpublishedSeconds !== null && (
                  <li>
                    Oldest waiting event:{" "}
                    {status.pipeline.oldestUnpublishedSeconds} seconds
                  </li>
                )}
                <li>
                  Dead letters needing a decision:{" "}
                  {status.pipeline.openDeadLetters}
                </li>
              </ul>
            ) : (
              <p>Not available right now.</p>
            )}
          </Section>
        </>
      )}
      <Section title="Other">
        <p>
          Last evaluation run:{" "}
          {evaluated
            ? new Date(evaluated).toLocaleDateString()
            : "Not measured yet"}
          .
        </p>
        <p>Model provider circuit states: not reported yet.</p>
      </Section>
    </Page>
  );
}
