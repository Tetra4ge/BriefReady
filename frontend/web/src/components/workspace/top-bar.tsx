"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { TYPE_NAMES } from "@briefready/core/compose/brief";
import { GuardDialog } from "./dialogs";
import { SaveAsProjectButton } from "@/components/analyse/save-as-project";
import { useAppContext } from "@/components/analyse/store";
import { Button, column, cx } from "@/components/ui/ui";

export function TopBar() {
  const { state, view, selectItem } = useAppContext();
  const [guardOpen, setGuardOpen] = useState(false);
  // the demo opens the report by itself, once
  const [demoSeen, setDemoSeen] = useState(false);
  if (!view || !state.result) return null;

  const { confirmed, unclear, missing, total } = view.readiness;
  const report = view.guardReport;
  const changes = (["repaired", "downgraded", "removed"] as const)
    .filter((key) => report[key] > 0)
    .map((key) => `${report[key]} ${key}`);
  const typeItem = view.items.find((i) => i.slot === "project_type");

  return (
    <div className="border-border bg-surface border-b print:hidden">
      <div
        className={cx(
          column,
          "flex flex-wrap items-center gap-x-6 gap-y-2 py-2",
        )}
      >
        <Tooltip.Provider delayDuration={150}>
          <Tooltip.Root>
            <Tooltip.Trigger className="flex min-h-10 items-center gap-3">
              <span
                aria-hidden
                className="bg-surface-muted flex h-2 w-32 overflow-hidden rounded-full"
              >
                <span
                  className="bg-label-confirmed"
                  style={{ width: `${(confirmed / total) * 100}%` }}
                />
                <span
                  className="bg-label-unclear"
                  style={{ width: `${(unclear / total) * 100}%` }}
                />
                <span
                  className="bg-label-missing"
                  style={{ width: `${(missing / total) * 100}%` }}
                />
              </span>
              <span className="font-medium">
                {confirmed} of {total} decisions confirmed
              </span>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content className="rounded-card bg-brand-charcoal text-small z-50 px-3 py-2 text-white">
                Confirmed {confirmed} · Unclear {unclear} · Missing {missing}
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Tooltip.Provider>

        <Button onClick={() => setGuardOpen(true)}>
          <ShieldCheck aria-hidden className="size-4" />
          Guard: {report.quotesChecked} checked
          {changes.length > 0 && ` · ${changes.join(" · ")}`}
        </Button>

        {state.result.meta.mode !== "demo" && (
          <SaveAsProjectButton
            requestText={state.result.originalText}
            defaultTitle={view.brief.title.replace(/^Project brief:\s*/i, "")}
          />
        )}

        <div className="flex flex-wrap gap-2">
          {state.result.projectTypes.map(({ type }) => (
            <span
              key={type}
              className="rounded-chip bg-surface-muted text-small px-2 py-1"
            >
              {TYPE_NAMES[type]}
            </span>
          ))}
          {state.result.projectTypes.length === 0 && (
            <button
              type="button"
              onClick={() => typeItem && selectItem(typeItem.id)}
              className="rounded-chip bg-label-missing-bg text-label-missing text-small min-h-8 px-2"
            >
              Type unknown
            </button>
          )}
        </div>
        <GuardDialog
          open={guardOpen || (state.result.meta.mode === "demo" && !demoSeen)}
          onClose={() => {
            setGuardOpen(false);
            setDemoSeen(true);
          }}
        />
      </div>
    </div>
  );
}
