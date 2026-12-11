"use client";

import * as Tabs from "@radix-ui/react-tabs";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { previewCounts } from "@/state/quick/highlight";
import { BriefTab } from "@/components/brief/brief-tab";
import { ChecklistTab } from "@/components/checklist/checklist-tab";
import { QuestionsTab } from "@/components/questions/questions-tab";
import { RequestViewer } from "./request-viewer";
import { ReviewTab } from "@/components/review/review-tab";
import { Banner } from "@/components/shell/shell";
import { useAppContext, type Pane, type Tab } from "@/components/analyse/store";
import { TopBar } from "./top-bar";
import { Button, cx } from "@/components/ui/ui";

const TABS: [Tab, string][] = [
  ["review", "Review"],
  ["questions", "Questions"],
  ["brief", "Brief"],
  ["checklist", "Checklist"],
];

function Banners() {
  const { state, startOver } = useAppContext();
  const result = state.result;
  if (!result) return null;
  const { mode } = result.meta;
  return (
    <>
      {mode === "rules-only" && (
        <Banner tone="info">
          The AI is unavailable right now, so this result uses wording rules
          only. Missing decisions are complete; some details may need your
          review.
        </Banner>
      )}
      {mode === "demo" && (
        <Banner tone="info">
          {result.warnings.includes("demo_hand_written")
            ? "Demo: this uses a hand-written sample reply with four planted mistakes, not a live AI answer. Watch the guard catch them."
            : "Demo: this uses a recorded AI response with four planted mistakes. Watch the guard catch them."}{" "}
          <button type="button" onClick={startOver} className="underline">
            Try your own request
          </button>
        </Banner>
      )}
      {mode === "recorded" && (
        <Banner tone="info">
          Showing a recorded AI result for this example because the AI did not
          respond.
        </Banner>
      )}
      {result.warnings.includes("non_english") && (
        <Banner tone="warning">
          BriefReady works best with English requests. Results may be
          incomplete.
        </Banner>
      )}
    </>
  );
}

function Analysing() {
  const { state } = useAppContext();
  const [seconds, setSeconds] = useState(0);
  const counts = useMemo(
    () => previewCounts(state.requestText),
    [state.requestText],
  );
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const steps = [
    {
      done: true,
      text: `Checking wording rules: ${counts.vague} vague words, ${counts.dates} dates, ${counts.amounts} amounts found`,
    },
    { done: false, text: "Asking the AI for findings" },
    { done: false, text: "Verifying every quote" },
  ];
  return (
    <div className="p-4">
      <h2 className="font-heading text-h2 font-semibold">
        Reading the request
      </h2>
      <p className="text-text-secondary">{seconds} s</p>
      <ul className="mt-4 space-y-2">
        {steps.map(({ done, text }) => (
          <li key={text} className="flex items-start gap-2">
            {done ? (
              <Check
                aria-hidden
                className="text-label-confirmed mt-1 size-4 shrink-0"
              />
            ) : (
              <LoaderCircle
                aria-hidden
                className="mt-1 size-4 shrink-0 animate-spin"
              />
            )}
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Workspace() {
  const app = useAppContext();
  const { state, pane, setPane, tab, setTab } = app;
  const ready = state.status === "ready";

  return (
    <main className="flex w-full flex-1 flex-col lg:h-[calc(100dvh-3.5rem)] lg:flex-none print:block print:h-auto">
      <h1 className="sr-only">Review of the client request</h1>
      <TopBar />
      <Banners />
      <ToggleGroup.Root
        type="single"
        aria-label="Show"
        value={pane}
        onValueChange={(v) => {
          if (!v) return;
          setPane(v as Pane);
          app.setCameFromResults(false);
        }}
        className="border-border bg-surface grid grid-cols-2 gap-1 border-b p-1 lg:hidden print:hidden"
      >
        {(["request", "results"] as const).map((value) => (
          <ToggleGroup.Item
            key={value}
            value={value}
            className="rounded-chip data-[state=on]:bg-brand-yellow-soft min-h-10 font-medium capitalize"
          >
            {value}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup.Root>

      <div className="max-w-workspace mx-auto grid min-h-0 w-full flex-1 lg:grid-cols-[2fr_3fr] print:block">
        <section
          aria-label="Client request"
          className={cx(
            "bg-surface-muted border-border min-w-0 overflow-y-auto p-4 sm:px-8 lg:block lg:border-r print:hidden",
            pane !== "request" && "hidden",
          )}
        >
          <h2 className="font-heading text-h2 mb-2 font-semibold">
            Client request
          </h2>
          <RequestViewer />
        </section>

        <div
          className={cx(
            "min-w-0 overflow-y-auto lg:block print:block print:overflow-visible",
            pane !== "results" && "hidden",
          )}
        >
          {ready ? (
            <Tabs.Root value={tab} onValueChange={(v) => setTab(v as Tab)}>
              <Tabs.List
                aria-label="Results"
                className="border-border bg-surface sticky top-0 z-10 flex overflow-x-auto border-b px-2 print:hidden"
              >
                {TABS.map(([value, label]) => (
                  <Tabs.Trigger
                    key={value}
                    value={value}
                    className="data-[state=active]:border-brand-yellow min-h-11 border-b-4 border-transparent px-4 font-medium"
                  >
                    {label}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
              <div className="p-4 sm:pr-8 print:p-0">
                <Tabs.Content value="review">
                  <ReviewTab />
                </Tabs.Content>
                <Tabs.Content value="questions">
                  <QuestionsTab />
                </Tabs.Content>
                <Tabs.Content value="brief">
                  <BriefTab />
                </Tabs.Content>
                <Tabs.Content value="checklist">
                  <ChecklistTab />
                </Tabs.Content>
              </div>
            </Tabs.Root>
          ) : (
            <Analysing />
          )}
        </div>
      </div>

      {app.cameFromResults && pane === "request" && (
        <Button
          variant="primary"
          className="fixed bottom-4 left-4 shadow-lg lg:hidden"
          onClick={() => {
            setPane("results");
            app.setCameFromResults(false);
          }}
        >
          Back to results
        </Button>
      )}
    </main>
  );
}
