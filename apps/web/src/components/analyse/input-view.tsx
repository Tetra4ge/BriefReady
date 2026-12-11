"use client";

import { ClipboardPaste, ListChecks, Lock, Send } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { config } from "@briefready/config";
import { loadTerms } from "@/state/quick/standard-terms";
import { Banner } from "@/components/shell/shell";
import { useAppContext } from "./store";
import { TermsDialog } from "./terms-dialog";
import { Button, cx } from "@/components/ui/ui";

const { minLength, maxLength } = config.app.input;
const STEPS = [
  { Icon: ClipboardPaste, word: "Paste" },
  { Icon: ListChecks, word: "Review" },
  { Icon: Send, word: "Send questions" },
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
    <main className="max-w-text rise mx-auto w-full flex-1 px-4 py-5 sm:px-6">
      <p className="text-brand-gold-ink text-small font-semibold tracking-widest uppercase">
        New request
      </p>
      <h1 className="font-heading text-h1 mt-1 font-bold">
        Turn a vague client request into a brief you can trust.
      </h1>
      <span aria-hidden className="bg-brand-yellow mt-3 block h-1 w-16" />
      <p className="text-text-secondary mt-3">
        Every point is labelled Confirmed, Unclear or Missing, with the
        client&apos;s own words as proof.
      </p>
      <ol className="text-text-secondary mt-4 flex flex-wrap gap-x-6 gap-y-2">
        {STEPS.map(({ Icon, word }, i) => (
          <li key={word} className="flex items-center gap-2">
            <span className="bg-brand-charcoal text-brand-yellow rounded-chip inline-flex size-8 items-center justify-center">
              <Icon aria-hidden className="size-4" />
            </span>
            {i + 1}. {word}
          </li>
        ))}
      </ol>

      {error && (
        <div className="mt-6">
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

      <div className="mt-4">
        <textarea
          aria-label="Client request"
          aria-describedby="request-hint"
          autoFocus
          rows={10}
          placeholder="Paste the client's message here…"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setExampleId(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run();
          }}
          className="rounded-card border-border bg-surface focus:border-brand-yellow w-full border-2 p-4 shadow-lg"
        />
        <div className="text-small flex justify-between gap-4">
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

      <div
        role="group"
        aria-label="Examples"
        className="mt-3 flex flex-wrap gap-2"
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
            className="rounded-chip border-border bg-surface aria-pressed:bg-brand-yellow-soft aria-pressed:border-brand-yellow text-small lift min-h-10 border px-3"
          >
            {example.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <Button
          variant="primary"
          disabled={!!hint}
          onClick={run}
          className="w-full sm:w-auto sm:px-8"
        >
          Analyse request
        </Button>
      </div>
      <p className="text-small text-text-secondary mt-4 flex items-start gap-2">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
        Text is sent to the AI provider for analysis and not saved by
        BriefReady.
      </p>
      <button
        type="button"
        onClick={() => analyse(config.demo.text, undefined, "guard")}
        className="text-info mt-2 mr-6 min-h-10 underline"
      >
        See the guard catch a fake quote
      </button>
      {storage && config.app.features["S-02"] && (
        <button
          type="button"
          onClick={() => setTermsOpen(true)}
          className="text-info mt-2 min-h-10 underline"
        >
          Your standard terms
        </button>
      )}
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
