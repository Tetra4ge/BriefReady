# Debezium outbox relay

| Outbox column                         | Message                    |
| ------------------------------------- | -------------------------- |
| `topic` (generated from `event_type`) | topic                      |
| `aggregate_id` (the project id)       | key                        |
| `id`                                  | header `id` (the event id) |
| `event_type`                          | header `eventType`         |
| `payload` (the complete envelope)     | value, as JSON             |

Debezium logs in as `br_debezium`, which may only read `public.outbox`. A transaction that rolls back publishes nothing.

Header values are JSON, so a consumer must `JSON.parse` them (`"source.created"` arrives with its quotes).

Checked locally on Debezium 3.7.1: a committed outbox row arrived on its topic with the aggregate id as key and both headers, and a rolled-back row did not arrive.

## Replication slot

The slot `br_outbox` keeps write-ahead log files until Debezium has read them, so a long stop grows the disk. Check the lag in Studio's SQL editor:

    select slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn)) as lag
    from pg_replication_slots;

If it falls behind: start Debezium again (`npm run platform:up`) and watch the lag drop. If it cannot catch up, `npm run platform:reset` drops the slot with the local data. `platform:down` keeps it.
