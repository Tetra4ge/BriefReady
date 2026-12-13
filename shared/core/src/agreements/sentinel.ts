import type { ChangeKind } from "@briefready/contracts/v2";
import { unsupportedClaim } from "../guard/claims";

export type SignedField = { label: string; value: string };

const NEGATION =
  /\b(don'?t need|do not need|no longer|not needed|not required|drop|remove|cancel|scrap|get rid of|without)\b/i;
const CHANGE =
  /\b(actually|instead|rather|change|switch|make it|move (?:it )?to|update (?:it )?to|now want)\b/i;
const ADDITION =
  /\b(also|add|as well|another|plus|one more|in addition|include)\b/i;

/** Words that carry no scope of their own, including the wording the checks above look for. */
const IGNORED = new Set(
  `a an the and or of to is are be can we our us you your it its this that these those please would like want need let lets
  any more also add as well too just so yes no not right correct agreed confirming confirm sure ok okay for on in at with from by
  do does dont doesnt have has make made works work hmm me think actually instead rather change switch move update drop remove
  cancel scrap without longer include plus another one site`
    .split(/\s+/)
    .filter(Boolean),
);

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/g, "")
    .match(/[\p{L}]+/gu) ?? [];

/** "pages" and "page", "ordering" and "order" count as the same word. */
const stem = (word: string) =>
  word.replace(/(ing|ed|es|s)$/, "").replace(/e$/, "");

const content = (text: string) =>
  words(text)
    .filter((w) => w.length >= 3 && !IGNORED.has(w))
    .map(stem);

const figures = (text: string) =>
  new Set(text.replace(/(?<=\d),(?=\d)/g, "").match(/\d+(?:\.\d+)?/g) ?? []);

/**
 * The code half of the sentinel: what the client's words do to the signed value,
 * judged only from the words and numbers. `null` means the wording does not settle it.
 */
export function classifyByCode(
  text: string,
  signed: SignedField,
): ChangeKind | null {
  const signedText = `${signed.label} ${signed.value}`;
  const signedWords = new Set(content(signedText));
  const signedFigures = figures(signedText);
  const mine = content(text);
  const myFigures = figures(text);
  const newFigure = [...myFigures].some((f) => !signedFigures.has(f));
  const newWord = mine.some((w) => !signedWords.has(w));
  const touchesSigned = mine.some((w) => signedWords.has(w));

  if (NEGATION.test(text) && touchesSigned) return "removal";
  if (CHANGE.test(text) && (newFigure || newWord)) return "change";
  if (
    !NEGATION.test(text) &&
    !CHANGE.test(text) &&
    !ADDITION.test(text) &&
    !newFigure &&
    !newWord &&
    (mine.length > 0 || myFigures.size > 0)
  ) {
    return "clarification";
  }
  if (ADDITION.test(text) && newWord) return "addition";
  return null;
}

/**
 * A change request is raised only when the model and the code agree. A repeat of
 * what was signed is never one, and a disagreement becomes a question instead.
 */
export function decideChange(
  modelKind: ChangeKind,
  codeKind: ChangeKind | null,
): "raise" | "clarification" | "ask" {
  if (codeKind === "clarification") return "clarification";
  if (codeKind === null || modelKind !== codeKind) return "ask";
  return "raise";
}

/** The impact note may only use numbers and dates found in the snapshot or the client's words. */
export const checkImpactNote = (
  note: string,
  signedText: string,
  clientWords: string,
) => unsupportedClaim(note, `${signedText} ${clientWords}`) ?? null;
