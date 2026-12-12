# @briefready/workers

Temporal workers and Redpanda event consumers (Phases 11–12).

- **May import:** any package, never another app
- **Entry points:** none: this is an app

## What runs here

- **Event consumers (`@briefready/events`):** `source-router`, `source-segmenter`, `dead-letter-indexer`, `debug` (dev only), and `analysis-starter` (`source.ingested` → Temporal `signalWithStart` on `analysis-<projectId>`).
- **Polling relay:** Runs only when `EVENT_RELAY=polling` (refuses to start when `EVENT_RELAY=debezium`).
- **Temporal worker:** Listens on task queue `analysis` running `analysisStarterWorkflow` (3 s debounce) and `createAnalyzeActivity` (persists items, versions, evidence, tensions, questions, brief versions, agent runs/steps, and outbox events in one transaction).
- **Task queues `notify` and `maintenance`:** Reserved for Phases 13–16.
