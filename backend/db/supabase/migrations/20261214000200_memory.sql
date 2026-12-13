-- Phase 15 part 2: project memory.
-- Embeddings are keyed by content hash so unchanged text is never embedded twice.
alter table embedding add column content_hash text;

-- A source that mostly repeats an earlier one is flagged, never merged.
alter table source add column repeat_of uuid references source (id) on delete set null;

-- Keyword half of the hybrid search (English configuration).
create index segment_text_fts on segment using gin (to_tsvector('english', text));
