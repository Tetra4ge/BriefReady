"use client";

import type { ItemVersion } from "@briefready/contracts/v2";
import type { z } from "zod";
import { LabelBadge, Modal } from "@/components/ui/ui";

type ItemVersionDto = z.infer<typeof ItemVersion>;

export function ItemHistoryDrawer({
  open,
  slotName,
  versions,
  onClose,
}: {
  open: boolean;
  slotName: string;
  versions: ItemVersionDto[];
  onClose: () => void;
}) {
  const ordered = [...versions].sort((a, b) => b.number - a.number);

  return (
    <Modal open={open} onClose={onClose} title={`History: ${slotName}`}>
      {ordered.length === 0 ? (
        <p className="text-small text-text-secondary">
          No version history recorded yet.
        </p>
      ) : (
        <ol
          className="space-y-3"
          aria-label={`Version history for ${slotName}`}
        >
          {ordered.map((version) => (
            <li
              key={version.id}
              className="rounded-card border-border bg-surface-muted border p-3"
            >
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-small font-mono font-semibold">
                    v{version.number}
                  </span>
                  <LabelBadge label={version.label} />
                  {version.overridden && (
                    <span className="text-small text-text-secondary">
                      changed by you
                    </span>
                  )}
                </div>
                <span className="text-small text-text-secondary">
                  {version.changedBy} ·{" "}
                  {new Date(version.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="font-medium">{version.summary}</p>
              <p className="text-small text-text-secondary mt-1">
                {version.reason}
              </p>
              {version.evidence.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {version.evidence.map((ev) => (
                    <li
                      key={ev.id}
                      className="border-border border-l-2 pl-2 text-sm italic"
                    >
                      &ldquo;{ev.quote}&rdquo;
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
