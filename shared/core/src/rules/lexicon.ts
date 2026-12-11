import { config } from "@briefready/config";
import type { LexiconEntry } from "@briefready/contracts";
import { escapeRegex, wholeWord, withoutOverlaps, type Match } from "./matches";

export type LexiconMatch = Match & { entry: LexiconEntry };

const PATTERNS = config.lexicon.map((entry) => ({
  entry,
  pattern: wholeWord(escapeRegex(entry.term)),
}));

export function matchLexicon(normalised: string): LexiconMatch[] {
  const matches = PATTERNS.flatMap(({ entry, pattern }) =>
    [...normalised.matchAll(pattern)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      entry,
    })),
  );
  return withoutOverlaps(matches);
}
