import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { analyze } from "@/lib/pipeline/analyze";

const words = (s: string) => s.trim().split(/\s+/).length;

describe("microcopy rules", () => {
  it("keeps every reason within 15 words and every question within 25", async () => {
    for (const example of [...config.examples, { text: config.demo.text }]) {
      const r = await analyze({ text: example.text }, { provider: null });
      for (const item of r.items)
        expect(words(item.reason), item.reason).toBeLessThanOrEqual(15);
      for (const q of r.questions)
        expect(words(q.text), q.text).toBeLessThanOrEqual(25);
    }
  });
  it("has no exclamation marks or AI-powered claims on screen", () => {
    const files = [
      "src/components",
      "src/app",
      "src/app/trust",
      "src/app/how-it-works",
    ].flatMap((dir) =>
      readdirSync(dir)
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => `${dir}/${f}`),
    );
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/AI-powered|magic/i);
      // an exclamation mark that ends a sentence, not the code operator
      expect(source, file).not.toMatch(/[a-z]!(?:["<]| [A-Z])/);
    }
  });
});
