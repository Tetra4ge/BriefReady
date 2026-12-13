[← Documentation home](../README.md)

# Chaos and load tests

**None of these have been run.** They need the full platform running and, for the load test, a staging environment that does not exist. This page lists the plan so that a result is recorded only when a test is actually run, with its date and environment. No resilience claim should be made from this page.

| Test                                 | Expected outcome                                                                   | Result      |
| ------------------------------------ | ---------------------------------------------------------------------------------- | ----------- |
| Kill a worker during an analysis run | Temporal retries the activity on another worker; one set of item versions results  | Not run yet |
| Stop Redpanda for 60 s               | The API keeps accepting writes (outbox grows); events flow after restart; no loss  | Not run yet |
| Stop Debezium                        | Switch the config to the polling relay; events flow; no duplicates in effects      | Not run yet |
| Groq returns errors                  | Breaker opens; fallback model used; with both down, degraded runs labelled         | Not run yet |
| STT provider disconnects mid-call    | Backup takes over or local recording starts; the call continues                    | Not run yet |
| Realtime gateway restart             | Clients reconnect and resume or refetch                                            | Not run yet |
| Postgres restart                     | Services reconnect; in-flight requests fail cleanly with `INTERNAL` and a trace id | Not run yet |

## What is covered by ordinary tests instead

These are unit or integration tests that run on every change. They are not chaos tests:

- Event handlers are idempotent per event id, so a replay does not repeat an effect (`backend/events/tests/backbone.db.test.ts`).
- Embedding is skipped when the same text was embedded with the same model (`backend/events/tests/memory.db.test.ts`).
- The model gateway falls back and reports degraded runs (`backend/llm` tests).

## Load test

Not run. The plan asks for 20 concurrent users and 3 live calls against staging, recording p50 and p95 latency, consumer lag, error rate and cost. Record the result in `docs/evaluation.md` with the date and environment when it is done.
