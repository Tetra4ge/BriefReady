import { config } from "@briefready/config";
import { matchDates } from "@briefready/core/rules";
import { escapeRegex, wholeWord } from "@briefready/core/rules/matches";
import { normalise } from "@briefready/core/text";

const NUMBER_WORDS: Record<string, number> = Object.fromEntries(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty"
    .split(" ")
    .map((word, value) => [word, value]),
);
Object.assign(NUMBER_WORDS, {
  dozen: 12,
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  crore: 10000000,
});

const { multipliers, currencies } = config.amountPatterns;
const NUMBER = new RegExp(
  `(\\d+(?:,\\d{2,3})*(?:\\.\\d+)?)(?: ?(${Object.keys(multipliers).join("|")})(?![\\p{L}]))?|(?<![\\p{L}])(${Object.keys(NUMBER_WORDS).join("|")})(?![\\p{L}])`,
  "gu",
);
const LINK =
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/\S+|\b[\p{L}\p{N}-]+\.(?:com|in|org|net|io|co|app|shop)\b/gu;
const USD = new RegExp(
  `(?<![\\p{L}])(?:${currencies["USD"]!.map(escapeRegex).join("|")})`,
  "u",
);
const INR = new RegExp(
  `(?<![\\p{L}])(?:${currencies["INR"]!.map(escapeRegex).join("|")})(?![\\p{L}])`,
  "u",
);
const STOP_WORDS = new Set([
  ...config.app.claimStopWords,
  ...config.slots.flatMap((s) => s.name.toLowerCase().split(" ")),
]);

/** Every way a number in the text may be read: as written, and with its size suffix. */
const numbersIn = (text: string) =>
  [...text.matchAll(NUMBER)].map(([token, digits, suffix, word]) => {
    const raw = word ? NUMBER_WORDS[word]! : Number(digits!.replace(/,/g, ""));
    return {
      token: token.trim(),
      raw,
      value: suffix ? raw * multipliers[suffix]! : raw,
    };
  });

const hasWord = (text: string, word: string) =>
  wholeWord(escapeRegex(word)).test(text);

/** Rule G2: the first detail in the summary that the evidence sentence does not state. */
export function unsupportedClaim(
  summary: string,
  sentence: string,
): string | undefined {
  const claim = normalise(summary).normalised;
  const support = normalise(sentence).normalised;

  const technology = config.app.technologies.find((name) => {
    const lower = name.toLowerCase();
    return hasWord(claim, lower) && !hasWord(support, lower);
  });
  if (technology) return technology;

  const link = claim
    .match(LINK)
    ?.find((l) => !support.includes(l.replace(/[.,]+$/, "")));
  if (link) return link;

  if (USD.test(claim) && !USD.test(support)) return "$";
  if (INR.test(claim) && USD.test(support)) return "₹";

  const stated = new Set(numbersIn(support).flatMap((n) => [n.raw, n.value]));
  const number = numbersIn(claim).find((n) => !stated.has(n.value));
  if (number) return number.token;

  for (const date of matchDates(claim)) {
    const words = claim.slice(date.start, date.end).match(/\p{L}+/gu) ?? [];
    const missing = words.find(
      (w) =>
        !["by", "before", "in", "on", "the", "of"].includes(w) &&
        !hasWord(support, w),
    );
    if (missing) return claim.slice(date.start, date.end);
  }

  // capitalised words after the first one are treated as proper names
  const names = summary.trim().split(/\s+/).slice(1);
  for (const raw of names) {
    const name = raw
      .replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, "")
      .replace(/['’]s$/, "");
    if (name.length < 2 || !/^\p{Lu}/u.test(name)) continue;
    const lower = normalise(name).normalised;
    if (!STOP_WORDS.has(lower) && !hasWord(support, lower)) return name;
  }
  return undefined;
}
