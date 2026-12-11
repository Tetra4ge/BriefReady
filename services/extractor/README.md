# extractor

Python service that turns files and audio into plain text with structure hints (Phase 11). It never segments or labels: that stays in `packages/core` (ADR-008).

- `extractor/` package code
- `generated/` models generated from JSON Schema by `npm run schemas` — never edit by hand
- `tests/`
