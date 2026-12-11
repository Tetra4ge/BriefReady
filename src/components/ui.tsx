"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  CircleCheck,
  CircleDashed,
  CircleHelp,
  Lightbulb,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import type { Label } from "@/lib/contracts";

export const cx = (...classes: (string | false | null | undefined)[]) =>
  classes.filter(Boolean).join(" ");

const VARIANT = {
  primary:
    "bg-brand-yellow text-brand-charcoal font-semibold hover:brightness-95",
  secondary: "border border-border bg-surface hover:bg-surface-muted",
  ghost: "hover:bg-surface-muted",
  dark: "border border-white/30 text-white hover:bg-brand-charcoal-soft",
};

export const buttonClass = (variant: keyof typeof VARIANT = "secondary") =>
  cx(
    "rounded-card inline-flex min-h-10 items-center justify-center gap-2 px-3 py-1.5",
    "disabled:cursor-not-allowed disabled:opacity-50",
    VARIANT[variant],
  );

export function Button({
  variant,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT;
}) {
  return (
    <button
      type="button"
      className={cx(buttonClass(variant), className)}
      {...props}
    />
  );
}

export const LABELS = {
  confirmed: {
    word: "Confirmed",
    Icon: CircleCheck,
    className: "bg-label-confirmed-bg text-label-confirmed",
  },
  unclear: {
    word: "Unclear",
    Icon: CircleHelp,
    className: "bg-label-unclear-bg text-label-unclear",
  },
  missing: {
    word: "Missing",
    Icon: CircleDashed,
    className: "bg-label-missing-bg text-label-missing",
  },
  assumption: {
    word: "Your assumption",
    Icon: Lightbulb,
    className: "bg-label-assumption-bg text-label-assumption",
  },
} as const;

export function LabelBadge({ label }: { label: Label }) {
  const { word, Icon, className } = LABELS[label];
  return (
    <span
      className={cx(
        "rounded-chip text-small inline-flex items-center gap-1 px-2 py-0.5 font-medium",
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {word}
    </span>
  );
}

export const menuContent =
  "rounded-card border-border bg-surface z-50 min-w-48 border p-1 shadow-lg";
export const menuItem =
  "rounded-chip data-[highlighted]:bg-surface-muted flex min-h-10 cursor-pointer items-center gap-2 px-3 outline-none";

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="rounded-dialog bg-surface fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto p-6 shadow-xl"
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <Dialog.Title className="font-heading text-h2 font-semibold">
              {title}
            </Dialog.Title>
            <Dialog.Close className={buttonClass("ghost")} aria-label="Close">
              <X aria-hidden className="size-4" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Click or Enter to edit. Enter saves, Escape cancels, focus comes back. */
export function EditableText({
  value,
  onSave,
  label,
  buttonLabel,
  multiline = false,
  className,
}: {
  value: string;
  onSave: (value: string) => void;
  label: string;
  buttonLabel: string;
  multiline?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const wasEditing = useRef(false);
  const editing = draft !== null;
  const textId = useId();

  useEffect(() => {
    if (editing && !wasEditing.current) {
      field.current?.focus();
      field.current?.select();
    }
    if (!editing && wasEditing.current) trigger.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (!editing) {
    return (
      <button
        ref={trigger}
        type="button"
        aria-label={buttonLabel}
        aria-describedby={textId}
        onClick={() => setDraft(value)}
        className={cx(
          "rounded-chip hover:bg-surface-muted min-h-8 w-full px-1 text-left whitespace-pre-wrap",
          className,
        )}
      >
        <span id={textId}>{value}</span>
      </button>
    );
  }

  const save = () => {
    const next = draft.trim();
    if (next && next !== value) onSave(next);
    setDraft(null);
  };
  return (
    <textarea
      ref={field}
      aria-label={label}
      rows={multiline ? 3 : 2}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          setDraft(null);
        }
        if (e.key === "Enter" && !(multiline && e.shiftKey)) {
          e.preventDefault();
          save();
        }
      }}
      className="rounded-card border-border bg-surface w-full border p-2"
    />
  );
}

/** Copies in direct response to a click, with a fallback when the browser blocks the API. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}
