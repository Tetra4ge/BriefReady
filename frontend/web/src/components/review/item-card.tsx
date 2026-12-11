"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import { EllipsisVertical, Wrench } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Item, Label, SlotId } from "@briefready/contracts";
import { deriveView } from "@/state/quick/view";
import { useAppContext } from "@/components/analyse/store";
import {
  LABELS,
  LabelBadge,
  buttonClass,
  copyText,
  cx,
  menuContent,
  menuItem,
} from "@/components/ui/ui";

const STRIPE: Record<Label, string> = {
  confirmed: "border-l-label-confirmed",
  unclear: "border-l-label-unclear",
  missing: "border-l-label-missing",
  assumption: "border-l-label-assumption",
};

export function ItemCard({
  item,
  onAddAssumption,
  onEditAssumption,
}: {
  item: Item;
  onAddAssumption: (slot: SlotId) => void;
  onEditAssumption: (id: string) => void;
}) {
  const app = useAppContext();
  const { state, view, showSpan, jumpToSpan, setHovered, notify } = app;
  const [step, setStep] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const card = useRef<HTMLElement>(null);
  const selected = state.selectedId === item.id;
  const evidence = item.evidence[step % Math.max(1, item.evidence.length)];

  useEffect(() => {
    if (selected) card.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const select = () => {
    state.select(item.id);
    if (evidence) showSpan(evidence.span);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter") select();
    if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
      e.preventDefault();
      setMenuOpen(true);
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const cards = [...document.querySelectorAll<HTMLElement>("[data-card]")];
      const next =
        cards.indexOf(card.current!) + (e.key === "ArrowUp" ? -1 : 1);
      cards[next]?.focus();
    }
  };

  const relabel = (label: Label | null) => {
    // say so if a question the user had reworded no longer applies
    const overrides = { ...state.overrides };
    if (label) overrides[item.id] = label;
    else delete overrides[item.id];
    const kept = new Set(
      deriveView({ ...state, overrides })!.questions.map((q) => q.id),
    );
    const lost = view!.questions.filter(
      (q) => state.edits[`q:${q.id}`] !== undefined && !kept.has(q.id),
    );
    state.override(item.id, label);
    if (lost.length)
      notify("A question you edited no longer applies and was removed");
  };

  return (
    <article
      ref={card}
      data-card
      tabIndex={0}
      aria-label={`${item.slotName}: ${item.summary}`}
      aria-current={selected ? "true" : undefined}
      onClick={select}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setHovered(item.id)}
      onMouseLeave={() => setHovered(null)}
      onFocus={() => setHovered(item.id)}
      onBlur={() => setHovered(null)}
      className={cx(
        "rounded-card shadow-card border-border bg-surface lift rise border border-l-4 p-4",
        STRIPE[item.label],
        selected &&
          "bg-brand-yellow-soft border-t-brand-yellow border-r-brand-yellow border-b-brand-yellow",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <LabelBadge label={item.label} />
          {item.overridden && (
            <span className="text-small text-text-secondary">
              changed by you
            </span>
          )}
          {item.overridden && item.label === "confirmed" && (
            <span className="rounded-chip bg-info-bg text-info text-small px-2">
              confirmed by you
            </span>
          )}
        </div>
        <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
          <Menu.Trigger
            className={buttonClass("ghost")}
            aria-label={`Actions for ${item.slotName}`}
          >
            <EllipsisVertical aria-hidden className="size-4" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="end" className={menuContent}>
              {item.origin === "user" ? (
                <>
                  <Menu.Item
                    className={menuItem}
                    onSelect={() => onEditAssumption(item.id)}
                  >
                    Edit assumption
                  </Menu.Item>
                  <Menu.Item
                    className={menuItem}
                    onSelect={() => state.removeAssumption(item.id)}
                  >
                    Remove assumption
                  </Menu.Item>
                </>
              ) : (
                <>
                  {(["confirmed", "unclear", "missing"] as const)
                    .filter((label) => label !== item.label)
                    .map((label) => (
                      <Menu.Item
                        key={label}
                        className={menuItem}
                        onSelect={() =>
                          relabel(label === item.originalLabel ? null : label)
                        }
                      >
                        Mark as {LABELS[label].word}
                      </Menu.Item>
                    ))}
                  {item.overridden && (
                    <Menu.Item
                      className={menuItem}
                      onSelect={() => relabel(null)}
                    >
                      Reset label
                    </Menu.Item>
                  )}
                  <Menu.Item
                    className={menuItem}
                    onSelect={() => onAddAssumption(item.slot)}
                  >
                    Add assumption
                  </Menu.Item>
                  {evidence && (
                    <Menu.Item
                      className={menuItem}
                      onSelect={async () => {
                        if (await copyText(evidence.quote))
                          notify("Quote copied");
                      }}
                    >
                      Copy quote
                    </Menu.Item>
                  )}
                </>
              )}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>

      <h4 className="text-h3 mt-1 font-semibold break-words">{item.summary}</h4>

      {evidence && (
        <div className="mt-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              state.select(item.id);
              jumpToSpan(evidence.span);
            }}
            className="border-brand-yellow bg-surface-muted block min-h-10 w-full border-l-4 px-3 py-2 text-left break-words"
          >
            “{evidence.quote}”{" "}
            <span className="text-small text-text-secondary">
              S{evidence.sentenceId}
            </span>
          </button>
          {item.evidence.length > 1 && (
            <div className="text-small text-text-secondary mt-1 flex items-center gap-2">
              {(step % item.evidence.length) + 1} of {item.evidence.length}
              <button
                type="button"
                className="text-info min-h-8 underline"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = (step + 1) % item.evidence.length;
                  setStep(next);
                  state.select(item.id);
                  showSpan(item.evidence[next]!.span);
                }}
              >
                Next quote
              </button>
            </div>
          )}
        </div>
      )}

      <p className="text-small text-text-secondary mt-2">{item.reason}</p>

      {item.vagueTerms.length > 0 && (
        <ul aria-label="Vague words" className="mt-2 flex flex-wrap gap-1">
          {item.vagueTerms.map((v) => (
            <li
              key={v.span.start}
              className="rounded-chip bg-label-unclear-bg text-label-unclear text-small px-2"
            >
              {v.term}
            </li>
          ))}
        </ul>
      )}

      {evidence?.repaired && (
        <Tooltip.Provider delayDuration={150}>
          <Tooltip.Root>
            <Tooltip.Trigger className="text-small text-info mt-2 flex min-h-8 items-center gap-1">
              <Wrench aria-hidden className="size-3.5" />
              Repaired quote
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="rounded-card bg-brand-charcoal text-small z-50 max-w-72 px-3 py-2 text-white">
                The AI wrote: {evidence.proposedQuote}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>
      )}
    </article>
  );
}
