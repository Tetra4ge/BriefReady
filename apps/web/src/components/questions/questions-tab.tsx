"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  GripVertical,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { QuestionTier } from "@briefready/contracts";
import { questionsText, type CopyFormat } from "@briefready/core/export";
import { useAppContext } from "@/components/analyse/store";
import {
  Button,
  EditableText,
  buttonClass,
  copyText,
  menuContent,
  menuItem,
} from "@/components/ui/ui";

const TIERS: [QuestionTier, string][] = [
  ["ask_first", "Ask first"],
  ["next", "Next"],
  ["later", "Later"],
];
const FORMATS: [CopyFormat, string, string][] = [
  ["plain", "Plain text", "plain text"],
  ["markdown", "Markdown", "Markdown"],
  ["whatsapp", "WhatsApp", "WhatsApp text"],
  ["email", "Email", "email"],
];

export function QuestionsTab() {
  const { state, view, selectItem, notify } = useAppContext();
  const [showLater, setShowLater] = useState(false);
  const [includeLater, setIncludeLater] = useState(false);
  const [draft, setDraft] = useState("");
  const [dragged, setDragged] = useState<string | null>(null);
  if (!view) return null;

  const { questions } = view;
  const ids = questions.map((q) => q.id);
  const later = questions.filter((q) => q.tier === "later");

  const copy = async (format: CopyFormat, name: string) => {
    const n = questions.length - (includeLater ? 0 : later.length);
    if (await copyText(questionsText(questions, format, includeLater)))
      notify(`${n} questions copied as ${name}`);
  };
  const add = () => {
    if (!draft.trim()) return;
    state.addQuestion(draft);
    setDraft("");
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1">
        <Button variant="primary" onClick={() => copy("plain", "plain text")}>
          <Copy aria-hidden className="size-4" />
          Copy questions
        </Button>
        <Menu.Root>
          <Menu.Trigger
            className={buttonClass()}
            aria-label="More copy formats"
          >
            <ChevronDown aria-hidden className="size-4" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="start" className={menuContent}>
              {FORMATS.map(([format, label, name]) => (
                <Menu.Item
                  key={format}
                  className={menuItem}
                  onSelect={() => copy(format, name)}
                >
                  {label}
                </Menu.Item>
              ))}
              <Menu.Separator className="bg-border my-1 h-px" />
              <Menu.CheckboxItem
                className={menuItem}
                checked={includeLater}
                onCheckedChange={setIncludeLater}
                onSelect={(e) => e.preventDefault()}
              >
                <span className="size-4">
                  <Menu.ItemIndicator>
                    <Check aria-hidden className="size-4" />
                  </Menu.ItemIndicator>
                </span>
                Include Later questions
              </Menu.CheckboxItem>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>

      {TIERS.map(([tier, title]) => {
        const rows = questions.filter((q) => q.tier === tier);
        if (!rows.length) return null;
        if (tier === "later" && !showLater)
          return (
            <Button key={tier} onClick={() => setShowLater(true)}>
              Show {rows.length} more
            </Button>
          );
        return (
          <section key={tier}>
            <h3 className="font-heading text-h2 mb-2 font-semibold">{title}</h3>
            <ol className="space-y-2">
              {rows.map((q) => {
                const n = ids.indexOf(q.id) + 1;
                const edited = state.edits[`q:${q.id}`] !== undefined;
                return (
                  <li
                    key={q.id}
                    onDragOver={(e) => dragged && e.preventDefault()}
                    onDrop={() => {
                      if (dragged)
                        state.moveQuestion(
                          ids,
                          dragged,
                          ids.indexOf(q.id) - ids.indexOf(dragged),
                        );
                      setDragged(null);
                    }}
                    className="rounded-card border-border bg-surface flex gap-2 border p-3"
                  >
                    <span
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", q.id);
                        setDragged(q.id);
                      }}
                      onDragEnd={() => setDragged(null)}
                      title="Drag to reorder"
                      className="text-text-secondary hidden cursor-grab items-start pt-1 sm:flex"
                    >
                      <GripVertical aria-hidden className="size-4" />
                    </span>
                    <span className="pt-1 font-semibold">{n}.</span>
                    <div className="min-w-0 flex-1">
                      <EditableText
                        value={q.text}
                        label="Question text"
                        buttonLabel={`Edit question ${n}`}
                        onSave={(value) => state.edit(`q:${q.id}`, value)}
                        className="font-medium"
                      />
                      <p className="text-small text-text-secondary px-1">
                        {q.why}
                        {edited && " · edited"}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1 px-1">
                        {q.itemIds.map((id) => {
                          const item = view.items.find((i) => i.id === id);
                          return (
                            item && (
                              <button
                                key={id}
                                type="button"
                                onClick={() => selectItem(id)}
                                className="rounded-chip bg-surface-muted text-small min-h-8 px-2"
                              >
                                {item.slotName}
                              </button>
                            )
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-start">
                      <Button
                        variant="ghost"
                        aria-label={`Move question ${n} up`}
                        disabled={n === 1}
                        onClick={() => state.moveQuestion(ids, q.id, -1)}
                      >
                        <ArrowUp aria-hidden className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`Move question ${n} down`}
                        disabled={n === ids.length}
                        onClick={() => state.moveQuestion(ids, q.id, 1)}
                      >
                        <ArrowDown aria-hidden className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label={`Delete question ${n}`}
                        onClick={() => {
                          state.deleteQuestion(q.id);
                          notify("Question deleted", () =>
                            state.restoreQuestion(q.id),
                          );
                        }}
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {!questions.length && (
        <p className="text-text-secondary">
          Nothing left to ask. Every decision is confirmed.
        </p>
      )}

      <div className="flex gap-2">
        <input
          aria-label="Add question"
          placeholder="Add your own question"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          className="rounded-card border-border bg-surface min-h-10 min-w-0 flex-1 border px-3"
        />
        <Button onClick={add} disabled={!draft.trim()}>
          Add
        </Button>
      </div>
    </div>
  );
}
