"use client";

import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { MoveHorizontal } from "lucide-react";
import { useState } from "react";
import type { Item, Label, SlotId } from "@briefready/contracts";
import type { Filter } from "@/state/quick/workspace-store";
import { AssumptionDialog } from "@/components/workspace/dialogs";
import { ItemCard } from "./item-card";
import { useAppContext } from "@/components/analyse/store";
import { Button, LabelBadge } from "@/components/ui/ui";

/** The weakest label among a slot's items. */
const groupLabel = (items: Item[]): Label =>
  (["missing", "unclear", "confirmed"] as const).find((label) =>
    items.some((i) => i.label === label),
  ) ?? "assumption";

export function ReviewTab() {
  const { state, view, jumpToSpan } = useAppContext();
  const [dialog, setDialog] = useState<{
    slot?: SlotId;
    editing?: string;
  } | null>(null);
  if (!view || !state.result) return null;

  const shown =
    state.filter === "all"
      ? view.items
      : view.items.filter((i) => i.label === state.filter);
  const slots = [...state.result.activeSlots];
  const count = (label: Label) =>
    view.items.filter((i) => i.label === label).length;
  const filters: [Filter, string][] = [
    ["all", "All"],
    ["confirmed", `Confirmed ${count("confirmed")}`],
    ["unclear", `Unclear ${count("unclear")}`],
    ["missing", `Missing ${count("missing")}`],
    ["assumption", `Your assumptions ${count("assumption")}`],
  ];

  return (
    <div className="space-y-4">
      <ToggleGroup.Root
        type="single"
        aria-label="Filter by label"
        value={state.filter}
        onValueChange={(v) => v && state.setFilter(v as Filter)}
        className="flex flex-wrap gap-2"
      >
        {filters.map(([value, text]) => (
          <ToggleGroup.Item
            key={value}
            value={value}
            className="rounded-chip border-border bg-surface data-[state=on]:bg-brand-yellow-soft data-[state=on]:border-brand-yellow text-small min-h-10 border px-3"
          >
            {text}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>

      {state.result.tensions.map((tension) => (
        <section
          key={tension.id}
          aria-label={tension.title}
          className="rounded-card border-label-unclear bg-surface border-2 p-4"
        >
          <h3 className="text-h3 flex items-center gap-2 font-semibold">
            <MoveHorizontal aria-hidden className="size-4" />
            {tension.title}
          </h3>
          <p className="mt-1">{tension.explanation}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {tension.evidence.map((e) => (
              <button
                key={e.span.start}
                type="button"
                onClick={() => jumpToSpan(e.span)}
                className="rounded-chip bg-surface-muted text-small min-h-10 max-w-full px-2 py-1 text-left break-words"
              >
                “{e.quote}” S{e.sentenceId}
              </button>
            ))}
          </div>
        </section>
      ))}

      {slots.map((slotId) => {
        const items = shown.filter((i) => i.slot === slotId);
        if (!items.length) return null;
        const all = view.items.filter((i) => i.slot === slotId);
        return (
          <section key={slotId} aria-label={all[0]!.slotName}>
            <h3 className="mb-2 flex items-center gap-2">
              <span className="text-small text-text-secondary font-semibold tracking-wide uppercase">
                {all[0]!.slotName}
              </span>
              <LabelBadge label={groupLabel(all)} />
            </h3>
            <div className="space-y-2">
              {items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  onAddAssumption={(slot) => setDialog({ slot })}
                  onEditAssumption={(editing) => setDialog({ editing })}
                />
              ))}
            </div>
          </section>
        );
      })}

      {!shown.length && (
        <p className="text-text-secondary">
          Nothing has this label.{" "}
          <button
            type="button"
            className="text-info underline"
            onClick={() => state.setFilter("all")}
          >
            Show all
          </button>
        </p>
      )}

      <Button onClick={() => setDialog({})}>Add assumption</Button>
      {dialog && (
        <AssumptionDialog
          initialSlot={dialog.slot}
          editing={state.assumptions.find((a) => a.id === dialog.editing)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
