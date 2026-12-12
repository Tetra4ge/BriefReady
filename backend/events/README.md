# @briefready/events

Event backbone for BriefReady v2 (`docs/02-technical/events-v2.md`).

## Producer rule

Services **never publish directly to Redpanda**. State-changing database transactions write to `public.outbox` via `writeEvent` / `emit` in `@briefready/db`, and either:

- **Debezium** (`EVENT_RELAY=debezium`, default in local platform) reads the WAL and publishes to `br.<family>`, or
- **Polling relay** (`EVENT_RELAY=polling`) reads unpublished rows using an advisory lock and `FOR UPDATE SKIP LOCKED`. The polling relay refuses to start if `EVENT_RELAY=debezium`.

The only direct publishers are the consumer framework's dead-letter mover and the dead-letter replay API endpoint.

## Kafka client choice

Uses `kafkajs` (pure TypeScript/JavaScript, zero native bindings) for cross-platform compatibility across Linux CI and Windows development environments.

## Consumer registry

| Name                  | Group ID              | Topics       | Event types      | Effect                                                                   |
| --------------------- | --------------------- | ------------ | ---------------- | ------------------------------------------------------------------------ |
| `debug` (dev only)    | `debug-logger`        | `br.*`       | `*`              | Logs event type, id, project id, trace id                                |
| `source-router`       | `source-router`       | `br.sources` | `source.created` | Marks text sources `segmenting`; leaves files/audio for Python extractor |
| `dead-letter-indexer` | `dead-letter-indexer` | `*.dlq`      | `*`              | Inserts dead-letter rows into `public.dead_letter`                       |
