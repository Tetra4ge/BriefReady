import { locateQuote } from "@briefready/core/guard/quote-matcher";
import type { PreparedText } from "@briefready/core/text";

const share = (part: number, whole: number) => (whole ? part / whole : null);

export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

type Pairs = { gold: string[]; system: string[] }[];

/** M4: Missing-decision recall and precision, pooled over requests. */
export function missingScores(requests: Pairs) {
  let hit = 0;
  let gold = 0;
  let system = 0;
  for (const r of requests) {
    hit += r.system.filter((s) => r.gold.includes(s)).length;
    gold += r.gold.length;
    system += r.system.length;
  }
  return { recall: share(hit, gold), precision: share(hit, system) };
}

/** M5: a gold vague term is found when a system term contains it or is contained in it. */
export function vagueScores(requests: Pairs) {
  let hit = 0;
  let gold = 0;
  let system = 0;
  for (const r of requests) {
    const free = r.system.map((t) => t.toLowerCase());
    for (const term of r.gold.map((t) => t.toLowerCase())) {
      const at = free.findIndex((s) => s.includes(term) || term.includes(s));
      if (at < 0) continue;
      free.splice(at, 1);
      hit++;
    }
    gold += r.gold.length;
    system += r.system.length;
  }
  return { recall: share(hit, gold), precision: share(hit, system) };
}

/** M6a */
export const linkedShare = (questions: { linked: boolean }[]) =>
  share(questions.filter((q) => q.linked).length, questions.length);

/** M6b */
export function criticalCoverage(
  requests: { gaps: string[]; asked: string[] }[],
) {
  let covered = 0;
  let total = 0;
  for (const r of requests) {
    covered += r.gaps.filter((g) => r.asked.includes(g)).length;
    total += r.gaps.length;
  }
  return share(covered, total);
}

/** The formatting differences a model introduces when it copies a quote. */
export function perturbations(quote: string) {
  const variants = [
    quote.replace(/'/g, "’").replace(/"/g, "“"),
    quote.replace(/[’‘]/g, "'").replace(/[“”]/g, '"'),
    quote.replace(/ /g, "  "),
    quote.toUpperCase(),
    quote.toLowerCase(),
    `"${quote}."`,
  ];
  return [...new Set(variants)].filter((v) => v !== quote);
}

/** Quotes a labeller could have picked: the first words of each sentence. */
const goldStyleQuotes = (text: PreparedText) =>
  text.sentences
    .map((s) => ({
      quote: s.text
        .split(/\s+/)
        .slice(0, 8)
        .join(" ")
        .replace(/[.?!,]+$/, ""),
      sentenceId: s.id,
    }))
    .filter((q) => q.quote.length >= 8);

/** M3: share of perturbed genuine quotes that are still located. */
export function repairRate(texts: PreparedText[], mode: "full" | "exact_only") {
  let found = 0;
  let total = 0;
  for (const text of texts)
    for (const { quote, sentenceId } of goldStyleQuotes(text))
      for (const variant of perturbations(quote)) {
        total++;
        const ok =
          mode === "full"
            ? locateQuote(text, variant, sentenceId).found
            : text.original.includes(variant);
        if (ok) found++;
      }
  return share(found, total);
}

/** M1: a field is unsupported unless both reviewers marked it supported. Blank rows are skipped. */
export function unsupportedRate(verdicts: [string, string][]) {
  const done = verdicts.filter(([a, b]) => a && b);
  const bad = done.filter(([a, b]) => a !== "supported" || b !== "supported");
  return share(bad.length, done.length);
}

/** Percentage agreement and Cohen's kappa for two labellers over the same items. */
export function agreement(a: string[], b: string[]) {
  if (!a.length || a.length !== b.length) return null;
  const n = a.length;
  const percent = a.filter((x, i) => x === b[i]).length / n;
  const expected = [...new Set([...a, ...b])].reduce(
    (sum, k) =>
      sum +
      (a.filter((x) => x === k).length / n) *
        (b.filter((x) => x === k).length / n),
    0,
  );
  return {
    percent,
    kappa: expected === 1 ? 1 : (percent - expected) / (1 - expected),
  };
}
