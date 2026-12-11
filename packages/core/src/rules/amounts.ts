import { config } from "@briefready/config";
import { normalise, toOriginalSpan } from "@briefready/core/text";
import { anyOf, escapeRegex, type Match } from "./matches";

export type AmountMatch = Match & {
  kind: "explicit" | "range";
  /** Numeric value used only for comparisons; the upper end of a range. */
  value: number;
  currency?: "INR" | "USD";
};

const { currencies, multipliers, budgetWords, budgetWindow, approximators } =
  config.amountPatterns;
const CURRENCY = `(?:${Object.values(currencies)
  .flat()
  .sort((a, b) => b.length - a.length)
  .map(escapeRegex)
  .join("|")})`;
const SUFFIX = `(?:${anyOf(Object.keys(multipliers))})(?![\\p{L}\\p{N}])`;
const NUMBER = "\\d+(?:,\\d{2,3})*(?:\\.\\d+)?";
const money = (n: string) =>
  `(?:(?<c${n}>(?<![\\p{L}])${CURRENCY}) ?)?(?<![\\p{N}.,])(?<n${n}>${NUMBER})(?: ?(?<s${n}>${SUFFIX}))?(?: ?(?<t${n}>(?:rupees|inr|usd)(?![\\p{L}])))?`;

const AMOUNT = new RegExp(
  `(?<![\\p{L}])(?:(?<between>between )|(?<approx>${anyOf(approximators)})\\.? )?` +
    `${money("1")}(?:(?: ?- ?| to |(?<and> and ))${money("2")})?(?![\\p{N}])`,
  "gu",
);

const currencyOf = (marker?: string) =>
  marker === undefined
    ? undefined
    : currencies["USD"]?.includes(marker)
      ? "USD"
      : "INR";

function nearBudgetWord(text: string, start: number, end: number): boolean {
  const words = (s: string) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // stay inside the sentence
  const before = words(
    text
      .slice(0, start)
      .split(/[.?!\n] /)
      .at(-1) ?? "",
  ).slice(-budgetWindow);
  const after = words(text.slice(end).split(/[.?!\n](?: |$)/)[0] ?? "").slice(
    0,
    budgetWindow,
  );
  return [...before, ...after].some((w) => budgetWords.includes(w));
}

/** Amounts in already-normalised text. */
export function matchAmounts(normalised: string): AmountMatch[] {
  return [...normalised.matchAll(AMOUNT)].flatMap((m) => {
    const g = m.groups as Record<string, string | undefined>;
    // "and" only joins two amounts after "between"
    const second = g["and"] && !g["between"] ? undefined : g["n2"];
    const isRange = second !== undefined;
    const start = m.index;
    let end = m.index + m[0].length;
    if (g["and"] && !g["between"]) end = m.index + m[0].indexOf(g["and"]);

    const currency = currencyOf(g["c1"] ?? g["t1"] ?? g["c2"] ?? g["t2"]);
    const suffix = (second && g["s2"]) || g["s1"];
    const strongSuffix = suffix !== undefined && suffix !== "k";
    const approximated = g["approx"] !== undefined;
    const near = nearBudgetWord(normalised, start, end);
    const qualifies =
      currency !== undefined ||
      strongSuffix ||
      near ||
      (suffix === "k" && (isRange || approximated));
    if (!qualifies) return [];

    const number = (second ?? g["n1"])!;
    const value =
      Number(number.replace(/,/g, "")) * (suffix ? multipliers[suffix]! : 1);
    return [
      {
        start,
        end,
        kind:
          isRange || approximated ? ("range" as const) : ("explicit" as const),
        value,
        ...(currency && { currency }),
      },
    ];
  });
}

/** Amounts in any text, with positions in that text. */
export function amountsIn(input: string): AmountMatch[] {
  const text = normalise(input);
  return matchAmounts(text.normalised).map((a) => ({
    ...a,
    ...toOriginalSpan(text, a.start, a.end),
  }));
}
