// Calls the real model. Run with `npm run record`; never part of CI.
import { mkdirSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { config } from "@briefready/config";
import { createGroqProvider } from "@briefready/llm";
import { parseModelOutput } from "@briefready/core/model/parse";
import { buildPrompt } from "@briefready/core/model/prompt";
import { resolveChecklist } from "@briefready/core/checklists";
import { runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";

it("records a reply for every example", { timeout: 600_000 }, async () => {
  try {
    process.loadEnvFile("../../frontend/web/.env.local");
  } catch {
    // the variables may already be set
  }
  const provider = createGroqProvider(process.env);
  if (!provider)
    throw new Error("Set GROQ_API_KEY in frontend/web/.env.local first");

  mkdirSync("../../shared/config/src/recorded", { recursive: true });
  const ids: string[] = [];
  for (const [i, example] of config.examples.entries()) {
    // the free tier allows about 8,000 tokens a minute
    if (i) await new Promise((done) => setTimeout(done, 45_000));
    const text = prepareText(example.text);
    const { ruleHits, typeHints } = runRules(text);
    const prompt = buildPrompt(
      text,
      ruleHits,
      resolveChecklist(typeHints.map((t) => t.type)),
    );
    const parsed = parseModelOutput(
      await provider.generate(prompt, AbortSignal.timeout(30_000)),
    );
    if (!parsed.ok) throw new Error(`${example.id}: ${parsed.problem}`);
    writeFileSync(
      `../config/src/recorded/${example.id}.json`,
      JSON.stringify(parsed.output, null, 2) + "\n",
    );
    ids.push(example.id);
  }

  const name = (id: string) =>
    id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
  writeFileSync(
    "../../shared/config/src/recorded/index.ts",
    [
      'import type { ModelOutput } from "@briefready/contracts";',
      ...ids.map((id) => `import ${name(id)} from "./${id}.json";`),
      "",
      `/** Recorded from ${provider.name}, prompt ${config.app.promptVersion}. Written by \`npm run record\`. */`,
      "export const recorded: Record<string, ModelOutput> = {",
      ...ids.map((id) => `  "${id}": ${name(id)} as ModelOutput,`),
      "};",
      "",
    ].join("\n"),
  );
});
