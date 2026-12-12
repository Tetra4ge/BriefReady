"use client";

import type { AnalysisResult } from "@briefready/contracts";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import {
  AppContext,
  type Pane,
  type Tab,
} from "@/components/analyse/store";
import { deriveView } from "@/state/quick/view";
import { createWorkspaceStore } from "@/state/quick/workspace-store";

type Toast = { message: string; undo?: () => void; key: number };

/**
 * Feeds v2 API-adapted AnalysisResult data into the existing v1 AppContext
 * so ReviewTab, QuestionsTab, BriefTab, and ChecklistTab run unchanged.
 */
export function V1AdapterProvider({
  result,
  onJumpToEvidence,
  onNotify,
  children,
}: {
  result: AnalysisResult;
  onJumpToEvidence?: (span: { start: number; end: number }) => void;
  onNotify?: (message: string) => void;
  children: ReactNode;
}) {
  const [store] = useState(createWorkspaceStore);
  const state = useStore(store);
  const [toast, setToast] = useState<Toast | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [hovered, setHovered] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("results");
  const [tab, setTab] = useState<Tab>("review");
  const [cameFromResults, setCameFromResults] = useState(false);
  const [exampleId, setExampleId] = useState<string | undefined>(undefined);
  const counter = useRef(0);

  useEffect(() => {
    store.getState().receive(result);
  }, [result, store]);

  const view = useMemo(() => deriveView(state), [state]);

  const notify = useCallback(
    (message: string, undo?: () => void) => {
      setAnnouncement(message);
      setToast({ message, undo, key: ++counter.current });
      onNotify?.(message);
    },
    [onNotify],
  );

  const jumpToSpan = useCallback(
    (span: { start: number; end: number }) => {
      onJumpToEvidence?.(span);
    },
    [onJumpToEvidence],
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

  const value = useMemo(
    () => ({
      state,
      view,
      analyse: async () => {},
      startOver: () => store.getState().reset(),
      notify,
      toast,
      dismissToast: () => setToast(null),
      announcement,
      focus: null,
      showSpan: jumpToSpan,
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
    }),
    [
      state,
      view,
      store,
      notify,
      toast,
      announcement,
      jumpToSpan,
      hovered,
      pane,
      tab,
      cameFromResults,
      selectItem,
      exampleId,
    ],
  );

  return <AppContext value={value}>{children}</AppContext>;
}
