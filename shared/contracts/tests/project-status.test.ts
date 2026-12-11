import { describe, expect, it } from "vitest";
import { canTransition, ProjectStatus } from "../src/v2";

describe("project state machine (data-model-v2.md section 4)", () => {
  const table = [
    ["discovery", "awaiting_client", "system"],
    ["awaiting_client", "discovery", "system"],
    ["discovery", "ready", "user"],
    ["ready", "awaiting_signature", "system"],
    ["awaiting_signature", "signed", "system"],
    ["awaiting_signature", "ready", "user"],
    ["signed", "ready", "system"],
    ["signed", "in_delivery", "user"],
    ["in_delivery", "closed", "user"],
  ] as const;

  it("allows exactly the listed moves, each by who may make it", () => {
    for (const from of ProjectStatus.options)
      for (const to of ProjectStatus.options)
        for (const by of ["user", "system"] as const)
          expect(canTransition(from, to, by), `${from}>${to} ${by}`).toBe(
            table.some((r) => r[0] === from && r[1] === to && r[2] === by),
          );
  });
});
