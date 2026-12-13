"use client";

import type { Segment, SourceDetail } from "@briefready/contracts/v2";
import { Play } from "lucide-react";
import { useEffect, useRef } from "react";
import type { z } from "zod";
import { cx } from "@/components/ui/ui";

type SegmentDto = z.infer<typeof Segment>;
type SourceDetailDto = z.infer<typeof SourceDetail>;

export type HighlightRange = {
  segmentId: string;
  start: number;
  end: number;
  selected?: boolean;
};

const SPEAKER_BADGE: Record<string, string> = {
  client: "bg-label-confirmed-bg text-label-confirmed",
  you: "bg-surface-muted text-text-secondary",
  system: "bg-info-bg text-info",
  unknown: "bg-surface-muted text-text-secondary",
};

function renderHighlightedText(text: string, highlights: HighlightRange[]) {
  if (highlights.length === 0) return text;
  const sorted = [...highlights]
    .filter((h) => h.end > h.start && h.start >= 0)
    .sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  sorted.forEach((range, idx) => {
    const start = Math.max(cursor, range.start);
    const end = Math.min(text.length, range.end);
    if (start > cursor) {
      nodes.push(<span key={`t-${idx}`}>{text.slice(cursor, start)}</span>);
    }
    if (end > start) {
      nodes.push(
        <mark
          key={`m-${idx}`}
          className={cx(
            "rounded px-0.5 text-inherit",
            range.selected
              ? "bg-brand-yellow-soft ring-brand-yellow ring-2 motion-safe:animate-pulse"
              : "bg-brand-yellow-soft/60",
          )}
        >
          {text.slice(start, end)}
        </mark>,
      );
      cursor = end;
    }
  });

  if (cursor < text.length) {
    nodes.push(<span key="tail">{text.slice(cursor)}</span>);
  }
  return nodes;
}

/**
 * Multi-segment source viewer with speaker tags, optional audio timestamp/play button,
 * and exact quote highlighting matching v1 RequestViewer styles.
 */
export function SourceViewer({
  source,
  highlights = [],
  activeSegmentId,
  onSelectSegment,
  onPlayAudio,
  audioTimestamps = {},
}: {
  source: SourceDetailDto;
  highlights?: HighlightRange[];
  activeSegmentId?: string | null;
  onSelectSegment?: (segment: SegmentDto) => void;
  onPlayAudio?: (sourceId: string, startMs: number) => void;
  audioTimestamps?: Record<string, { startMs: number; label: string }>;
}) {
  const segmentRefs = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    if (!activeSegmentId) return;
    segmentRefs.current
      .get(activeSegmentId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [activeSegmentId]);

  const bySegment = new Map<string, HighlightRange[]>();
  for (const h of highlights) {
    const list = bySegment.get(h.segmentId) ?? [];
    list.push(h);
    bySegment.set(h.segmentId, list);
  }

  return (
    <div
      className="space-y-3"
      aria-label={`Source viewer: ${source.fileName ?? source.kind}`}
    >
      <header className="border-border flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div>
          <h3 className="font-heading text-h3 font-semibold">
            {source.fileName ?? source.channelLabel ?? source.kind}
          </h3>
          <p className="text-small text-text-secondary">
            {source.kind} · {new Date(source.receivedAt).toLocaleString()}
          </p>
        </div>
        <span className="rounded-chip bg-surface-muted text-small px-2 py-0.5 font-medium capitalize">
          {source.status}
        </span>
      </header>

      {source.segments.length === 0 ? (
        <p className="text-small text-text-secondary">
          {source.status === "failed"
            ? (source.failureReason ?? "Extraction failed for this source.")
            : "Waiting for segments to be processed."}
        </p>
      ) : (
        <ol className="space-y-2">
          {source.segments.map((segment) => {
            const isActive = segment.id === activeSegmentId;
            const segHighlights = bySegment.get(segment.id) ?? [];
            const ts = audioTimestamps[segment.id];
            const speakerStyle =
              SPEAKER_BADGE[segment.speaker] ?? SPEAKER_BADGE.unknown;

            return (
              <li
                key={segment.id}
                ref={(el) => {
                  if (el) segmentRefs.current.set(segment.id, el);
                  else segmentRefs.current.delete(segment.id);
                }}
              >
                <div
                  role={onSelectSegment ? "button" : undefined}
                  tabIndex={onSelectSegment ? 0 : undefined}
                  onClick={() => onSelectSegment?.(segment)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectSegment?.(segment);
                    }
                  }}
                  className={cx(
                    "rounded-card border-border bg-surface border p-3 text-left transition-colors",
                    isActive && "border-brand-yellow bg-brand-yellow-soft/20",
                    onSelectSegment &&
                      "hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                  )}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-small text-text-secondary select-none font-mono">
                      S{segment.position + 1}
                    </span>
                    <span
                      className={cx(
                        "rounded-chip text-small px-2 py-0.5 font-medium capitalize",
                        speakerStyle,
                      )}
                    >
                      {segment.speaker}
                    </span>
                    {ts && (
                      <span className="text-small text-text-secondary inline-flex items-center gap-1">
                        {ts.label}
                        {onPlayAudio && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPlayAudio(source.id, ts.startMs);
                            }}
                            aria-label={`Play audio at ${ts.label}`}
                            className="hover:text-text-primary inline-flex items-center"
                          >
                            <Play aria-hidden className="size-3.5" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  <p className="text-[15px] leading-relaxed">
                    {renderHighlightedText(segment.text, segHighlights)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
