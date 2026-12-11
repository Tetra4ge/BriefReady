import type { Metadata } from "next";
import { App } from "@/components/analyse/app";
import { config } from "@briefready/config";

export const metadata: Metadata = { title: "Analyse a request · BriefReady" };

export default async function Analyse({ searchParams }: PageProps<"/analyse">) {
  const { example, demo } = await searchParams;
  return (
    <App
      initialExample={config.examples.find((e) => e.id === example)?.id}
      runDemo={demo === "guard"}
    />
  );
}
