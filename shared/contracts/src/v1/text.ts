import { z } from "zod";

export const Position = z.int().nonnegative();
export const Span = z.object({ start: Position, end: Position });
export const Sentence = z.object({
  id: z.int().positive(),
  start: Position,
  end: Position,
  text: z.string(),
});
export const NormalisedText = z.object({
  original: z.string(),
  normalised: z.string(),
  indexMap: z.array(Position),
});

export type Span = z.infer<typeof Span>;
export type Sentence = z.infer<typeof Sentence>;
export type NormalisedText = z.infer<typeof NormalisedText>;
