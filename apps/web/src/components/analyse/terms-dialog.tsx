"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { config } from "@briefready/config";
import { loadTerms, saveTerms } from "@/state/quick/standard-terms";
import { useAppContext } from "./store";
import { Button, Modal } from "@/components/ui/ui";

const { maxStandardTerms, maxStandardTermLength } = config.app.input;

/** Mounted only while open, so it always starts from what is saved. */
export function TermsDialog({ onClose }: { onClose: () => void }) {
  const { notify } = useAppContext();
  const [terms, setTerms] = useState(() => loadTerms() ?? []);
  const [draft, setDraft] = useState("");
  const full = terms.length >= maxStandardTerms;

  const add = () => {
    if (!draft.trim() || full) return;
    setTerms([...terms, draft.trim()]);
    setDraft("");
  };
  const move = (from: number, by: number) => {
    const next = [...terms];
    next.splice(from + by, 0, ...next.splice(from, 1));
    setTerms(next);
  };

  return (
    <Modal open onClose={onClose} title="Your standard terms">
      <p className="text-text-secondary mb-4">
        {terms.length
          ? "Added to every brief. They're saved only in this browser."
          : "Add terms you use on every project, like '2 rounds of revisions included'. They're saved only in this browser."}
      </p>
      <ul className="space-y-2">
        {terms.map((term, i) => (
          <li key={i} className="flex gap-1">
            <input
              aria-label={`Term ${i + 1}`}
              value={term}
              maxLength={maxStandardTermLength}
              onChange={(e) =>
                setTerms(terms.map((t, j) => (j === i ? e.target.value : t)))
              }
              className="rounded-card border-border min-h-10 min-w-0 flex-1 border px-3"
            />
            <Button
              variant="ghost"
              aria-label={`Move term ${i + 1} up`}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUp aria-hidden className="size-4" />
            </Button>
            <Button
              variant="ghost"
              aria-label={`Move term ${i + 1} down`}
              disabled={i === terms.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown aria-hidden className="size-4" />
            </Button>
            <Button
              variant="ghost"
              aria-label={`Delete term ${i + 1}`}
              onClick={() => setTerms(terms.filter((_, j) => j !== i))}
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <input
          aria-label="New term"
          value={draft}
          maxLength={maxStandardTermLength}
          disabled={full}
          placeholder={full ? `Limit of ${maxStandardTerms} terms reached` : ""}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          className="rounded-card border-border min-h-10 min-w-0 flex-1 border px-3"
        />
        <Button onClick={add} disabled={full || !draft.trim()}>
          Add
        </Button>
      </div>
      <div className="mt-6 flex justify-end">
        <Button
          variant="primary"
          onClick={() => {
            const pending = draft.trim() ? [...terms, draft] : terms;
            notify(
              saveTerms(pending)
                ? "Standard terms saved"
                : "This browser would not save your terms",
            );
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Modal>
  );
}
