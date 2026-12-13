import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Names of environment variables read in source text. */
export function usedVariables(text) {
  const found = new Set();
  for (const m of text.matchAll(
    /(?:process\.env(?:\.|\[\s*["'])|env\[\s*["']|need\(\s*["'])([A-Z][A-Z0-9_]{2,})/g,
  ))
    found.add(m[1]);
  return found;
}

/** Variables the code reads that no example file documents. */
export function undocumented(used, documented, ignore = ["NODE_ENV", "CI"]) {
  return [...used]
    .filter((v) => !documented.has(v) && !ignore.includes(v))
    .sort();
}

const PATTERNS = [
  ["Groq API key", /\bgsk_[A-Za-z0-9]{20,}\b/],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{16,}\b/],
  ["private key block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  [
    "service role token",
    /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  ],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
];

/** Secrets found in a text, by name. Documented placeholders (with "test", "example" or "xxx") are skipped. */
export function findSecrets(text) {
  return PATTERNS.flatMap(([name, pattern]) => {
    const hit = pattern.exec(text);
    return hit && !/test|example|xxx|placeholder|dummy/i.test(hit[0])
      ? [name]
      : [];
  });
}

export function trackedFiles() {
  return execFileSync("git", ["ls-files"], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .split("\n")
    .filter(
      (f) =>
        f &&
        !/(package-lock\.json|\.png|\.jpe?g|\.ico|\.woff2?|\.pdf|\.svg)$/.test(
          f,
        ),
    );
}

export const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
