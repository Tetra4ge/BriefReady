"use client";

import type {
  Source,
  SourceDetail,
  SourceStatus,
} from "@briefready/contracts/v2";
import type { z } from "zod";
import { cx } from "@/components/ui/ui";
import { SourceViewer, type HighlightRange } from "./source-viewer";

type SourceDto = z.infer<typeof Source>;
type SourceDetailDto = z.infer<typeof SourceDetail>;

const STATUS_STYLE: Record<SourceStatus, string> = {
  pending: "bg-surface-muted text-text-secondary",
  extracting: "bg-info-bg text-info",
  segmenting: "bg-info-bg text-info",
  ingested: "bg-label-confirmed-bg text-label-confirmed",
  failed: "bg-label-missing-bg text-label-missing",
};

const STATUS_LABEL: Record<SourceStatus, string> = {
  pending: "Pending",
  extracting: "Extracting",
  segmenting: "Segmenting",
  ingested: "Ingested",
  failed: "Failed",
};

export function SourcesTab({
  sources,
  selectedSourceId,
  selectedDetail,
  highlights = [],
  activeSegmentId,
  onSelectSource,
}: {
  sources: SourceDto[];
  selectedSourceId: string | null;
  selectedDetail?: SourceDetailDto | null;
  highlights?: HighlightRange[];
  activeSegmentId?: string | null;
  onSelectSource: (sourceId: string) => void;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(14rem,18rem)_1fr]">
      <ul className="space-y-2" aria-label="Project sources">
        {sources.length === 0 && (
          <li className="text-small text-text-secondary rounded-card border-border border p-4">
            No sources yet. Add a message or upload a file to begin.
          </li>
        )}
        {sources.map((source) => {
          const selected = source.id === selectedSourceId;
          return (
            <li key={source.id}>
              <button
                type="button"
                onClick={() => onSelectSource(source.id)}
                aria-current={selected ? "true" : undefined}
                className={cx(
                  "rounded-card border-border bg-surface w-full border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                  selected
                    ? "border-brand-yellow bg-brand-yellow-soft/30"
                    : "hover:bg-surface-muted",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">
                    {source.fileName ?? source.channelLabel ?? source.kind}
                  </span>
                  <span
                    className={cx(
                      "rounded-chip text-small shrink-0 px-2 py-0.5 font-medium",
                      STATUS_STYLE[source.status],
                    )}
                  >
                    {STATUS_LABEL[source.status]}
                  </span>
                </div>
                <p className="text-small text-text-secondary mt-1">
                  {source.kind} · {source.author} ·{" "}
                  {new Date(source.receivedAt).toLocaleDateString()}
                </p>
                {source.repeatOf && (
                  <p className="text-small text-label-unclear mt-1">
                    Looks like a repeat of{" "}
                    {(() => {
                      const earlier = sources.find(
                        (s) => s.id === source.repeatOf,
                      );
                      return earlier
                        ? (earlier.fileName ?? earlier.channelLabel)
                        : "an earlier source";
                    })()}
                    . Nothing was merged.
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="rounded-card border-border bg-surface border p-4">
        {selectedDetail ? (
          <SourceViewer
            source={selectedDetail}
            highlights={highlights}
            activeSegmentId={activeSegmentId}
          />
        ) : (
          <p className="text-small text-text-secondary">
            Select a source to inspect its segments and evidence highlights.
          </p>
        )}
      </div>
    </div>
  );
}
