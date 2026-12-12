"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import { requestAnalysis } from "@/state/quick/api";
import { loadTerms } from "@/state/quick/standard-terms";
import { deriveView } from "@/state/quick/view";
import {
  createWorkspaceStore,
  type WorkspaceState,
} from "@/state/quick/workspace-store";

type Toast = { message: string; undo?: () => void; key: number };
export type Pane = "request" | "results";
export type Tab = "review" | "questions" | "brief" | "checklist";
type Focus = { start: number; end: number; nonce: number };

function useApp(initialExample?: string) {
  const [store] = useState(createWorkspaceStore);
  const state = useStore(store);
  const [toast, setToast] = useState<Toast | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [focus, setFocus] = useState<Focus | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("results");
  const [tab, setTab] = useState<Tab>("review");
  const [cameFromResults, setCameFromResults] = useState(false);
  const [exampleId, setExampleId] = useState(initialExample);
  const running = useRef<AbortController | null>(null);
  const counter = useRef(0);

  const view = useMemo(() => deriveView(state), [state]);

  const notify = useCallback((message: string, undo?: () => void) => {
    setAnnouncement(message);
    setToast({ message, undo, key: ++counter.current });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const analyse = useCallback(
    async (text: string, example?: string, demo?: "guard") => {
      if (running.current) return;
      const controller = new AbortController();
      running.current = controller;
      store.getState().start(text);
      setTab("review");
      setPane("results");
      setFocus(null);
      const standardTerms = loadTerms() ?? [];
      const outcome = await requestAnalysis(
        {
          text,
          ...(example && { exampleId: example }),
          ...(demo && { demo }),
          ...(standardTerms.length && { standardTerms }),
        },
        controller.signal,
      );
      if (running.current !== controller) return;
      running.current = null;
      if ("result" in outcome) {
        store.getState().receive(outcome.result);
        const r = deriveView(store.getState())!.readiness;
        setAnnouncement(
          `Analysis complete: ${r.confirmed} confirmed, ${r.unclear} unclear, ${r.missing} missing`,
        );
      } else if ("error" in outcome) {
        store.getState().fail(outcome.error);
        setAnnouncement(outcome.error.message);
      }
    },
    [store],
  );

  /** Back to an empty input, cancelling any running analysis. */
  const startOver = useCallback(() => {
    running.current?.abort();
    running.current = null;
    store.getState().reset();
    setExampleId(undefined);
    setFocus(null);
    setToast(null);
  }, [store]);

  /** Shows a span in the request pane and pulses it. */
  const showSpan = useCallback((span: { start: number; end: number }) => {
    setFocus({ ...span, nonce: ++counter.current });
  }, []);

  const jumpToSpan = useCallback(
    (span: { start: number; end: number }) => {
      showSpan(span);
      setPane("request");
      setCameFromResults(true);
    },
    [showSpan],
  );

  const selectItem = useCallback(
    (id: string) => {
      store.getState().select(id);
      store.getState().setFilter("all");
      setTab("review");
      setPane("results");
    },
    [store],
  );

  const actions: WorkspaceState = state;
  return {
    state: actions,
    view,
    analyse,
    startOver,
    notify,
    toast,
    dismissToast: () => setToast(null),
    announcement,
    focus,
    showSpan,
    jumpToSpan,
    hovered,
    setHovered,
    pane,
    setPane,
    tab,
    setTab,
    cameFromResults,
    setCameFromResults,
    selectItem,
    exampleId,
    setExampleId,
  };
}

export const AppContext = createContext<ReturnType<typeof useApp> | null>(null);

export function AppProvider({
  initialExample,
  children,
}: {
  initialExample?: string;
  children: ReactNode;
}) {
  return <AppContext value={useApp(initialExample)}>{children}</AppContext>;
}

export function useAppContext() {
  const app = useContext(AppContext);
  if (!app) throw new Error("AppProvider is missing");
  return app;
}
