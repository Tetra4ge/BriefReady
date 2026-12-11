"use client";

import { InputView } from "./input-view";
import { Footer, Header, Toaster } from "./shell";
import { AppProvider, useAppContext } from "./store";
import { Workspace } from "./workspace";

function Screen() {
  const { state } = useAppContext();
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

export function App() {
  return (
    <AppProvider>
      <Screen />
    </AppProvider>
  );
}
