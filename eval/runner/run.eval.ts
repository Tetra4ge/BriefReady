// `npm run eval` (held-out) or `EVAL_SPLIT=dev npm run eval`. Calls the real model
// once per dataset request and caches the reply, so never part of CI.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { it } from "vitest";
import { config } from "@briefready/config";
import { resolveChecklist, slot } from "@briefready/core/checklists";
import {
  EvaluationResult,
  GoldLabel,
  ManifestEntry,
  type Metric,
  type SlotId,
} from "@briefready/contracts";
import { createGroqProvider } from "@briefready/llm";
import { parseModelOutput } from "@briefready/core/model/parse";
import { buildPrompt } from "@briefready/core/model/prompt";
import { ProviderError, type LlmProvider } from "@briefready/contracts";
import { analyze } from "@briefready/core/pipeline/analyze";
import { runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";
import * as m from "./metrics";
import { plantedResults } from "./planted";
import { summarise } from "./summary";

const split = (process.env["EVAL_SPLIT"] ?? "heldout") as "dev" | "heldout";
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const percent = (n: number) => Math.round(n * 1000) / 10;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One real call per request, prompt version and model. */
async function reply(provider: LlmProvider | null, id: string, input: string) {
  const model = process.env["GROQ_MODEL"] || config.app.llm.model;
  const path = `eval/cache/${id}.${config.app.promptVersion}.${model}.json`;
  if (existsSync(path)) return json(path) as { raw: string; ms: number };
  if (!provider)
    throw new Error(`No cached reply for ${id}. Set GROQ_API_KEY.`);

  const text = prepareText(input);
  const { ruleHits, typeHints } = runRules(text);
  const prompt = buildPrompt(
    text,
    ruleHits,
    resolveChecklist(typeHints.map((t) => t.type)),
  );
  for (let attempt = 1; ; attempt++) {
    await pause(Number(process.env["EVAL_DELAY_MS"]) || 45_000);
    try {
      const started = Date.now();
      const raw = await provider.generate(prompt, AbortSignal.timeout(30_000));
      const out = { raw, ms: Date.now() - started };
      mkdirSync("eval/cache", { recursive: true });
      writeFileSync(path, JSON.stringify(out));
      return out;
    } catch (error) {
      const limited =
        error instanceof ProviderError && error.kind === "rate-limited";
      if (!limited || attempt >= 4) throw error;
      await pause(60_000);
    }
  }
}

/** M1: writes a blind review sheet once, then reads the reviewers' verdicts from it. */
function review(fields: { mode: string; request: string; value: string }[]) {
  const sheet = `eval/reviews/sheet-${split}.csv`;
  const key = `eval/reviews/key-${split}.json`;
  if (!existsSync(sheet)) {
    // sorted by value, which hides which mode produced a field
    const rows = [...fields].sort(
      (a, b) =>
        a.request.localeCompare(b.request) || a.value.localeCompare(b.value),
    );
    const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
    writeFileSync(
      sheet,
      ["id,request,field,reviewer1,reviewer2"]
        .concat(rows.map((r, i) => `${i},${r.request},${quote(r.value)},,`))
        .join("\n") + "\n",
    );
    writeFileSync(key, JSON.stringify(rows.map((r) => r.mode)));
    return {};
  }
  const modes = json(key) as string[];
  const verdicts: Record<string, [string, string][]> = {};
  for (const line of readFileSync(sheet, "utf8").trim().split("\n").slice(1)) {
    const cells = line.split(",");
    const mode = modes[Number(cells[0])]!;
    (verdicts[mode] ??= []).push([cells.at(-2)!.trim(), cells.at(-1)!.trim()]);
  }
  return verdicts;
}

it("runs the evaluation", { timeout: 3_600_000 }, async () => {
  try {
    process.loadEnvFile("frontend/web/.env.local");
  } catch {
    // the variables may already be set
  }
  const manifestPath = "eval/dataset/manifest.json";
  const entries = existsSync(manifestPath)
    ? ManifestEntry.array()
        .parse(json(manifestPath))
        .filter((e) => e.split === split)
    : [];
  const provider = createGroqProvider(process.env);

  const missing = { full: [], llm_only: [], rules_only: [] } as Record<
    string,
    { gold: string[]; system: string[] }[]
  >;
  const vague = structuredClone(missing);
  const linked: Record<string, { linked: boolean }[]> = {
    full: [],
    llm_only: [],
  };
  const critical: Record<string, { gaps: string[]; asked: string[] }[]> = {
    full: [],
    llm_only: [],
  };
  const texts = [];
  const times: number[] = [];
  const fields: { mode: string; request: string; value: string }[] = [];
  const perRequest: Record<string, unknown>[] = [];
  let completed = 0;

  for (const entry of entries) {
    const input = readFileSync(entry.file, "utf8");
    texts.push(prepareText(input));
    const gold = GoldLabel.parse(
      json(`eval/dataset/labels/gold/${entry.id}.json`),
    );
    if (!gold.agreed) throw new Error(`${entry.id}: labels not reconciled`);
    const goldSlots = Object.entries(gold.slots) as [SlotId, string][];
    const goldMissing = goldSlots
      .filter(([, label]) => label === "missing")
      .map(([id]) => id);
    const blocking = goldSlots
      .filter(([id, label]) => label !== "confirmed" && slot(id).blocksQuote)
      .map(([id]) => id);

    const cached = await reply(provider, entry.id, input);
    const replay: LlmProvider = {
      name: "cached",
      generate: async () => cached.raw,
    };
    const parsed = parseModelOutput(cached.raw);
    try {
      const full = await analyze({ text: input }, { provider: replay });
      const rules = await analyze({ text: input }, { provider: null });
      completed++;
      times.push((cached.ms + full.meta.timings.total) / 1000);

      for (const [mode, result] of [
        ["full", full],
        ["rules_only", rules],
      ] as const) {
        const ids = [...new Set(result.items.map((i) => i.slot))];
        missing[mode]!.push({
          gold: goldMissing,
          system: ids.filter((id) =>
            result.items
              .filter((i) => i.slot === id)
              .every((i) => i.label === "missing"),
          ),
        });
        vague[mode]!.push({
          gold: gold.vagueTerms,
          system: [
            ...new Set(
              result.items.flatMap((i) => i.vagueTerms.map((v) => v.term)),
            ),
          ],
        });
      }
      const open = new Set(
        full.items
          .filter((i) => i.label === "unclear" || i.label === "missing")
          .map((i) => i.id),
      );
      linked["full"]!.push(
        ...full.questions.map((q) => ({
          linked: !!q.tensionId || q.itemIds.some((id) => open.has(id)),
        })),
      );
      critical["full"]!.push({
        gaps: blocking,
        asked: full.questions
          .slice(0, config.app.questions.defaultVisible)
          .flatMap((q) =>
            q.slot
              ? [q.slot]
              : (full.tensions.find((t) => t.id === q.tensionId)?.slots ?? []),
          ),
      });

      // the model's answer taken as it is: no guard, rules or gap engine
      const model = parsed.ok ? parsed.output : undefined;
      const items = model?.items ?? [];
      missing["llm_only"]!.push({
        gold: goldMissing,
        system: items.filter((i) => i.label === "missing").map((i) => i.slot),
      });
      vague["llm_only"]!.push({
        gold: gold.vagueTerms,
        system: [...new Set(items.flatMap((i) => i.vagueTerms))],
      });
      linked["llm_only"]!.push(
        ...(model?.questions ?? []).map((q) => ({
          linked: items.some(
            (i) => i.slot === q.slot && i.label !== "confirmed",
          ),
        })),
      );
      critical["llm_only"]!.push({
        gaps: blocking,
        asked: (model?.questions ?? [])
          .slice(0, config.app.questions.defaultVisible)
          .map((q) => q.slot),
      });

      for (const item of full.items.filter((i) => i.label === "confirmed"))
        fields.push({ mode: "full", request: entry.id, value: item.summary });
      for (const item of items.filter((i) => i.label === "confirmed"))
        fields.push({
          mode: "llm_only",
          request: entry.id,
          value: item.summary,
        });
      perRequest.push({
        id: entry.id,
        ok: true,
        parsed: parsed.ok,
        guard: { ...full.guardReport, entries: undefined },
      });
    } catch (error) {
      perRequest.push({ id: entry.id, ok: false, error: String(error) });
    }
  }

  const metrics: Metric[] = [];
  const add = (
    id: string,
    name: string,
    improvement: 1 | 2 | 3,
    value: number | null,
    target: number,
    baseline?: [string, number | null],
    unit: Metric["unit"] = "percent",
  ) => {
    if (value === null) return;
    const shape = (n: number) =>
      unit === "percent" ? percent(n) : Math.round(n * 10) / 10;
    metrics.push({
      id,
      name,
      improvement,
      value: shape(value),
      target,
      unit,
      ...(baseline &&
        baseline[1] !== null && {
          baselineMode: baseline[0],
          baselineValue: shape(baseline[1]),
        }),
    });
  };

  const planted = plantedResults();
  add(
    "planted_caught",
    "Planted fakes caught",
    1,
    planted.filter((p) => p.caught).length / planted.length,
    100,
  );
  if (entries.length) {
    const verdicts = review(fields);
    add(
      "unsupported_claims",
      "Unsupported claims in confirmed fields",
      1,
      m.unsupportedRate(verdicts["full"] ?? []),
      5,
      ["llm_only", m.unsupportedRate(verdicts["llm_only"] ?? [])],
    );
    add(
      "quote_repair",
      "Genuine quotes kept after formatting changes",
      1,
      m.repairRate(texts, "full"),
      80,
      ["exact_only", m.repairRate(texts, "exact_only")],
    );
    const recall = (mode: string) => m.missingScores(missing[mode]!);
    const words = (mode: string) => m.vagueScores(vague[mode]!);
    for (const base of ["llm_only", "rules_only"]) {
      const suffix = base === "llm_only" ? "" : "_vs_rules";
      const note = base === "llm_only" ? "" : " (against rules only)";
      add(
        `missing_recall${suffix}`,
        `Missing decisions found${note}`,
        2,
        recall("full").recall,
        85,
        [base, recall(base).recall],
      );
      add(
        `vague_recall${suffix}`,
        `Vague wording found${note}`,
        2,
        words("full").recall,
        85,
        [base, words(base).recall],
      );
    }
    add(
      "missing_precision",
      "Missing decisions that are right",
      2,
      recall("full").precision,
      85,
      ["llm_only", recall("llm_only").precision],
    );
    add(
      "vague_precision",
      "Vague flags that are right",
      2,
      words("full").precision,
      70,
      ["llm_only", words("llm_only").precision],
    );
    add(
      "questions_linked",
      "Questions linked to a gap",
      3,
      m.linkedShare(linked["full"]!),
      100,
      ["llm_only", m.linkedShare(linked["llm_only"]!)],
    );
    add(
      "critical_gaps",
      "Blocking gaps covered by the first seven questions",
      3,
      m.criticalCoverage(critical["full"]!),
      100,
      ["llm_only", m.criticalCoverage(critical["llm_only"]!)],
    );
    add(
      "completion",
      "Requests completed without error",
      1,
      completed / entries.length,
      100,
    );
    add(
      "analysis_time",
      "Median analysis time",
      1,
      m.median(times),
      10,
      undefined,
      "seconds",
    );
  }

  // agreement of the two labellers, before they reconciled
  const first: string[] = [];
  const second: string[] = [];
  for (const entry of entries) {
    const mine = readdirSync("eval/dataset/labels", { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name !== "gold")
      .map((d) => `eval/dataset/labels/${d.name}/${entry.id}.json`)
      .filter(existsSync)
      .map((path) => GoldLabel.parse(json(path)).slots);
    if (mine.length !== 2) continue;
    const [a, b] = mine as [object, object];
    for (const id of Object.keys({ ...a, ...b }) as SlotId[]) {
      first.push(mine[0]![id] ?? "not listed");
      second.push(mine[1]![id] ?? "not listed");
    }
  }
  const agreed = m.agreement(first, second);

  const result = EvaluationResult.parse({
    runAt: new Date().toISOString(),
    appVersion: process.env["NEXT_PUBLIC_APP_VERSION"] || "0.1.0",
    promptVersion: config.app.promptVersion,
    model: entries.length
      ? process.env["GROQ_MODEL"] || config.app.llm.model
      : "none",
    split,
    requestCount: entries.length,
    metrics,
    ...(agreed && {
      labelAgreement: {
        percent: percent(agreed.percent),
        kappa: Math.round(agreed.kappa * 100) / 100,
      },
    }),
    perRequest,
  });
  const stamp = result.runAt.slice(0, 16).replace(/[:T]/g, "-");
  const body = JSON.stringify(result, null, 2) + "\n";
  writeFileSync(`eval/results/${stamp}-${split}.json`, body);
  writeFileSync(`eval/results/${stamp}-${split}.md`, summarise(result));
  writeFileSync("eval/results/latest.json", body);
  console.log(summarise(result));
});
