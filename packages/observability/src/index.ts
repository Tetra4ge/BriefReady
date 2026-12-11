// Tracing helpers. The exporter and the rest of the wiring arrive in Phase 16.
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { randomBytes } from "node:crypto";

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/;

/** The caller's W3C trace context, or a new one. */
export function traceContext(header?: string | string[]) {
  const found = typeof header === "string" ? TRACEPARENT.exec(header) : null;
  if (found) return { traceId: found[1]!, traceParent: found[0] };
  const traceId = randomBytes(16).toString("hex");
  return {
    traceId,
    traceParent: `00-${traceId}-${randomBytes(8).toString("hex")}-01`,
  };
}

export function startSpan(name: string) {
  const span = trace.getTracer("briefready").startSpan(name);
  return (failed = false) => {
    if (failed) span.setStatus({ code: SpanStatusCode.ERROR });
    span.end();
  };
}
