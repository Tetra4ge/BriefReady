[← Documentation home](README.md)

# Local development

Quick analyse (`/analyse`) needs only Node. The v2 platform (projects, API, events) also needs Docker.

## Prerequisites

| Tool                                    | Version     | Notes                                                    |
| --------------------------------------- | ----------- | -------------------------------------------------------- |
| Node                                    | 24 or later |                                                          |
| Docker Desktop, or a compatible runtime | recent      | Give it at least 8 GB of memory                          |
| uv                                      | recent      | Only to regenerate the Python models (`npm run schemas`) |

The Supabase CLI is installed by `npm install`. Temporal, Redpanda, Debezium, Redis and the trace viewer run as containers, so nothing else needs installing.

## First run

```bash
npm install
cp frontend/web/.env.example frontend/web/.env.local   # add GROQ_API_KEY for AI results
npm run platform:up                            # the first run downloads several GB of images
npm run platform:seed                          # demo data
npm run dev                                    # platform, then the web app and the API
```

Web: http://localhost:3000 (Next picks the next free port if 3000 is taken). API: http://localhost:4000, with its description at `/docs`.

To work on Quick analyse only, `npm run dev:web` starts the web app without Docker.

## Commands

| Command                                             | What it does                                                                        |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run platform:up`                               | Start everything, apply migrations, create topics, wait for health, print the table |
| `npm run platform:status`                           | The same table, starting nothing                                                    |
| `npm run platform:down`                             | Stop, keeping data                                                                  |
| `npm run platform:reset`                            | Ask for confirmation, then delete all local data                                    |
| `npm run platform:seed`                             | Load the demo data                                                                  |
| `npm run test:db`                                   | Database, API and seed tests against the running platform                           |
| `npm run test:e2e:auth --workspace=@briefready/web` | Sign-in in a real browser                                                           |
| `npm run openapi --workspace=@briefready/api`       | Rewrite `backend/api/openapi.json` after changing a route                           |
| `npm run types --workspace=@briefready/db`          | Rewrite the database types after a migration                                        |

`BR_OBSERVABILITY=off npm run platform:up` leaves out the collector and trace viewer.

## Web pages and ports

| Service                             | Address                                    | Memory cap |
| ----------------------------------- | ------------------------------------------ | ---------- |
| Supabase API (auth, storage)        | http://127.0.0.1:54321                     | –          |
| Postgres                            | 127.0.0.1:54322                            | –          |
| Supabase Studio                     | http://127.0.0.1:54323                     | –          |
| Mail inbox (every email stays here) | http://127.0.0.1:54324 (SMTP 54325)        | –          |
| Redpanda (Kafka API)                | localhost:19092                            | 1 GB       |
| Redpanda Console                    | http://localhost:18080                     | 256 MB     |
| Debezium health                     | http://localhost:18085/q/health            | 768 MB     |
| Temporal                            | localhost:17233, UI http://localhost:18233 | 512 MB     |
| Redis                               | localhost:16379                            | 128 MB     |
| OTLP collector                      | http://localhost:14318 (gRPC 14317)        | 192 MB     |
| Trace viewer (Jaeger)               | http://localhost:16686                     | 256 MB     |

The capped containers total about 3.1 GB; the Supabase containers used about 0.8 GB when idle.

## Secrets

`platform:up` creates random database passwords in `infra/compose/.env` and keeps two env files current: `backend/.env.local`, which every backend service (API, workers, realtime, extractor) loads, and `frontend/web/.env.local` for the web app. Anything you add to them, such as `GROQ_API_KEY`, is kept. All three files are ignored by git. Never commit them.

## Sign-in

Go to `/signin`. Email magic links work out of the box: open the mail inbox and follow the link in the same browser. Links return only to ports 3000, 3001 and 3100, so run the web app on one of those. Google sign-in is off until someone creates OAuth credentials: set `enabled` to `true` under `auth.external.google` in `backend/db/supabase/config.jsonc`, export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, and run `platform:down` then `platform:up`. Set `NEXT_PUBLIC_AUTH_GOOGLE=true` for the web app to show the button.

## Troubleshooting

| Problem                               | Do this                                                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| "failed to connect to the docker API" | Start Docker Desktop and wait until it says running                                                   |
| A service shows `down`                | Run the `docker logs …` command printed under the table                                               |
| Debezium is down on a fresh checkout  | It starts only when the database has the outbox publication; run `platform:up` again after migrations |
| A port is already in use              | Stop the other program, or find it with `lsof -nP -iTCP:<port> -sTCP:LISTEN`                          |
| Disk use keeps growing                | A replication slot is behind; see `infra/debezium/README.md`                                          |
