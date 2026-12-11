"use client";

import { useState, type ReactNode } from "react";
import { LabelBadge, cx } from "@/components/ui/ui";

const FINDINGS = [
  ["site", "confirmed", "A website"],
  ["style", "unclear", "Which sites do you like the look of?"],
  ["date", "unclear", "Which date, exactly?"],
  ["approval", "missing", "Who gives final approval?"],
] as const;

type Id = (typeof FINDINGS)[number][0];

/** A picture of the result, built from the bakery example. */
export function HeroPreview() {
  const [active, setActive] = useState<Id>("date");

  const word = (id: Id, text: ReactNode) => (
    <button
      type="button"
      aria-pressed={active === id}
      onClick={() => setActive(id)}
      className={cx(
        "rounded-sm underline decoration-dotted underline-offset-4 transition-colors",
        active === id
          ? "bg-brand-yellow text-brand-charcoal"
          : "bg-brand-yellow-soft",
      )}
    >
      {text}
    </button>
  );

  return (
    <figure className="on-light rounded-dialog bg-surface text-text-primary rise relative w-full max-w-md p-5 shadow-2xl [animation-delay:150ms]">
      <figcaption className="text-small text-text-secondary">
        Illustration: pick a highlighted word or a finding
      </figcaption>
      <blockquote className="mt-3 leading-8">
        “I need {word("site", "a website")}. Something{" "}
        {word("style", "modern and clean")}. Can you get it done{" "}
        {word("date", "before Christmas")}?”
      </blockquote>
      <ul className="mt-3">
        {FINDINGS.map(([id, label, text], i) => (
          <li
            key={id}
            className="rise border-border border-t py-1"
            style={{ animationDelay: `${300 + i * 150}ms` }}
          >
            <button
              type="button"
              aria-pressed={active === id}
              onClick={() => setActive(id)}
              className="rounded-chip aria-pressed:bg-brand-yellow-soft flex min-h-11 w-full flex-wrap items-center gap-3 px-2 text-left transition-colors"
            >
              <LabelBadge label={label} />
              <span>{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </figure>
  );
}
