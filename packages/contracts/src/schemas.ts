import type { z } from "zod";

/**
 * Shapes that cross into Python, exported as JSON Schema (ADR-009).
 * Phase 10 adds the event payloads and extractor messages.
 */
export const exported: Record<string, z.ZodType> = {};
