import type { z } from "zod";
import type { ProjectStatus } from "./enums";

type Status = z.infer<typeof ProjectStatus>;

/** data-model-v2.md section 4. "system" moves follow an event, not a request. */
const MOVES: [Status, Status, "user" | "system"][] = [
  ["discovery", "awaiting_client", "system"],
  ["awaiting_client", "discovery", "system"],
  ["discovery", "ready", "user"],
  ["ready", "awaiting_signature", "system"],
  ["awaiting_signature", "signed", "system"],
  ["awaiting_signature", "ready", "user"],
  ["signed", "ready", "system"],
  ["signed", "in_delivery", "user"],
  ["in_delivery", "closed", "user"],
];

export const canTransition = (
  from: Status,
  to: Status,
  by: "user" | "system",
) => MOVES.some((m) => m[0] === from && m[1] === to && m[2] === by);
