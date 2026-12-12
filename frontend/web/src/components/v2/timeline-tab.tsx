"use client";

import type { AgentRun } from "@briefready/contracts/v2";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { cx } from "@/components/ui/ui";

type AgentRunDto = z.infer<typeof AgentRun>;

export function TimelineTab({ runs }: { runs: AgentRunDto[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const toggle = (runId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(runId)) next.delete(runId);
      else next.add(runId);
      return next;
    });
  };

  if (runs.length === 0) {
    return (
      <p className="text-small text-text-secondary rounded-card border-border border p-4">
        No agent runs recorded yet. Runs appear automatically as sources are
        processed.
      </p>
    );
  }

  const ordered = [...runs].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );

  return (
    <ol className="space-y-3" aria-label="Agent timeline">
      {ordered.map((run) => {
        const isOpen = expanded.has(run.id);
        const degraded = run.status === "failed";
        return (
          <li
            key={run.id}
            className="rounded-card border-border bg-surface border"
          >
            <button
              type="button"
              onClick={() => toggle(run.id)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-3 p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <div className="flex items-center gap-2">
                {isOpen ? (
                  <ChevronDown aria-hidden className="size-4" />
                ) : (
                  <ChevronRight aria-hidden className="size-4" />
                )}
                <span className="font-heading font-semibold capitalize">
                  {run.graph} run
                </span>
                <span
                  className={cx(
                    "rounded-chip text-small px-2 py-0.5 font-medium capitalize",
                    degraded
                      ? "bg-label-missing-bg text-label-missing"
                      : run.status === "completed"
                        ? "bg-label-confirmed-bg text-label-confirmed"
                        : "bg-info-bg text-info",
                  )}
                >
                  {degraded ? "Degraded" : run.status}
                </span>
              </div>
              <span className="text-small text-text-secondary">
                {run.modelCalls} calls · {run.inputTokens + run.outputTokens}{" "}
                tokens · ${run.costEstimate.toFixed(4)}
              </span>
            </button>

            {isOpen && (
              <div className="border-border border-t px-4 py-3">
                {run.steps.length === 0 ? (
                  <p className="text-small text-text-secondary">
                    No steps recorded yet.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {[...run.steps]
                      .sort((a, b) => a.position - b.position)
                      .map((step) => (
                        <li
                          key={`${run.id}-${step.position}`}
                          className="rounded-chip bg-surface-muted flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                        >
                          <div>
                            <span className="font-mono font-medium">
                              {step.node}
                            </span>
                            <span className="text-text-secondary ml-2">
                              {step.summary}
                            </span>
                          </div>
                          <span className="text-small text-text-secondary">
                            {step.durationMs} ms
                          </span>
                        </li>
                      ))}
                  </ol>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
