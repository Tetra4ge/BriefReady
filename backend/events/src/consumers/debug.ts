import type { EventHandler } from "../consumer";

/** Development-only consumer that logs event types and ids to show flow. */
export const debugHandler: EventHandler = async (_tx, { envelope }, ctx) => {
  console.info(
    JSON.stringify({
      consumer: "debug",
      eventType: envelope.event_type,
      eventId: envelope.event_id,
      projectId: envelope.project_id,
      traceId: ctx.traceId,
    }),
  );
};
