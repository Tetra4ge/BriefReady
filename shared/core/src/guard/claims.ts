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
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  dozen: 12,
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  crore: 10000000,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20,
  thirtieth: 30,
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

const SCALE_WORDS: Record<string, number> = {
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  crore: 10000000,
};

/** Every way a number in the text may be read: as written, and with its size suffix or spoken scale. */
function numbersIn(text: string) {
  const matches = [...text.matchAll(NUMBER)];
  const out: { token: string; raw: number; value: number }[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!;
    const [token, digits, suffix, word] = m;
    const raw = word ? NUMBER_WORDS[word]! : Number(digits!.replace(/,/g, ""));
    let value = suffix ? raw * multipliers[suffix]! : raw;

    // Combine compound spoken numbers: e.g. "twenty five" -> 25, "fifty thousand" -> 50000
    if (word && i + 1 < matches.length) {
      const next = matches[i + 1]!;
      const between = text.slice(m.index! + token.length, next.index!);
      const nextWord = next[3];
      if (/^[\s-]+$/.test(between) && nextWord) {
        const nextVal = NUMBER_WORDS[nextWord]!;
        if (raw >= 20 && raw < 100 && nextVal > 0 && nextVal < 10) {
          const combined = raw + nextVal;
          out.push({
            token: `${token.trim()} ${nextWord}`,
            raw: combined,
            value: combined,
          });
          i++;
          // Check for trailing scale like "twenty five thousand"
          if (i + 1 < matches.length) {
            const after = matches[i + 1]!;
            const gap = text.slice(next.index! + next[0].length, after.index!);
            const scaleWord = after[3];
            if (/^\s+$/.test(gap) && scaleWord && SCALE_WORDS[scaleWord]) {
              out.push({
                token: `${token.trim()} ${nextWord} ${scaleWord}`,
                raw: combined,
                value: combined * SCALE_WORDS[scaleWord]!,
              });
              i++;
            }
          }
          continue;
        }
        if (SCALE_WORDS[nextWord]) {
          value = raw * SCALE_WORDS[nextWord]!;
          out.push({ token: `${token.trim()} ${nextWord}`, raw, value });
          i++;
          continue;
        }
      }
    }
    out.push({ token: token.trim(), raw, value });
  }
  return out;
}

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

/** Normalised claim tokens (numbers, dates, technologies, links) for R3/R4/R5 comparison. */
export function claimTokens(text: string): string[] {
  const norm = normalise(text).normalised;
  const tokens = new Set<string>();
  for (const n of numbersIn(norm)) tokens.add(String(n.value));
  for (const tech of config.app.technologies) {
    if (hasWord(norm, tech.toLowerCase())) tokens.add(tech.toLowerCase());
  }
  for (const link of norm.match(LINK) ?? []) {
    tokens.add(link.replace(/[.,]+$/, ""));
  }
  for (const date of matchDates(norm)) {
    const words = norm.slice(date.start, date.end).match(/\p{L}+/gu) ?? [];
    for (const w of words) {
      if (!["by", "before", "in", "on", "the", "of"].includes(w)) {
        tokens.add(w);
      }
    }
  }
  return [...tokens].sort();
}
