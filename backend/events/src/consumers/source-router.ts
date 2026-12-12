import { sources } from "@briefready/db";
import type { EventPayload } from "@briefready/contracts/v2";
import type { EventHandler } from "../consumer";

const TEXT_KINDS = new Set(["message", "portal_answer", "email"]);

/**
 * Routes `source.created`:
 * - Text sources (message, portal_answer, email) are marked `segmenting` for the
 *   TypeScript segmenter.
 * - File and audio sources (file, voice_note) are left `pending` for the Python
 *   extractor, which consumes `source.created` directly.
 */
export const sourceRouterHandler: EventHandler = async (
  tx,
  { envelope, eventType, payload },
) => {
  if (eventType !== "source.created") return;
  const p = payload as EventPayload<"source.created">;
  if (!envelope.project_id) return;
  if (TEXT_KINDS.has(p.kind)) {
    await sources.markSegmenting(tx, envelope.project_id, p.sourceId);
  }
};
