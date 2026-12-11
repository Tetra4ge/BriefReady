"use client";

import { Check, Copy } from "lucide-react";
import { useAppContext } from "@/components/analyse/store";
import { Button, EditableText, copyText } from "@/components/ui/ui";

export function ChecklistTab() {
  const { state, view, jumpToSpan, notify } = useAppContext();
  if (!view) return null;
  const { checklist, items } = view;

  if (!checklist.length)
    return (
      <p className="text-text-secondary">
        Nothing is confirmed yet, so the checklist is empty. Send the questions
        first.
      </p>
    );

  return (
    <div className="space-y-4">
      <Button
        variant="primary"
        onClick={async () => {
          const text = checklist.map((e) => `- ${e.text}`).join("\n");
          if (await copyText(text)) notify("Checklist copied");
        }}
      >
        <Copy aria-hidden className="size-4" />
        Copy checklist
      </Button>
      <ul className="space-y-2">
        {checklist.map((entry, i) => {
          const source = items.find((it) => it.id === entry.sourceItemId)
            ?.evidence[0];
          return (
            <li
              key={entry.id}
              className="rounded-card border-border bg-surface flex items-start gap-2 border p-3"
            >
              <Check
                aria-hidden
                className="text-label-confirmed mt-1.5 size-4 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <EditableText
                  value={entry.text}
                  label="Checklist entry"
                  buttonLabel={`Edit entry ${i + 1}`}
                  onSave={(value) => state.edit(`c:${entry.id}`, value)}
                />
              </div>
              {source && (
                <button
                  type="button"
                  aria-label={`S${source.sentenceId}: show the source`}
                  onClick={() => jumpToSpan(source.span)}
                  className="rounded-chip bg-surface-muted text-small min-h-8 px-2"
                >
                  S{source.sentenceId}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
