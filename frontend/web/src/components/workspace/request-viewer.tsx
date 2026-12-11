"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildSegments } from "@briefready/core/text/segments";
import { buildMarks, preview, type Mark } from "@/state/quick/highlight";
import { useAppContext } from "@/components/analyse/store";
import { cx } from "@/components/ui/ui";

type Evidence = Extract<Mark, { kind: "evidence" }>;

/** The client's words, cut into pieces that know what covers them. */
export function RequestViewer() {
  const app = useAppContext();
  const { state, view, focus, hovered, selectItem } = app;
  const [choices, setChoices] = useState<number | null>(null);
  const container = useRef<HTMLDivElement>(null);

  // Always the text the server positioned its findings in, once it has answered.
  const text = state.result?.originalText ?? state.requestText;
  const items = view?.items;
  const { segments, starts } = useMemo(() => {
    const source = state.result
      ? {
          sentences: state.result.sentences,
          marks: buildMarks(state.result, items ?? []),
        }
      : preview(text);
    const starts = new Map(source.sentences.map((s) => [s.start, s.id]));
    return {
      segments: buildSegments(text, source.marks, [...starts.keys()]),
      starts,
    };
  }, [state.result, items, text]);

  useEffect(() => {
    if (!focus) return;
    container.current
      ?.querySelector("[data-selected=true]")
      ?.scrollIntoView({ block: "center" });
  }, [focus, app.pane]);

  return (
    <div ref={container} className="leading-[1.75rem] whitespace-pre-wrap">
      {segments.map((segment) => {
        const evidence = segment.spans.filter(
          (m): m is Evidence => m.kind === "evidence",
        );
        const hit = segment.spans.find((m) => m.kind !== "evidence");
        const selected =
          !!focus && focus.start < segment.end && focus.end > segment.start;
        const sentence = starts.get(segment.start);
        const owners = [
          ...new Map(evidence.map((m) => [m.itemId, m])).values(),
        ];
        const className = cx(
          "rounded-sm",
          hit?.kind === "vague" &&
            "decoration-label-unclear underline decoration-dotted decoration-2 underline-offset-4",
          hit?.kind === "value" &&
            "decoration-info underline decoration-dotted decoration-2 underline-offset-4",
          hit?.kind === "dismissed" &&
            "decoration-text-secondary underline decoration-dotted underline-offset-4",
          owners.length > 0 && "cursor-pointer",
          owners.length > 0 && !selected && "bg-surface",
          owners.some((m) => m.itemId === hovered) &&
            "outline-brand-yellow outline-2",
          selected && "bg-brand-yellow-soft evidence-pulse",
        );

        return (
          <span key={`${segment.start}-${selected ? focus.nonce : 0}`}>
            {sentence !== undefined && (
              <span
                aria-hidden
                data-sentence={`S${sentence}`}
                className="sentence-number"
              />
            )}
            {owners.length ? (
              <span
                role="button"
                tabIndex={0}
                // the name includes the visible words, so voice control can say them
                aria-label={`Evidence for ${owners[0]!.slotName}, sentence ${owners[0]!.sentenceId}: ${segment.text}`}
                aria-description={hit && "note" in hit ? hit.note : undefined}
                title={hit && "note" in hit ? hit.note : undefined}
                data-selected={selected}
                className={className}
                onClick={() => {
                  app.showSpan(segment);
                  if (owners.length === 1) selectItem(owners[0]!.itemId);
                  else setChoices(segment.start);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  e.currentTarget.click();
                }}
              >
                {segment.text}
              </span>
            ) : (
              <span
                aria-description={hit && "note" in hit ? hit.note : undefined}
                title={hit && "note" in hit ? hit.note : undefined}
                data-selected={selected}
                className={className}
              >
                {segment.text}
              </span>
            )}
            {choices === segment.start && (
              <span className="rounded-card border-border bg-surface mx-1 inline-flex flex-wrap gap-1 border p-1 shadow-lg">
                {owners.map((owner) => (
                  <button
                    key={owner.itemId}
                    type="button"
                    className="rounded-chip bg-surface-muted text-small min-h-8 px-2"
                    onClick={() => {
                      setChoices(null);
                      selectItem(owner.itemId);
                    }}
                  >
                    {owner.slotName}
                  </button>
                ))}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
