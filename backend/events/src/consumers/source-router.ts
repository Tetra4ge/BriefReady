import type { EventPayload } from "@briefready/contracts/v2";
import type { EventHandler } from "../consumer";
import { segmentSourceById } from "./segmenter";

const TEXT_KINDS = new Set(["message", "portal_answer"]);

/**
 * Routes `source.created`:
 * - Text sources (message, portal_answer) are segmented directly into
 *   segments + rule hits and emit `source.ingested`.
 * - File, audio, and email sources (file, voice_note, email) are left
 *   `pending` for the Python extractor, which consumes `source.created`.
 */
export const sourceRouterHandler: EventHandler = async (
  tx,
  { envelope, eventType, payload },
) => {
  if (eventType !== "source.created") return;
  const p = payload as EventPayload<"source.created">;
  if (!envelope.project_id) return;
  if (TEXT_KINDS.has(p.kind)) {
    await segmentSourceById(
      tx,
      { workspaceId: envelope.workspace_id, projectId: envelope.project_id },
      p.sourceId,
    );
  }
};
