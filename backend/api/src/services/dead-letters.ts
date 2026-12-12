import {
  DeadLetterStatus,
  type DiscardDeadLetter,
} from "@briefready/contracts/v2";
import { deadLetters } from "@briefready/db";
import { z } from "zod";
import { inWorkspace, type Request } from "../context";
import { fail, found } from "../errors";

export const DeadLetterQuery = z.object({
  topic: z.string().optional(),
  eventType: z.string().optional(),
  errorCode: z.string().optional(),
  status: DeadLetterStatus.optional(),
});

export const listDeadLetters = (r: Request) =>
  inWorkspace(r, "viewer", (tx, workspaceId) => {
    const q = DeadLetterQuery.parse(r.query);
    return deadLetters.list(tx, workspaceId, q);
  });

export const replayDeadLetter = (r: Request) =>
  inWorkspace(r, "editor", async (tx, workspaceId) => {
    const id = r.params["deadLetterId"]!;
    const row = found(await deadLetters.get(tx, workspaceId, id));
    if (row.status !== "open") {
      fail("CONFLICT", `Dead letter is already ${row.status}.`);
    }
    const publish = r.publishEvent;
    if (!publish) {
      return fail("INTERNAL", "Event publisher is not configured.");
    }
    const envelope = row.envelope as Record<string, unknown>;
    await publish(
      row.topic,
      row.partitionKey,
      JSON.stringify(envelope),
      {
        id: JSON.stringify(row.eventId),
        eventType: JSON.stringify(row.eventType),
      },
    );
    return found(
      await deadLetters.markReplayed(
        tx,
        r.cause,
        { workspaceId, projectId: row.projectId },
        id,
      ),
    );
  });

export const discardDeadLetter = (
  r: Request,
  body: z.infer<typeof DiscardDeadLetter>,
) =>
  inWorkspace(r, "editor", async (tx, workspaceId) => {
    const id = r.params["deadLetterId"]!;
    const row = found(await deadLetters.get(tx, workspaceId, id));
    if (row.status !== "open") {
      fail("CONFLICT", `Dead letter is already ${row.status}.`);
    }
    return found(
      await deadLetters.markDiscarded(
        tx,
        r.cause,
        { workspaceId, projectId: row.projectId },
        id,
        body.reason,
      ),
    );
  });
