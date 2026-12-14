[← Documentation home](README.md)

# Deploying on one Azure VM with free tiers

**Status: written and built locally, never run on a real VM.** The images build and start; the full stack has not been brought up against Supabase, and no feature has been tested through the public URL. Treat the first deploy as a test.

## Layout

| Part                              | Where                                 |
| --------------------------------- | ------------------------------------- |
| Web (`frontend/web`)              | Vercel, root directory `frontend/web` |
| Postgres, Auth, Storage, pgvector | Supabase project                      |
| API, realtime, workers, extractor | Containers on the VM                  |
| Redpanda, Temporal, Redis         | Containers on the VM                  |
| HTTPS and routing                 | Caddy on the VM                       |

Sized for a 2 vCPU, 4 GiB VM (Standard_B2als_v2). Container limits total about 3 GiB; `setup-vm.sh` adds 4 GiB of swap. The event relay runs in polling mode because Supabase does not allow Debezium.

Public addresses: `https://HOST/api/...` reaches the API and `wss://HOST/realtime/...` reaches the realtime service. Caddy removes the prefix.

## Steps

1. **Supabase.** Create a project, enable the `vector` extension, and note the database connection string, project URL and secret key. Apply the migrations from `backend/db`: `npx supabase db push --db-url "<direct connection string>"`.
2. **VM.** Ubuntu 24.04 x64, ports 22, 80, 443 open, a static public IP and a DNS name label (for example `briefready.centralindia.cloudapp.azure.com`).
3. **Prepare it.** `ssh` in, copy `infra/deploy/setup-vm.sh` over, run it, then log out and back in.
4. **Get the code.** `git clone <repository> && cd BriefReady`.
5. **Configure.** `cp infra/deploy/env.production.example .env.production`, fill it in (`SITE_ADDRESS` is the DNS name, `WEB_ORIGINS` is the Vercel address, create `INTERNAL_API_SECRET` with `openssl rand -hex 32`).
6. **Start.** `infra/deploy/deploy.sh`. It builds the images, starts the broker and Temporal, creates the topics, the Temporal namespace and the daily retention schedule, then starts everything else. The first build on this VM takes several minutes.
7. **Check.** `curl https://HOST/api/health/live` and `curl https://HOST/api/health/ready`, then `docker compose --env-file .env.production -f infra/compose/compose.prod.yaml ps`.
8. **Web.** In Vercel set `NEXT_PUBLIC_API_URL=https://HOST/api`, `NEXT_PUBLIC_REALTIME_URL=wss://HOST/realtime`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, then deploy.
9. **Supabase Auth.** Add the Vercel address to the allowed redirect URLs.
10. **Smoke test** every feature by hand: sign in, quick analyse, upload a file, a live call, a client link, a signed agreement.

## Updating

`git pull && infra/deploy/deploy.sh` on the VM. Migrations first (step 1), then the deploy.

## When something is wrong

- `docker compose ... logs -f api` (or `workers`, `realtime`, `extractor`).
- A container killed for memory shows as `Exited (137)`. Raise its `mem_limit` or resize the VM to 8 GiB.
- Model unavailable: set `FORCE_RULES_ONLY=true` for the web app and redeploy.
- Stop paying for compute: deallocate the VM in the portal. Data in the Docker volumes stays on its disk.

## Free-tier limits to watch

Supabase pauses an idle free project after about a week. Groq's free quota is shared by every user. Live speech-to-text uses provider credits that run out. Azure credit ends on its own date; set a budget alert.
