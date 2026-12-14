[← Documentation home](README.md)

# Runbook: running and releasing

**Nothing has been deployed.** This page describes what a release needs. No cloud account, domain, tag or submission was made by the build, and none of the steps below were tried against a hosting provider. Verify each provider's plan and limits on the day.

## What runs where

| Part                                | Local today                                         | In the cloud (plan)                                                                                                   |
| ----------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Web (`frontend/web`)                | `npm run dev`                                       | Vercel, root directory `frontend/web`                                                                                 |
| API, realtime, workers, extractor   | `npm run platform:up`, then each app's `dev` script | One container each on a container host                                                                                |
| Postgres, Auth, Storage             | Supabase local                                      | A Supabase project per environment, pgvector enabled                                                                  |
| Redpanda, Debezium, Temporal, Redis | Docker Compose                                      | Managed or self-hosted containers; the polling relay (`EVENT_RELAY=polling`) where logical replication is not allowed |

Deploying to one Azure VM: see [deployment-azure.md](deployment-azure.md).

## Before any release

1. `npm run format:check`, `npm run check:repo`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:db`, `npm run types:check --workspace=@briefready/db`, `npm run schemas:check`, `npm run test:e2e`.
2. `npm run eval` only with the model's replies already recorded; `npm run record` calls the model and needs the owner's approval first.
3. `npm run --workspace=@briefready/eval v2` to refresh `eval/results-v2/latest.json`. It calls no model.
4. Read `docs/limitations.md` and make sure the README says what is not done.

## Migrations

Write each migration to work with the previous release too: add first, remove in a later release. A migration that cannot do that needs a maintenance window written in the release notes. Apply with `npm run platform:up` locally; in the cloud run the same SQL files in order against the new database before deploying the apps.

## Scheduled work

The retention run (`retentionWorkflow`, registered in the workers) must be started by a Temporal schedule once a day. **No schedule is created automatically.** Create one when the workers run against a real Temporal: `temporal schedule create --schedule-id retention --workflow-type retentionWorkflow --task-queue analysis --interval 24h`. The stuck-source sweep workflow exists but its activity is not registered in the workers yet.

## Embeddings

The local embedder needs no setup. After importing data or changing the embedder, run `npm run memory:backfill`; it skips text already embedded with the same model.

## If something breaks

- **Model unavailable:** set `FORCE_RULES_ONLY=true` and redeploy. Runs are labelled degraded.
- **Events stuck:** open the dead-letter page; the status page shows events waiting and dead letters.
- **Rollback:** deploy the previous image. Migrations are written so no down migration is needed.

## Judge access (plan)

Quick analyse needs no sign-in. A viewer-only demo account in the seeded demo workspace lets judges read without altering anything. The seed (`npm run platform:seed`) includes five clearly marked demo past projects. Never put real client data in the demo workspace.
