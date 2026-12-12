import { z } from "zod";
import { EventEnvelope, eventPayloads } from "./v2/events";
import { ExtractionComplete, ExtractionFail } from "./v2/extractor";

/**
 * Shapes that cross into Python, exported as JSON Schema (ADR-009).
 * The extractor reads source events and writes them (Phase 11).
 */
export const exported: Record<string, z.ZodType> = {
  event_envelope: EventEnvelope,
  source_created: eventPayloads["source.created"],
  source_extracted: eventPayloads["source.extracted"],
  source_failed: eventPayloads["source.failed"],
  extraction_complete: ExtractionComplete,
  extraction_fail: ExtractionFail,
};
