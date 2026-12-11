import { config } from "@briefready/config";
import type { DateKind } from "@briefready/contracts";
import { anyOf, wholeWord, withoutOverlaps, type Match } from "./matches";

export type DateMatch = Match & { kind: DateKind };

const { months, weekdays, relativePhrases, partialQualifiers, festivals } =
  config.datePatterns;
const MONTH = `(?:${anyOf(months)})`;
const DAY = "(?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?";
const YEAR = "(?:,? (?:19|20)\\d{2})";
const COUNT = "(?:\\d+|a|an|one|two|three|four|five|six|couple of|few)";
// "may" and "march" are also verbs, so on their own they need a preposition.
const PLAIN_MONTH = `(?:${anyOf(months.filter((m) => !["may", "march", "mar"].includes(m)))})`;
const PREPOSITION = "(?:by|in|before|after|until|till|from|during)";

const WORD_PATTERNS: [DateKind, string][] = [
  ["explicit", `${DAY} (?:of )?${MONTH}${YEAR}?`],
  ["explicit", `${MONTH} ${DAY}${YEAR}?`],
  ["explicit", "(?:19|20)\\d{2}-(?:0?[1-9]|1[0-2])-(?:3[01]|[12]\\d|0?[1-9])"],
  ["partial", `(?:${anyOf(partialQualifiers)})[ -](?:the )?${MONTH}${YEAR}?`],
  [
    "partial",
    `(?:${anyOf(partialQualifiers)})[ -](?:${PREPOSITION} )?${MONTH}`,
  ],
  ["partial", `(?:${PREPOSITION} )?${PLAIN_MONTH}${YEAR}?`],
  ["partial", `${PREPOSITION} ${MONTH}${YEAR}?`],
  ["partial", "(?:by|before|on) the (?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)"],
  ["relative", anyOf(relativePhrases)],
  ["relative", `(?:in|within) ${COUNT} (?:days?|weeks?|months?)`],
  ["relative", `(?:by|before|this|next) (?:${anyOf(weekdays)})`],
  [
    "festival",
    `(?:(?:before|by|for|during|around|after) )?(?:${anyOf(festivals)})`,
  ],
];
const COMPILED = WORD_PATTERNS.map(([kind, p]) => ({
  kind,
  pattern: wholeWord(p),
}));

// day/month with an optional year; not part of a longer chain of numbers
const NUMERIC =
  /(?<![\p{L}\p{N}₹$]|\d[/.-])(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![\p{L}\p{N}]|[/.-]\d)/gu;
const UNIT_AFTER =
  /^ ?(?:%|of\b|lakhs?\b|lac\b|crores?\b|k\b|x\b|mb\b|gb\b|inch|cm\b|mm\b|stars?\b)/;

function numericDates(text: string): DateMatch[] {
  return [...text.matchAll(NUMERIC)].flatMap((m) => {
    const [all, first, separator, second, year] = m;
    const a = Number(first);
    const b = Number(second);
    const before = text.slice(0, m.index);
    const rejected =
      all === "24/7" ||
      a < 1 ||
      b < 1 ||
      a > 31 ||
      b > 31 ||
      (a > 12 && b > 12) ||
      UNIT_AFTER.test(text.slice(m.index + all.length)) ||
      // "2-3" is usually a range, so a dash needs a year or a date word before it
      (separator === "-" &&
        !year &&
        !/(?:by|on|before|until|till|date:?) $/.test(before));
    if (rejected) return [];
    const kind: DateKind = a > 12 || b > 12 ? "explicit" : "ambiguous_numeric";
    return [{ start: m.index, end: m.index + all.length, kind }];
  });
}

export function matchDates(normalised: string): DateMatch[] {
  const words = COMPILED.flatMap(({ kind, pattern }) =>
    [...normalised.matchAll(pattern)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      kind,
    })),
  );
  return withoutOverlaps([...words, ...numericDates(normalised)]);
}
