import { draftProposal } from "@briefready/agents";
import { classifyByCode, decideChange } from "@briefready/core/agreements";
import {
  cosine,
  estimateEffort,
  fuseRanks,
  keywordRank,
  localEmbed,
  NO_ESTIMATE,
} from "@briefready/core/memory";

export type V2Metric = {
  id: string;
  name: string;
  improvement: "foundation" | "live call" | "agreements" | "memory";
  status: "measured" | "not_measured";
  value?: number;
  baselineValue?: number;
  baselineName?: string;
  unit: "percent";
  datasetSize?: number;
  method: string;
  note?: string;
};

const pct = (n: number, d: number) =>
  d === 0 ? undefined : Math.round((n / d) * 1000) / 10;

type SentinelSet = {
  signed: Record<string, { slot: string; label: string; value: string }>;
  cases: { text: string; field: string; gold: string }[];
};

/** What the code layer alone decides for each message: raise a change request of a kind, or not. */
export function measureSentinel(set: SentinelSet) {
  const raising = (k: string | null | undefined) =>
    k === "addition" || k === "removal" || k === "change";
  let raisedRight = 0;
  let raised = 0;
  let gold = 0;
  let found = 0;
  let clarifications = 0;
  let falseAlarms = 0;
  for (const c of set.cases) {
    const kind = classifyByCode(c.text, set.signed[c.field]!);
    // the code verdict stands for the model's here: agreement means the request is raised
    const decision = kind ? decideChange(kind, kind) : "ask";
    const didRaise = decision === "raise";
    if (raising(c.gold)) {
      gold++;
      if (didRaise && kind === c.gold) found++;
    } else clarifications++;
    if (didRaise) {
      raised++;
      if (kind === c.gold) raisedRight++;
      if (!raising(c.gold)) falseAlarms++;
    }
  }
  return [
    {
      id: "V7p",
      name: "Sentinel precision (code layer)",
      improvement: "agreements" as const,
      status: "measured" as const,
      value: pct(raisedRight, raised),
      unit: "percent" as const,
      datasetSize: set.cases.length,
      method:
        "Of the change requests the code layer would raise, the share with the right kind. The model half is not included.",
    },
    {
      id: "V7r",
      name: "Sentinel recall (code layer)",
      improvement: "agreements" as const,
      status: "measured" as const,
      value: pct(found, gold),
      unit: "percent" as const,
      datasetSize: gold,
      method:
        "Of the gold additions, removals and changes, the share raised with the right kind.",
    },
    {
      id: "V8",
      name: "Change-request false-alarm rate (code layer)",
      improvement: "agreements" as const,
      status: "measured" as const,
      value: pct(falseAlarms, clarifications),
      unit: "percent" as const,
      datasetSize: clarifications,
      method: "Clarifications that would wrongly become change requests.",
    },
  ] satisfies V2Metric[];
}

type SearchSet = {
  segments: { id: string; thread: string; text: string }[];
  queries: { q: string; thread: string; gold: string[] }[];
};

/** Recall at 5: the gold segment is in the top five, hybrid against keyword-only. */
export function measureSearch(set: SearchSet): V2Metric {
  let hybrid = 0;
  let keyword = 0;
  for (const query of set.queries) {
    const docs = set.segments.filter((s) => s.thread === query.thread);
    const q = localEmbed(query.q);
    const byVector = docs
      .map((d) => ({ id: d.id, s: cosine(q, localEmbed(d.text)) }))
      .filter((d) => d.s >= 0.15)
      .sort((a, b) => b.s - a.s)
      .map((d) => d.id);
    const byKeyword = keywordRank(query.q, docs);
    if (
      fuseRanks([byVector, byKeyword], 5).some((id) => query.gold.includes(id))
    )
      hybrid++;
    if (byKeyword.slice(0, 5).some((id) => query.gold.includes(id))) keyword++;
  }
  return {
    id: "V9",
    name: "Memory search recall at 5",
    improvement: "memory",
    status: "measured",
    value: pct(hybrid, set.queries.length),
    baselineValue: pct(keyword, set.queries.length),
    baselineName: "keyword-only search",
    unit: "percent",
    datasetSize: set.queries.length,
    method:
      "Each query searches its own project's segments; a hit is a gold segment in the top five. Hybrid is the local embedder fused with keywords.",
  };
}

type EstimateSet = {
  cases: { name: string; matches: [number, number | null][]; gold: string }[];
};

export function measureEstimate(set: EstimateSet): V2Metric {
  let right = 0;
  for (const c of set.cases) {
    const out = estimateEffort(
      c.matches.map(([similarity, hours], i) => ({
        id: `p${i}`,
        title: `P${i}`,
        similarity,
        hours,
      })),
    );
    const sound =
      out.kind === c.gold &&
      (out.kind === "estimate"
        ? out.basis.length >= 3
        : out.reason === NO_ESTIMATE);
    if (sound) right++;
  }
  return {
    id: "V11",
    name: "Estimate honesty",
    improvement: "memory",
    status: "measured",
    value: pct(right, set.cases.length),
    unit: "percent",
    datasetSize: set.cases.length,
    method:
      "Synthetic histories: the answer must be 'no estimate' when fewer than 3 similar projects have recorded hours, and an estimate with at least 3 listed otherwise.",
  };
}

type ProposalSet = {
  cases: {
    projectTitle: string;
    items: { id: string; slot: string; summary: string }[];
    notCovered: string[];
    standardTerms: string[];
  }[];
};

/** Every statement in the template draft traces to a confirmed item, a not-covered slot or a standard term. */
export async function measureProposal(set: ProposalSet): Promise<V2Metric> {
  let traced = 0;
  let total = 0;
  for (const c of set.cases) {
    const d = await draftProposal(
      { ...c, estimate: { kind: "none", reason: NO_ESTIMATE } },
      null,
    );
    const byId = new Map(c.items.map((i) => [i.id, i]));
    const deadline = c.items.find((i) => i.slot === "deadline")?.summary;
    const statements: boolean[] = [
      ...d.phases.flatMap((p) => p.itemIds.map((id) => byId.has(id))),
      ...d.notIncluded.map((s) => c.notCovered.includes(s)),
      ...d.terms.map((t) => c.standardTerms.includes(t)),
      d.timeline === (deadline ?? "No deadline has been confirmed."),
    ];
    // the confirmed items must all appear, each once
    const placed = d.phases.flatMap((p) => p.itemIds);
    statements.push(
      placed.length === c.items.length &&
        new Set(placed).size === placed.length,
    );
    total += statements.length;
    traced += statements.filter(Boolean).length;
  }
  return {
    id: "V10",
    name: "Proposal grounding (template path)",
    improvement: "memory",
    status: "measured",
    value: pct(traced, total),
    unit: "percent",
    datasetSize: set.cases.length,
    method:
      "Statements in the drafts made without a model that trace to a confirmed item, a not-covered slot or a standard term. The model-written paragraph is not covered.",
    note: "The drafts made with a model were not measured.",
  };
}

export const NOT_MEASURED: V2Metric[] = [
  ["V1", "Reconciliation accuracy", "foundation"],
  ["V2", "Contradiction detection recall", "foundation"],
  ["V3", "Speaker-rule catch rate", "foundation"],
  ["V4", "Live radar slot accuracy", "live call"],
  ["V5", "Speech-to-radar latency", "live call"],
  ["V6", "Assent precision", "live call"],
  ["V12", "Pipeline reliability", "foundation"],
].map(([id, name, improvement]) => ({
  id: id!,
  name: name!,
  improvement: improvement as V2Metric["improvement"],
  status: "not_measured" as const,
  unit: "percent" as const,
  method:
    "Needs recorded model replies or call recordings, which have not been made.",
}));
