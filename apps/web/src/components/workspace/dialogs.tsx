"use client";

import { useState } from "react";
import Link from "next/link";
import { config } from "@briefready/config";
import { slot } from "@briefready/core/checklists";
import type { GuardAction, SlotId } from "@briefready/contracts";
import type { Assumption } from "@/state/quick/workspace-store";
import { useAppContext } from "@/components/analyse/store";
import { Button, Modal } from "@/components/ui/ui";

/** Mounted only while open. */
export function AssumptionDialog({
  initialSlot,
  editing,
  onClose,
}: {
  initialSlot?: SlotId;
  editing?: Assumption;
  onClose: () => void;
}) {
  const { state } = useAppContext();
  const slots = state.result?.activeSlots ?? [];
  const [chosen, setChosen] = useState<SlotId>(
    editing?.slot ?? initialSlot ?? slots[0] ?? "deliverables",
  );
  const [text, setText] = useState(editing?.text ?? "");

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Edit assumption" : "Your assumption"}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          if (editing) state.updateAssumption(editing.id, chosen, text);
          else state.addAssumption(chosen, text);
          onClose();
        }}
        className="space-y-4"
      >
        <label className="block">
          <span className="text-small font-medium">Slot</span>
          <select
            value={chosen}
            onChange={(e) => setChosen(e.target.value as SlotId)}
            className="rounded-card border-border bg-surface mt-1 min-h-10 w-full border px-3"
          >
            {slots.map((id) => (
              <option key={id} value={id}>
                {slot(id).name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-small font-medium">Assumption</span>
          <textarea
            autoFocus
            value={text}
            maxLength={200}
            rows={3}
            onChange={(e) => setText(e.target.value)}
            className="rounded-card border-border mt-1 w-full border p-3"
          />
        </label>
        <p className="text-small text-text-secondary">
          Marked as yours. It never counts as something the client said.
        </p>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!text.trim()}
            className="rounded-card bg-brand-yellow min-h-10 px-6 font-semibold disabled:opacity-50"
          >
            {editing ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

const GROUPS: [GuardAction, string][] = [
  ["removed", "Removed"],
  ["downgraded", "Downgraded"],
  ["repaired", "Repaired"],
  ["added", "Added"],
  ["dismissed", "Dismissed"],
];

export function GuardDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { state, view, selectItem, startOver } = useAppContext();
  if (!view) return null;
  const demo = state.result?.meta.mode === "demo";
  const report = view.guardReport;
  const counts = [
    [report.quotesChecked, "quotes checked"],
    [report.exact, "exact"],
    [report.repaired, "repaired"],
    [report.downgraded, "downgraded"],
    [report.removed, "removed"],
    [report.addedMissing + report.addedFromRules, "added"],
  ] as const;

  return (
    <Modal open={open} onClose={onClose} title="Assumption Guard">
      <dl className="flex flex-wrap gap-x-4 gap-y-1">
        {counts.map(([n, word]) => (
          <div key={word} className="flex flex-row-reverse gap-1">
            <dt>{word}</dt>
            <dd className="font-semibold">{n}</dd>
          </div>
        ))}
      </dl>
      {demo && (
        <section
          aria-label="Planted mistakes"
          className="rounded-card bg-info-bg mt-4 p-3"
        >
          <h3 className="text-h3 font-semibold">Planted mistakes</h3>
          <ul>
            {config.demo.plants.map((plant) => {
              const caught = report.entries.some(
                (e) =>
                  e.rule === plant.rule &&
                  e.action === plant.action &&
                  e.slot === plant.slot,
              );
              return (
                <li key={plant.description} className="py-1">
                  {plant.description}
                  <span className="text-small block">
                    <strong>{caught ? "Caught" : "Not caught"}</strong> by{" "}
                    {plant.rule}: {plant.action}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {GROUPS.map(([action, title]) => {
        const entries = report.entries.filter((e) => e.action === action);
        if (!entries.length) return null;
        return (
          <section key={action} className="mt-4">
            <h3 className="text-h3 font-semibold">{title}</h3>
            <ul className="divide-border divide-y">
              {entries.map((entry, i) => {
                const item = view.items.find((it) => it.slot === entry.slot);
                return (
                  <li key={i} className="py-2">
                    {item ? (
                      <button
                        type="button"
                        className="text-info underline"
                        onClick={() => {
                          onClose();
                          selectItem(item.id);
                        }}
                      >
                        {item.slotName}
                      </button>
                    ) : (
                      entry.slot && <span>{slot(entry.slot).name}</span>
                    )}
                    <span className="text-small text-text-secondary block">
                      {entry.note}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <p className="border-border text-small text-text-secondary mt-6 border-t pt-4">
        The guard is plain code that runs after the AI. It can only lower
        confidence or remove findings, never raise them.{" "}
        <Link
          href="/how-it-works"
          target="_blank"
          className="text-info underline"
        >
          How it works
        </Link>
      </p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {demo && (
          <Button variant="primary" onClick={startOver}>
            Try your own request
          </Button>
        )}
        <Button onClick={onClose}>Done</Button>
      </div>
    </Modal>
  );
}
