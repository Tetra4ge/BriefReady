"use client";

import { useEffect, useRef } from "react";
import { config } from "@briefready/config";
import { InputView } from "./input-view";
import { Footer, Header, Toaster } from "@/components/shell/shell";
import { AppProvider, useAppContext } from "./store";
import { Workspace } from "@/components/workspace/workspace";

function Screen({ runDemo }: { runDemo: boolean }) {
  const { state, analyse } = useAppContext();
  const started = useRef(false);
  useEffect(() => {
    if (!runDemo || started.current) return;
    started.current = true;
    void analyse(config.demo.text, undefined, "guard");
  }, [runDemo, analyse]);
  const working = state.status === "analysing" || state.status === "ready";
  return (
    <>
      <Header />
      {working ? <Workspace /> : <InputView />}
      <Footer />
      <Toaster />
    </>
  );
}

export function App({
  initialExample,
  runDemo = false,
}: {
  initialExample?: string;
  runDemo?: boolean;
}) {
  return (
    <AppProvider initialExample={initialExample}>
      <Screen runDemo={runDemo} />
    </AppProvider>
  );
}
