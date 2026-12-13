[← Documentation home](README.md)

# Deploying to one Azure VM

**Nothing here has been run on Azure.** The images build and start locally, the compose file validates, and the bootstrap command works against the local stack. A real deployment is the owner's to do with their own accounts. Check each provider's plan and prices on the day.

## What runs where

| Part                                                                           | Where                                    |
| ------------------------------------------------------------------------------ | ---------------------------------------- |
| Web app (`frontend/web`)                                                       | Vercel (Hobby is for non-commercial use) |
| Postgres, Auth, Storage                                                        | A Supabase project                       |
| API, realtime gateway, workers (with the event consumers and relay), extractor | One Azure VM, `deploy/compose.yaml`      |
| Redpanda, Redis, Temporal                                                      | The same VM, same compose file           |
| HTTPS                                                                          | Caddy on the same VM                     |

Memory limits in the compose file add up to about 3.1 GB, so choose a VM with at least 4 GB of RAM (for example a B2s). The free burstable sizes have 1 GiB and are too small for this.

## 1. Supabase

1. Create a project. Copy the project URL, the secret key and the pooled database connection strings.
2. Apply `backend/db/supabase/migrations/*.sql` in order with the SQL editor or `psql`.
3. Create the application roles the migrations expect and set their passwords. `npm run platform:up` does this locally in `setPasswords` in `infra/platform.mjs`; mirror it for the cloud database.
4. Use `EVENT_RELAY=polling`. Debezium needs logical replication, which the free plan does not give you.

## 2. The VM

1. Create an Ubuntu VM with 4 GB or more of RAM. In the network settings open ports 22, 80 and 443 only.
2. Install Docker (`curl -fsSL https://get.docker.com | sh`) and add your user to the `docker` group.
3. Find the public IP, for example `20.1.2.3`. Without a domain, `api.20-1-2-3.sslip.io` and `rt.20-1-2-3.sslip.io` point to it.
4. Clone the repository and copy `deploy/.env.example` to `deploy/.env`. Fill in every value. Use a long random `INTERNAL_API_SECRET`. Set `WEB_ORIGINS` to the Vercel address.

## 3. Start the backend

```
docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --build
node infra/platform.mjs bootstrap
docker compose -f deploy/compose.yaml ps
curl https://api.20-1-2-3.sslip.io/v1/status
```

`bootstrap` needs Node 24 on the VM, or run it from your laptop through `docker context`. It is safe to repeat.

## 4. The web app on Vercel

1. Import the repository. Set the root directory to `frontend/web`.
2. Set `NEXT_PUBLIC_API_URL=https://api.…`, `NEXT_PUBLIC_REALTIME_URL=wss://rt.…`, the two `NEXT_PUBLIC_SUPABASE_*` values and `GROQ_API_KEY`. The page's security policy takes the API, Supabase and realtime addresses from these.
3. In Supabase, add the Vercel address to the allowed redirect URLs so the sign-in link comes back.

## 5. Check it

Sign in, create a project, add a source, wait for the analysis, then open the client link and sign. Open `/status`: the three services should read up.

## After it is up

- Start the daily retention schedule (see the [runbook](runbook.md)).
- Keep Supabase from pausing: the free plan pauses after a week without activity.
- Temporal here runs in its single-node development mode with a file database. That suits a demo; use a real database or Temporal Cloud before relying on it.
- Back up the `redpanda-data` and `temporal-data` volumes if you care about in-flight work.
- The live-call coach needs `DEEPGRAM_API_KEY` or `ASSEMBLYAI_API_KEY`.
