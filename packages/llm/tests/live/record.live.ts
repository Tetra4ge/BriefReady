// Calls the real model. Run with `npm run record`; never part of CI.
import { mkdirSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { config } from "@/config";
import { createGroqProvider } from "@/lib/llm/groq";
import { parseModelOutput } from "@/lib/llm/parse";
import { buildPrompt } from "@/lib/llm/prompt";
import { resolveChecklist } from "@/lib/checklists";
import { runRules } from "@/lib/rules";
import { prepareText } from "@/lib/text";

it("records a reply for every example", { timeout: 600_000 }, async () => {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // the variables may already be set
  }
  const provider = createGroqProvider(process.env);
  if (!provider) throw new Error("Set GROQ_API_KEY in .env.local first");

  mkdirSync("src/config/recorded", { recursive: true });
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
      `src/config/recorded/${example.id}.json`,
      JSON.stringify(parsed.output, null, 2) + "\n",
    );
    ids.push(example.id);
  }

  const name = (id: string) =>
    id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
  writeFileSync(
    "src/config/recorded/index.ts",
    [
      'import type { ModelOutput } from "@/lib/contracts";',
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
