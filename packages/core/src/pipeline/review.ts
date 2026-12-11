import type { ModelOutput } from "@/lib/contracts";
import { findTensions } from "@/lib/gaps/consistency";
import { fillGaps } from "@/lib/gaps/gap-engine";
import { runGuard } from "@/lib/guard/runner";
import { runRules } from "@/lib/rules";
import { prepareText } from "@/lib/text";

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
