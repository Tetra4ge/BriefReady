import type { Sentence } from "@briefready/contracts";

const ABBREVIATIONS = new Set(
  "e.g. i.e. etc. mr. mrs. ms. dr. approx. vs. rs. no. st. prof. inc. ltd. co.".split(
    " ",
  ),
);
const BULLET = /^[ \t]*(?:[-*•‣◦]|\d{1,2}[.)])[ \t]+/;
const ENDING = /[.?!…।]+["'”’)\]]*(?=\s|$)/g;

export function indexSentences(original: string): Sentence[] {
  const sentences: Sentence[] = [];
  const add = (start: number, end: number) => {
    const raw = original.slice(start, end);
    const text = raw.trim();
    if (!text) return;
    const from = start + (raw.length - raw.trimStart().length);
    sentences.push({
      id: sentences.length + 1,
      start: from,
      end: from + text.length,
      text,
    });
  };

  let lineStart = 0;
  for (const line of original.split("\n")) {
    const body = lineStart + (BULLET.exec(line)?.[0].length ?? 0);
    const lineEnd = lineStart + line.length;
    let start = body;
    for (const match of original.slice(body, lineEnd).matchAll(ENDING)) {
      const end = body + match.index + match[0].length;
      const lastWord = /\S+$/.exec(original.slice(start, end))?.[0] ?? "";
      if (ABBREVIATIONS.has(lastWord.toLowerCase().replace(/^[("']+/, "")))
        continue;
      add(start, end);
      start = end;
    }
    add(start, lineEnd);
    lineStart = lineEnd + 1;
  }
  return sentences;
}
