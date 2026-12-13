import { readFileSync, writeFileSync } from "node:fs";
import {
  measureEstimate,
  measureProposal,
  measureSearch,
  measureSentinel,
  NOT_MEASURED,
} from "./v2";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../dataset/v2/${name}.json`, import.meta.url),
      "utf8",
    ),
  );

const metrics = [
  ...measureSentinel(read("sentinel")),
  measureSearch(read("search")),
  measureEstimate(read("estimate")),
  await measureProposal(read("proposal")),
  ...NOT_MEASURED,
];
const result = {
  runAt: new Date().toISOString(),
  split: "dev",
  model: "none (no model was called)",
  note: "Dev split only. Small, assistant-written sets: indicative, not a benchmark.",
  metrics,
};
const out = new URL("../results-v2/latest.json", import.meta.url);
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
console.info(
  JSON.stringify(result.metrics.map((m) => [m.id, m.value ?? "not measured"])),
);
