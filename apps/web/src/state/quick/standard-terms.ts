import { config } from "@briefready/config";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const KEY = "briefready.standard-terms.v1";
const { maxStandardTerms, maxStandardTermLength } = config.app.input;

const clean = (terms: unknown[]) =>
  terms
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.trim().slice(0, maxStandardTermLength))
    .filter(Boolean)
    .slice(0, maxStandardTerms);

/** Returns null when browser storage cannot be used, so the feature can hide itself. */
export function loadTerms(storage?: Storage): string[] | null {
  try {
    const raw = (storage ?? window.localStorage).getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? clean(parsed) : [];
  } catch {
    return null;
  }
}

export function saveTerms(terms: string[], storage?: Storage): boolean {
  try {
    (storage ?? window.localStorage).setItem(KEY, JSON.stringify(clean(terms)));
    return true;
  } catch {
    return false;
  }
}
