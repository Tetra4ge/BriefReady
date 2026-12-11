import { ModelOutput } from "@briefready/contracts";

export type Parsed =
  { ok: true; output: ModelOutput } | { ok: false; problem: string };

/** Cuts at the last whole word and marks the cut. */
function shorten(text: string, limit: number) {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

export function parseModelOutput(raw: string): Parsed {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, problem: "The reply is not valid JSON" };
  }
  const result = ModelOutput.safeParse(json);
  if (!result.success) {
    const [issue] = result.error.issues;
    return {
      ok: false,
      problem: `${issue?.path.join(".")}: ${issue?.message}`,
    };
  }
  const items = result.data.items.map((i) => ({
    ...i,
    summary: shorten(i.summary, 140),
    reason: shorten(i.reason, 100),
  }));
  return { ok: true, output: { ...result.data, items } };
}
