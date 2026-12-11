import type { EvaluationResult } from "@briefready/contracts";

/** The Markdown table committed beside each results file. */
export function summarise(result: EvaluationResult) {
  const units = { percent: "%", seconds: " s", count: "" };
  const rows = result.metrics.map((m) => {
    const show = (n?: number) =>
      n === undefined ? "–" : `${n}${units[m.unit]}`;
    return `| ${m.name} | ${m.improvement} | ${show(m.value)} | ${show(m.baselineValue)} | ${show(m.target)} |`;
  });
  return [
    `# Evaluation run ${result.runAt}`,
    "",
    `Split: ${result.split} · requests: ${result.requestCount} · app ${result.appVersion} · prompt ${result.promptVersion} · model ${result.model}`,
    "",
    "| Metric | Improvement | BriefReady | Baseline | Target |",
    "|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}
