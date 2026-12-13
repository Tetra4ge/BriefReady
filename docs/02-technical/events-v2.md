[← Documentation home](../README.md)

# BriefReady v2 — Event Catalogue and Messaging Rules

Binding specification for `backend/events`, the Redpanda topics and every producer and consumer.

---

## 1. Envelope

Every event has the same envelope. The payload shape depends on the event type.

| Field          | Type                                           | Rules                                                   |
| -------------- | ---------------------------------------------- | ------------------------------------------------------- |
| event_id       | uuid                                           | the outbox row id; globally unique                      |
| event_type     | text                                           | from the catalogue below, for example `source.ingested` |
| schema_version | integer                                        | starts at 1; increment on any payload change            |
| project_id     | uuid                                           | also the partition key                                  |
| workspace_id   | uuid                                           |                                                         |
| occurred_at    | timestamp                                      | when the transaction committed                          |
| actor          | object: kind (user, agent, system, client), id |                                                         |
| trace_parent   | text                                           | trace context, so traces continue across services       |
| payload        | object                                         | validated against the event's schema                    |

Payloads carry **ids and small facts, never client text**. Consumers read text from the database. This keeps client content out of the log and keeps events small.

---

## 2. Topics

| Topic         | Event families                               | Partitions (start) | Retention |
| ------------- | -------------------------------------------- | ------------------ | --------- |
| `br.sources`  | source.*                                     | 6                  | 7 days    |
| `br.calls`    | call.*                                       | 6                  | 1 day     |
| `br.analysis` | analysis._, items._, questions._, tensions._ | 6                  | 7 days    |
| `br.client`   | portal._, approval._                         | 3                  | 7 days    |
| `br.briefs`   | brief._, changerequest._                     | 3                  | 30 days   |
| `br.system`   | retention._, evaluation._                    | 1                  | 7 days    |
| `<topic>.dlq` | failed deliveries for each topic             | same as source     | 30 days   |

- **Key:** project id, so all events for one project are ordered.
- **Partitions:** the counts are starting values; check Redpanda's current guidance before changing them.

---

## 3. Catalogue

| Event                   | Producer                                                         | Payload (ids and facts)                                   | Consumers and effect                                                                                                 |
| ----------------------- | ---------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `source.created`        | API (message, file confirm, email), portal service, call service | source id, kind, author                                   | **extractor router**: text sources go straight to the segmenter; files and audio go to the Python extractor          |
| `source.extracted`      | Python extractor                                                 | source id, page count, language guess, confidence summary | **segmenter activity**: segments, rule hits → `source.ingested`                                                      |
| `source.ingested`       | segmenter                                                        | source id, segment count, rule-hit count                  | **analysis starter**: starts the analysis agent run for the project (debounced per project, see section 5)           |
| `source.failed`         | extractor or segmenter                                           | source id, stage, reason code                             | realtime push; source shows "failed" with retry                                                                      |
| `call.started`          | call service                                                     | call id                                                   | realtime push                                                                                                        |
| `call.segment.final`    | STT bridge                                                       | call id, segment id, speaker                              | **live coach** (in-process for latency; the event is for audit and replay), realtime push                            |
| `call.ended`            | call service                                                     | call id, duration                                         | **wrap-up workflow**                                                                                                 |
| `analysis.started`      | agent runtime                                                    | run id, graph                                             | realtime push (timeline)                                                                                             |
| `analysis.step`         | agent runtime                                                    | run id, node, duration, guard counts                      | realtime push (timeline)                                                                                             |
| `analysis.completed`    | agent runtime                                                    | run id, item changes count, question changes count        | realtime push                                                                                                        |
| `items.changed`         | agent runtime, API (user edits)                                  | item ids with old and new label                           | composer (brief, readiness), question planner (if not already in the run), scope sentinel (if signed), realtime push |
| `questions.replanned`   | agent runtime                                                    | question ids in order                                     | realtime push                                                                                                        |
| `tensions.changed`      | agent runtime                                                    | tension ids                                               | realtime push                                                                                                        |
| `approval.requested`    | agent runtime, API                                               | approval id, kind                                         | realtime push, optional notification to the user                                                                     |
| `approval.decided`      | API                                                              | approval id, decision                                     | the waiting workflow (signal), realtime push                                                                         |
| `portal.opened`         | portal service                                                   | link id                                                   | realtime push ("client opened your questions")                                                                       |
| `portal.submitted`      | portal service                                                   | link id, answer count, source id                          | source pipeline (the answers already exist as a Source), client loop workflow (signal), realtime push                |
| `brief.version.created` | composer                                                         | version number                                            | realtime push                                                                                                        |
| `brief.sent`            | API                                                              | version number, link id                                   | realtime push                                                                                                        |
| `brief.signed`          | portal service                                                   | version number                                            | scope sentinel armed, notification, realtime push                                                                    |
| `changerequest.raised`  | scope sentinel                                                   | change request id, kind, slot                             | approval request, realtime push                                                                                      |
| `changerequest.decided` | API                                                              | id, decision                                              | composer (new draft if accepted), realtime push                                                                      |
| `retention.due`         | scheduler                                                        | workspace id                                              | retention workflow                                                                                                   |
| `evaluation.completed`  | nightly evaluation                                               | result file id                                            | Trust page cache refresh                                                                                             |

---

## 4. Producer rules

1. Events are written **only** to the `outbox` table, inside the same transaction as the state change they describe.
2. No service publishes to Redpanda directly. The only exceptions are the STT bridge's `call.segment.final`, which goes through the outbox too but is also handled in-process for latency, and the dead-letter mover.
3. The payload is validated against its schema before insert; a validation failure aborts the transaction.
4. The `event_id` is the outbox row id. Debezium's outbox router must be configured to use it as the message id header (check the router's current option names).

**As built:** the headers are `id` and `eventType`, and header values are JSON, so a consumer must `JSON.parse` them. The value is the whole envelope; the key is the project id (the workspace id when there is no project). See `infra/debezium/README.md`.

---

## 5. Consumer rules

1. **Idempotency.** Before applying an effect, the consumer inserts (consumer group, event id) into `processed_event` in the same transaction as the effect. A duplicate insert means "already done": acknowledge and skip.
2. **Offsets.** Commit the offset only after the transaction commits.
3. **Retries.** Retry three times in place, with exponential backoff and jitter. Then publish the event to the topic's dead-letter topic with the error code and attempt count, and commit the offset.
4. **Ordering.** One consumer instance processes one partition at a time, so per-project order is kept.
5. **Debounce.** Analysis runs are debounced per project. If several `source.ingested` events arrive within 3 seconds, as when a portal submits five answers, one run handles all new sources. The debounce lives in the analysis-starter workflow, not in the consumer.
6. **Schema evolution.**
   - Consumers accept their known schema version and the version before it.
   - Breaking changes publish a new event type.

---

## 6. Dead letters

- An admin page lists dead letters by topic, event type, error code and first-failure time.
- **Replay** republishes the original event (same event id) to its topic. Consumer idempotency makes replay safe.
- **Discard** marks it handled with a reason. Both actions are audited.

---

## 7. The polling relay (fallback for Debezium)

- Reads unpublished outbox rows in commit order using a row lock with skip-locked semantics.
- Publishes each row, then sets `published_at`.
- Runs as a single active instance, guarded by an advisory lock.
- Uses the same topic, key and envelope as Debezium, so consumers cannot tell which relay is running.
- A configuration flag chooses the relay. Never run both at once.

---

## 8. Testing requirements

- **Contract test per event:** the producer's payload validates, and every consumer accepts it.
- **Duplicate delivery test per consumer:** deliver the same event twice; the database state is identical.
- **Ordering test:** events for one project arrive in commit order across a consumer restart.
- **Dead-letter test:** a consumer that always fails moves the event to the dead-letter topic after three retries, and replay succeeds after the fault is fixed.
- **Relay equivalence test:** the same outbox rows produce identical messages through Debezium and through the polling relay.
