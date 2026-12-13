"use client";

import type {
  AgentRun,
  Item,
  Project,
  Question,
  Source,
  SourceDetail,
} from "@briefready/contracts/v2";
import * as Tabs from "@radix-ui/react-tabs";
import { PhoneCall, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { z } from "zod";
import { LabelBadge, buttonClass, cx } from "@/components/ui/ui";
import { adaptV2ProjectView } from "@/state/v2/adapter";
import { AgreementsTab, type AgreementsRequest } from "./agreements-tab";
import { MemoryTab } from "./memory-tab";
import { ProposalTab } from "./proposal-tab";
import { AddSourcePanel } from "./add-source-panel";
import { LiveAnnouncer, LiveToast, changedCardClass } from "./live-feedback";
import { SourcesTab } from "./sources-tab";
import { TimelineTab } from "./timeline-tab";

type ProjectDto = z.infer<typeof Project>;
type ItemDto = z.infer<typeof Item>;
type QuestionDto = z.infer<typeof Question>;
type SourceDto = z.infer<typeof Source>;
type SourceDetailDto = z.infer<typeof SourceDetail>;
type AgentRunDto = z.infer<typeof AgentRun>;

export type WorkspaceTabId =
  | "review"
  | "questions"
  | "brief"
  | "agreement"
  | "ask"
  | "proposal"
  | "checklist"
  | "sources"
  | "timeline";

export function ProjectWorkspace({
  project,
  items,
  questions,
  sources,
  selectedSourceDetail,
  runs,
  changedItemIds = new Set<string>(),
  liveAnnouncement = null,
  toastMessage = null,
  onDismissToast,
  onSelectSource,
  onOpenHistory,
  onAddMessage,
  agreements,
}: {
  project: ProjectDto;
  items: ItemDto[];
  questions: QuestionDto[];
  sources: SourceDto[];
  selectedSourceDetail?: SourceDetailDto | null;
  runs: AgentRunDto[];
  changedItemIds?: Set<string>;
  liveAnnouncement?: string | null;
  toastMessage?: string | null;
  onDismissToast: () => void;
  onSelectSource: (sourceId: string) => void;
  onOpenHistory: (item: ItemDto) => void;
  agreements?: {
    basePath: string;
    request: AgreementsRequest;
    onChanged: () => void;
  };
  onAddMessage: (input: {
    text: string;
    author: "client" | "you";
    channelLabel: string;
  }) => Promise<void> | void;
}) {
  const params = useParams<{ workspaceId?: string }>();
  const [tab, setTab] = useState<WorkspaceTabId>("review");
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(
    sources[0]?.id ?? null,
  );
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);

  const view = useMemo(
    () => adaptV2ProjectView({ project, items, questions }),
    [project, items, questions],
  );

  const handleJumpToEvidence = (sourceId: string, segmentId: string) => {
    setSelectedSourceId(sourceId);
    setActiveSegmentId(segmentId);
    onSelectSource(sourceId);
    setTab("sources");
  };

  return (
    <div className="space-y-4">
      <LiveAnnouncer message={liveAnnouncement} />

      <header className="rounded-dialog border-border bg-surface flex flex-wrap items-center justify-between gap-4 border p-5 shadow-sm">
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="font-heading text-h1 font-bold">{project.title}</h1>
          <p className="text-small text-text-secondary mt-1 capitalize">
            {project.status.replaceAll("_", " ")} · {view.readiness.confirmed}{" "}
            of {view.readiness.total} decisions confirmed
          </p>
          <div
            aria-hidden
            className="bg-surface-muted mt-3 h-2 max-w-sm overflow-hidden rounded-full"
          >
            <div
              className="bg-label-confirmed h-full transition-all"
              style={{
                width: `${view.readiness.total ? Math.round((view.readiness.confirmed / view.readiness.total) * 100) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {params?.workspaceId && (
            <Link
              href={`/app/workspaces/${params.workspaceId}/projects/${project.id}/call`}
              className={buttonClass("primary")}
            >
              <PhoneCall aria-hidden className="size-4" />
              Start call
            </Link>
          )}
          <span className="rounded-chip bg-surface-muted text-small inline-flex items-center gap-1 px-2.5 py-1 font-medium">
            <ShieldCheck aria-hidden className="text-label-confirmed size-4" />
            Guard active
          </span>
        </div>
      </header>

      <Tabs.Root
        value={tab}
        onValueChange={(next) => setTab(next as WorkspaceTabId)}
        className="space-y-4"
      >
        <Tabs.List
          aria-label="Project views"
          className="border-border flex gap-1 overflow-x-auto border-b"
        >
          {(
            [
              ["review", "Review"],
              ["questions", "Questions"],
              ["brief", "Brief"],
              ...(agreements
                ? ([
                    ["agreement", "Agreement"],
                    ["ask", "Ask"],
                    ["proposal", "Proposal"],
                  ] as const)
                : []),
              ["checklist", "Checklist"],
              ["sources", `Sources (${sources.length})`],
              ["timeline", `Timeline (${runs.length})`],
            ] as const
          ).map(([id, label]) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={cx(
                "shrink-0 border-b-2 px-4 py-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring",
                tab === id
                  ? "border-brand-yellow text-brand-charcoal"
                  : "text-text-secondary border-transparent hover:text-brand-charcoal",
              )}
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="review" className="space-y-3">
          {view.items.length === 0 ? (
            <p className="text-small text-text-secondary rounded-card border-border border p-4">
              No findings yet. Add a source to start analysis.
            </p>
          ) : (
            view.items.map((item) => {
              const rawItem = items.find((i) => i.id === item.id);
              const evidenceLinks = view.evidenceByItemId.get(item.id) ?? [];
              return (
                <article
                  key={item.id}
                  className={cx(
                    "rounded-card border-border bg-surface shadow-card border p-4",
                    changedCardClass(changedItemIds.has(item.id)),
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <LabelBadge label={item.label} />
                      <span className="font-semibold">{item.slotName}</span>
                    </div>
                    {rawItem && (
                      <button
                        type="button"
                        onClick={() => onOpenHistory(rawItem)}
                        className="text-small text-text-secondary hover:underline"
                      >
                        History (v{rawItem.current.number})
                      </button>
                    )}
                  </div>
                  <p className="mt-2 font-medium">{item.summary}</p>
                  <p className="text-small text-text-secondary mt-1">
                    {item.reason}
                  </p>
                  {evidenceLinks.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {evidenceLinks.map((ev, idx) => (
                        <button
                          key={`${ev.segmentId}-${idx}`}
                          type="button"
                          onClick={() =>
                            handleJumpToEvidence(ev.sourceId, ev.segmentId)
                          }
                          className="rounded-chip bg-brand-yellow-soft text-small px-2 py-0.5 text-left hover:underline"
                        >
                          &ldquo;{ev.quote}&rdquo;
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </Tabs.Content>

        <Tabs.Content value="questions" className="space-y-2">
          {view.questions.length === 0 ? (
            <p className="text-small text-text-secondary rounded-card border-border border p-4">
              No open questions.
            </p>
          ) : (
            <ol className="space-y-2">
              {view.questions.map((q, index) => (
                <li
                  key={q.id}
                  className="rounded-card border-border bg-surface border p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {index + 1}. {q.text}
                    </span>
                    <span className="rounded-chip bg-surface-muted text-small shrink-0 px-2 py-0.5 capitalize">
                      {q.tier.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p className="text-small text-text-secondary mt-1">{q.why}</p>
                </li>
              ))}
            </ol>
          )}
        </Tabs.Content>

        <Tabs.Content value="brief" className="space-y-2">
          {view.items
            .filter((item) => item.label === "confirmed")
            .map((item) => (
              <div
                key={item.id}
                className="rounded-card border-border bg-surface border p-3"
              >
                <p className="text-small text-text-secondary font-medium">
                  {item.slotName}
                </p>
                <p className="mt-1">{item.summary}</p>
              </div>
            ))}
          {view.items.every((item) => item.label !== "confirmed") && (
            <p className="text-small text-text-secondary rounded-card border-border border p-4">
              Nothing is confirmed yet. All brief fields read &ldquo;To be
              confirmed&rdquo;.
            </p>
          )}
        </Tabs.Content>

        {agreements && (
          <Tabs.Content value="agreement">
            <AgreementsTab
              basePath={agreements.basePath}
              projectStatus={project.status}
              request={agreements.request}
              onChanged={agreements.onChanged}
            />
          </Tabs.Content>
        )}

        {agreements && (
          <Tabs.Content value="ask">
            <MemoryTab
              basePath={agreements.basePath}
              request={agreements.request}
              onOpenSource={handleJumpToEvidence}
            />
          </Tabs.Content>
        )}
        {agreements && params?.workspaceId && (
          <Tabs.Content value="proposal">
            <ProposalTab
              basePath={agreements.basePath}
              workspaceId={params.workspaceId}
              projectId={project.id}
              readiness={project.readinessPercent}
              request={agreements.request}
            />
          </Tabs.Content>
        )}

        <Tabs.Content value="checklist" className="space-y-2">
          {view.items
            .filter((item) => item.label === "confirmed")
            .map((item) => (
              <div
                key={item.id}
                className="rounded-card border-border bg-surface flex items-center gap-2 border p-3"
              >
                <span aria-hidden>✓</span>
                <span>{item.summary}</span>
              </div>
            ))}
        </Tabs.Content>

        <Tabs.Content value="sources" className="space-y-4">
          <AddSourcePanel onAddMessage={onAddMessage} recentSources={sources} />
          <SourcesTab
            sources={sources}
            selectedSourceId={selectedSourceId}
            selectedDetail={selectedSourceDetail}
            activeSegmentId={activeSegmentId}
            onSelectSource={(id) => {
              setSelectedSourceId(id);
              onSelectSource(id);
            }}
          />
        </Tabs.Content>

        <Tabs.Content value="timeline">
          <TimelineTab runs={runs} />
        </Tabs.Content>
      </Tabs.Root>

      <LiveToast message={toastMessage} onDismiss={onDismissToast} />
    </div>
  );
}
