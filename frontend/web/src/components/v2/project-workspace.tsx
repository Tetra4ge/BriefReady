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
import { ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { z } from "zod";
import { BriefTab } from "@/components/brief/brief-tab";
import { ChecklistTab } from "@/components/checklist/checklist-tab";
import { QuestionsTab } from "@/components/questions/questions-tab";
import { ReviewTab } from "@/components/review/review-tab";
import { cx } from "@/components/ui/ui";
import {
  adaptV2ProjectView,
  adaptV2ToAnalysisResult,
} from "@/state/v2/adapter";
import { AddSourcePanel } from "./add-source-panel";
import { LiveAnnouncer, LiveToast } from "./live-feedback";
import { SourcesTab } from "./sources-tab";
import { TimelineTab } from "./timeline-tab";
import { V1AdapterProvider } from "./v1-adapter-provider";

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
  onAddMessage: (input: {
    text: string;
    author: "client" | "you";
    channelLabel: string;
  }) => Promise<void> | void;
}) {
  const [tab, setTab] = useState<WorkspaceTabId>("review");
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(
    sources[0]?.id ?? null,
  );
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);

  const view = useMemo(
    () => adaptV2ProjectView({ project, items, questions }),
    [project, items, questions],
  );
  const analysisResult = useMemo(
    () => adaptV2ToAnalysisResult({ project, items, questions }),
    [project, items, questions],
  );

  const handleJumpToEvidence = (span: { start: number; end: number }) => {
    for (const evList of view.evidenceByItemId.values()) {
      const match = evList.find(
        (ev) => ev.start === span.start && ev.end === span.end,
      );
      if (match) {
        setSelectedSourceId(match.sourceId);
        setActiveSegmentId(match.segmentId);
        onSelectSource(match.sourceId);
        setTab("sources");
        return;
      }
    }
    setTab("sources");
  };

  return (
    <div className="space-y-4">
      <LiveAnnouncer message={liveAnnouncement} />

      <header className="rounded-card border-border bg-surface flex flex-wrap items-center justify-between gap-3 border p-4">
        <div>
          <h1 className="font-heading text-h2 font-semibold">{project.title}</h1>
          <p className="text-small text-text-secondary capitalize">
            {project.status.replaceAll("_", " ")} · {view.readiness.confirmed} of{" "}
            {view.readiness.total} decisions confirmed
          </p>
        </div>

        <div className="flex items-center gap-2">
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
              ["checklist", "Checklist"],
              ["sources", `Sources (${sources.length})`],
              ["timeline", `Timeline (${runs.length})`],
            ] as const
          ).map(([id, label]) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className={cx(
                "shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring",
                tab === id
                  ? "border-brand-yellow text-brand-charcoal"
                  : "text-text-secondary border-transparent hover:text-brand-charcoal",
              )}
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <V1AdapterProvider
          result={analysisResult}
          onJumpToEvidence={handleJumpToEvidence}
        >
          <Tabs.Content value="review" className="space-y-3">
            <ReviewTab />
            {items.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {items.map((rawItem) => (
                  <button
                    key={rawItem.id}
                    type="button"
                    onClick={() => onOpenHistory(rawItem)}
                    className={cx(
                      "rounded-chip border-border bg-surface text-small border px-2.5 py-1 hover:bg-surface-muted",
                      changedItemIds.has(rawItem.id) && "border-brand-yellow",
                    )}
                  >
                    History: {rawItem.slot} (v{rawItem.current.number})
                  </button>
                ))}
              </div>
            )}
          </Tabs.Content>

          <Tabs.Content value="questions">
            <QuestionsTab />
          </Tabs.Content>

          <Tabs.Content value="brief">
            <BriefTab />
          </Tabs.Content>

          <Tabs.Content value="checklist">
            <ChecklistTab />
          </Tabs.Content>
        </V1AdapterProvider>

        <Tabs.Content value="sources" className="space-y-4">
          <AddSourcePanel
            onAddMessage={onAddMessage}
            recentSources={sources}
          />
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
