# @briefready/agents

Agent graphs and versioned prompts (Phase 12).

- **May import:** `contracts`, `config`, `core`, `llm`
- **Entry points:** `.`

## Analysis graph

`runAnalysisGraph` executes a deterministic 10-step pipeline (`load_context` → `intake_router` → `resolve_checklist` → `extractor` → `guard` → `reconcile_classify` → `reconciler` → `gaps_and_tensions` → `question_planner` → `composer`).

- **Checkpointing decision:** Graph state is kept in memory per run rather than persisted per node. Because database persistence happens only in a single transaction at the end of the Temporal activity, any failed activity safely reruns from the start of the graph with zero partial writes.
- **Degraded mode:** If the LLM gateway reports `unavailable`, the graph skips LLM nodes and completes with code nodes only (rule hits, checklist `missing` slots, and template questions), marking `degraded: true`.
- **Scaffolds:** `live_coach`, `wrap_up`, `scope_sentinel`, `proposal`, and `follow_up` are exported in `src/scaffolds.ts` for Phases 13–15.
