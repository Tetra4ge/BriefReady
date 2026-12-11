import { readdirSync, readFileSync } from "node:fs";
import { fixturePath } from "@briefready/testing";
import { ModelOutput } from "@briefready/contracts";
import { reviewRequest } from "@briefready/core/pipeline/review";

const DIR = fixturePath("model-outputs/planted");
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

/** M2: the guard's outcome for each planted fixture against the expected one. */
export function plantedResults() {
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((name) => {
      const { text, output } = read(`${DIR}/${name}`);
      const expected = read(fixturePath(`expected/${name}`));
      const review = reviewRequest(text, ModelOutput.parse(output));
      const reported = review.report.entries.some(
        (e) => e.rule === expected.rule && e.action === expected.action,
      );
      const survived = review.items.some(
        (i) => i.slot === expected.slot && i.label === "confirmed",
      );
      return { name, caught: reported && !survived };
    });
}
