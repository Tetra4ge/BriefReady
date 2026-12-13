// CI checks: no secrets in tracked files, and every environment variable the code reads is documented.
import {
  findSecrets,
  read,
  trackedFiles,
  undocumented,
  usedVariables,
} from "./lib/checks.mjs";

const files = trackedFiles();
let failed = false;

for (const file of files) {
  if (file.startsWith("eval/results")) continue;
  const found = findSecrets(read(file));
  if (found.length) {
    console.error(`SECRET? ${file}: ${found.join(", ")}`);
    failed = true;
  }
}

const used = new Set();
for (const file of files)
  if (
    /^(backend|frontend|shared|tooling|eval)\/.*\/src\/.*\.(ts|tsx|mjs)$/.test(
      file,
    ) ||
    /^(backend|frontend)\/[^/]+\/src\//.test(file)
  )
    for (const v of usedVariables(read(file))) used.add(v);
const documented = new Set(
  ["backend/.env.example", "frontend/web/.env.example"].flatMap((f) =>
    [...read(f).matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]),
  ),
);
const missing = undocumented(used, documented);
if (missing.length) {
  console.error(`Not in any .env.example: ${missing.join(", ")}`);
  failed = true;
}
if (failed) process.exit(1);
console.info(
  `checked ${files.length} files: no secrets, ${used.size} variables documented`,
);
