import { config } from "@briefready/config";
import type { ProjectType, TypeHint } from "@briefready/contracts";
import { escapeRegex, wholeWord, withoutOverlaps } from "./matches";

const PATTERNS = config.typeKeywords.flatMap(({ type, keywords }) =>
  keywords.map((keyword) => ({
    type,
    keyword,
    pattern: wholeWord(`${escapeRegex(keyword)}s?`),
  })),
);

export function detectProjectTypes(normalised: string): TypeHint[] {
  // "web app" means software, never mobile
  const webApps = [
    ...normalised.matchAll(wholeWord("web (?:app|application)s?")),
  ].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    type: "software_automation" as ProjectType,
    keyword: "web app",
  }));
  const keywords = PATTERNS.flatMap(({ type, keyword, pattern }) =>
    [...normalised.matchAll(pattern)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      type,
      keyword,
    })),
  );

  const hints = new Map<ProjectType, string[]>();
  for (const m of withoutOverlaps([...webApps, ...keywords])) {
    hints.set(m.type, [...(hints.get(m.type) ?? []), m.keyword]);
  }

  // "site" alone is weak: ignore it when another type is clearly present
  const website = hints.get("website");
  const strongOther = [...hints].some(
    ([type, k]) => type !== "website" && k.length >= 2,
  );
  if (website?.every((k) => k === "site") && strongOther)
    hints.delete("website");

  return [...hints]
    .map(([type, matchedKeywords]) => ({
      type,
      score: matchedKeywords.length,
      matchedKeywords,
    }))
    .sort((a, b) => b.score - a.score);
}
