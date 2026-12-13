import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Page, Section } from "@/components/marketing/page";
import rules from "@briefready/config/guard-rules.json";
import { EvaluationResult, ManifestEntry } from "@briefready/contracts";
import { sourceSummary, trustCards } from "@briefready/core/trust";

export const metadata: Metadata = { title: "Trust · BriefReady" };

// Read when the site is built: the page shows only committed files.
function read(path: string): unknown {
  const full = join(/*turbopackIgnore: true*/ process.cwd(), "../..", path);
  return existsSync(full) ? JSON.parse(readFileSync(full, "utf8")) : null;
}

function runs() {
  const dir = join(
    /*turbopackIgnore: true*/ process.cwd(),
    "../..",
    "eval/results",
  );
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "latest.json")
    .sort()
    .reverse()
    .map((f) => EvaluationResult.parse(read(`eval/results/${f}`)));
}

type V2Metric = {
  id: string;
  name: string;
  improvement: string;
  status: "measured" | "not_measured";
  value?: number;
  baselineValue?: number;
  baselineName?: string;
  datasetSize?: number;
  method: string;
  note?: string;
};
type V2Result = {
  runAt: string;
  split: string;
  model: string;
  note: string;
  metrics: V2Metric[];
};

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { dateStyle: "long" });

export default function Trust() {
  const raw = read("eval/results/latest.json");
  const latest = raw ? EvaluationResult.parse(raw) : null;
  const v2 = read("eval/results-v2/latest.json") as V2Result | null;
  const manifest = ManifestEntry.array().parse(
    read("eval/dataset/manifest.json") ?? [],
  );

  return (
    <Page title="Trust">
      <div className="space-y-2">
        <p>
          {latest
            ? `Last run on ${day(latest.runAt)}: ${latest.requestCount} requests, app ${latest.appVersion}, prompt ${latest.promptVersion}, model ${latest.model}.`
            : "Nothing has been measured yet."}
        </p>
        <p>{sourceSummary(manifest)}</p>
        {latest?.labelAgreement && (
          <p>
            Labellers agreed on {latest.labelAgreement.percent}% of slot labels
            before reconciling (Cohen&apos;s kappa {latest.labelAgreement.kappa}
            ).
          </p>
        )}
        <p className="text-text-secondary">
          With a few dozen requests these numbers are indicative, not
          definitive.
        </p>
      </div>

      <Section title="Measurements">
        <ul className="grid gap-3 sm:grid-cols-2">
          {trustCards(latest).map((card) => (
            <li
              key={card.id}
              className="rounded-card border-border bg-surface border p-4"
            >
              <h3 className="text-h3 font-semibold">{card.name}</h3>
              <p className="font-heading text-h2 font-semibold">{card.value}</p>
              <p className="text-small">
                Target: {card.target}
                {card.met === false && " · not met"}
                {card.baseline && ` · Baseline: ${card.baseline}`}
              </p>
              <p className="text-small text-text-secondary">
                Improvement {card.improvement}. {card.method}
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Version 2 measurements">
        {v2 ? (
          <>
            <p>
              Run on {day(v2.runAt)} on the {v2.split} split. Model: {v2.model}.{" "}
              {v2.note}
            </p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {v2.metrics.map((m) => (
                <li
                  key={m.id}
                  className="rounded-card border-border bg-surface border p-4"
                >
                  <h3 className="text-h3 font-semibold">
                    {m.id} · {m.name}
                  </h3>
                  <p className="font-heading text-h2 font-semibold">
                    {m.status === "measured" && m.value !== undefined
                      ? `${m.value}%`
                      : "Not measured yet"}
                  </p>
                  {m.baselineValue !== undefined && (
                    <p className="text-small">
                      Baseline ({m.baselineName}): {m.baselineValue}%
                    </p>
                  )}
                  <p className="text-small text-text-secondary">
                    Improvement: {m.improvement}.
                    {m.datasetSize !== undefined && ` ${m.datasetSize} cases.`}{" "}
                    {m.method} {m.note}
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>Not measured yet.</p>
        )}
      </Section>

      <Section title="All runs">
        {runs().length ? (
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>Date</th>
                <th>Split</th>
                <th>Requests</th>
                <th>Metrics measured</th>
              </tr>
            </thead>
            <tbody>
              {runs().map((run) => (
                <tr key={run.runAt} className="border-border border-t">
                  <td>{day(run.runAt)}</td>
                  <td>{run.split}</td>
                  <td>{run.requestCount}</td>
                  <td>{run.metrics.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No runs yet.</p>
        )}
      </Section>

      <Section title="The seven guard rules">
        <dl className="space-y-2">
          {rules.map(([name, words]) => (
            <div key={name}>
              <dt className="font-semibold">{name}</dt>
              <dd>{words}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Limitations">
        <ul className="list-disc pl-5">
          <li>
            The guard checks that words exist, not that they were understood.
          </li>
          <li>The wording rules are written for English.</li>
          <li>One AI model is used.</li>
        </ul>
      </Section>
    </Page>
  );
}
