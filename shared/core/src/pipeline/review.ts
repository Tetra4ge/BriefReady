import type { ModelOutput } from "@briefready/contracts";
import { findTensions } from "@briefready/core/gaps/consistency";
import { fillGaps } from "@briefready/core/gaps/gap-engine";
import { runGuard } from "@briefready/core/guard/runner";
import { runRules } from "@briefready/core/rules";
import { prepareText } from "@briefready/core/text";

/** Everything deterministic that happens to a model proposal: guard, gaps, tensions. */
export function reviewRequest(input: string, output: ModelOutput) {
  const text = prepareText(input);
  const { ruleHits, typeHints } = runRules(text);
  const filled = fillGaps(
    text,
    runGuard(text, output, ruleHits, typeHints),
    ruleHits,
  );
  const { tensions, questions } = findTensions(
    text,
    filled.items,
    ruleHits,
    filled.dismissed,
  );
  return { text, ruleHits, ...filled, tensions, tensionQuestions: questions };
}
