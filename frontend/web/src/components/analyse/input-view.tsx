"use client";

import { ClipboardPaste, ListChecks, Lock, Send, Sparkles } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { config } from "@briefready/config";
import { loadTerms } from "@/state/quick/standard-terms";
import { Banner } from "@/components/shell/shell";
import { useAppContext } from "./store";
import { TermsDialog } from "./terms-dialog";
import { Button, column, cx } from "@/components/ui/ui";

const { minLength, maxLength } = config.app.input;
const STEPS = [
  {
    Icon: ClipboardPaste,
    word: "Paste",
    hint: "Drop in the message exactly as it arrived.",
  },
  {
    Icon: ListChecks,
    word: "Review",
    hint: "Check each finding against the client's words.",
  },
  {
    Icon: Send,
    word: "Send questions",
    hint: "Copy the ranked questions back to the client.",
  },
];
const never = () => () => {};
const count = (n: number) => n.toLocaleString("en-US");

export function InputView() {
  const { state, analyse, exampleId, setExampleId } = useAppContext();
  const [text, setText] = useState(
    state.requestText ||
      (config.examples.find((e) => e.id === exampleId)?.text ?? ""),
  );
  const [termsOpen, setTermsOpen] = useState(false);
  // false on the server and during hydration
  const storage = useSyncExternalStore(
    never,
    () => loadTerms() !== null,
    () => false,
  );

  const length = text.trim().length;
  const hint =
    length > maxLength
      ? `That's ${count(length)} characters. The limit is ${count(maxLength)}. Paste the part about the project.`
      : length < minLength
        ? "Paste at least a sentence or two from the client."
        : "";
  const run = () => !hint && analyse(text, exampleId);
  const error = state.status === "error" ? state.error : null;

  return (
    <main className="from-brand-yellow-soft/60 to-surface-muted flex-1 bg-gradient-to-b via-transparent">
      <div
        className={cx(
          column,
          "rise grid items-start gap-10 py-10 lg:grid-cols-[2fr_3fr] lg:gap-14 lg:py-14",
        )}
      >
        <div className="lg:sticky lg:top-24">
          <p className="bg-brand-yellow-soft text-brand-gold-ink text-small inline-flex items-center gap-2 rounded-full px-3 py-1 font-semibold">
            <Sparkles aria-hidden className="size-4" />
            New request
          </p>
          <h1 className="font-heading text-h1 sm:text-display mt-4 font-bold">
            Turn a vague client request into a brief you can trust.
          </h1>
          <p className="text-text-secondary mt-4">
            Every point is labelled Confirmed, Unclear or Missing, with the
            client&apos;s own words as proof.
          </p>
          <ol className="mt-8 space-y-4">
            {STEPS.map(({ Icon, word, hint: stepHint }, i) => (
              <li key={word} className="flex items-start gap-4">
                <span className="bg-brand-charcoal text-brand-yellow rounded-card inline-flex size-10 shrink-0 items-center justify-center">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-semibold">
                    {i + 1}. {word}
                  </span>
                  <span className="text-text-secondary text-small block">
                    {stepHint}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          <p className="text-small text-text-secondary border-border mt-8 flex items-start gap-2 border-t pt-4">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            Text is sent to the AI provider for analysis and not saved by
            BriefReady.
          </p>
        </div>

        <div className="rounded-dialog border-border bg-surface border p-5 shadow-xl sm:p-7">
          {error && (
            <div className="mb-4">
              {error.code === "RATE_LIMITED" ? (
                <RateLimited
                  seconds={
                    "retryAfterSeconds" in error ? error.retryAfterSeconds : 0
                  }
                />
              ) : (
                <p
                  role="alert"
                  className="rounded-card bg-label-missing-bg text-label-missing flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                >
                  {error.message}
                  <Button onClick={run}>Try again</Button>
                </p>
              )}
            </div>
          )}

          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-heading text-h2 font-semibold">
              The client&apos;s message
            </h2>
            <span className="text-small text-text-secondary">
              Ctrl or ⌘ + Enter to analyse
            </span>
          </div>
          <div className="mt-3">
            <textarea
              aria-label="Client request"
              aria-describedby="request-hint"
              autoFocus
              rows={8}
              placeholder="Paste the client's message here…"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setExampleId(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run();
              }}
              className="rounded-card border-border bg-surface-muted focus:border-brand-yellow focus:bg-surface w-full resize-y border-2 p-4 transition-colors"
            />
            <div className="text-small mt-1 flex justify-between gap-4">
              <span id="request-hint" className="text-text-secondary">
                {hint}
              </span>
              <span
                className={cx(
                  "shrink-0",
                  length > maxLength
                    ? "text-label-missing font-semibold"
                    : "text-text-secondary",
                )}
              >
                {count(length)} / {count(maxLength)}
              </span>
            </div>
          </div>

          <p className="text-small text-text-secondary mt-4 font-semibold">
            Or start from an example
          </p>
          <div
            role="group"
            aria-label="Examples"
            className="mt-2 flex flex-wrap gap-2"
          >
            {config.examples.map((example) => (
              <button
                key={example.id}
                type="button"
                aria-pressed={exampleId === example.id}
                onClick={() => {
                  setText(example.text);
                  setExampleId(example.id);
                }}
                className="border-border bg-surface aria-pressed:bg-brand-yellow-soft aria-pressed:border-brand-yellow text-small hover:border-brand-charcoal min-h-10 rounded-full border px-4 transition-colors"
              >
                {example.label}
              </button>
            ))}
          </div>

          <div className="border-border mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t pt-5">
            <Button
              variant="primary"
              disabled={!!hint}
              onClick={run}
              className="w-full sm:w-auto sm:px-8"
            >
              Analyse request
            </Button>
            <button
              type="button"
              onClick={() => analyse(config.demo.text, undefined, "guard")}
              className="text-info min-h-10 underline"
            >
              See the guard catch a fake quote
            </button>
            {storage && config.app.features["S-02"] && (
              <button
                type="button"
                onClick={() => setTermsOpen(true)}
                className="text-info min-h-10 underline"
              >
                Your standard terms
              </button>
            )}
          </div>
        </div>
      </div>
      {termsOpen && <TermsDialog onClose={() => setTermsOpen(false)} />}
    </main>
  );
}

function RateLimited({ seconds = 0 }: { seconds?: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const timer = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Banner tone="warning">
      Too many analyses in a short time. Try again in {left} seconds.
    </Banner>
  );
}
