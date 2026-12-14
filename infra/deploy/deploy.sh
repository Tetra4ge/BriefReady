#!/usr/bin/env bash
# Update the running stack to the current checkout. Run from the repository root on the VM.
set -euo pipefail

[[ -f .env.production ]] || { echo ".env.production is missing (copy infra/deploy/env.production.example)"; exit 1; }
COMPOSE=(docker compose --env-file .env.production -f infra/compose/compose.prod.yaml)

"${COMPOSE[@]}" build
"${COMPOSE[@]}" up -d redpanda redis temporal
echo "Waiting for the broker and Temporal..."
for _ in $(seq 1 60); do
  [[ "$(docker inspect -f '{{.State.Health.Status}}' br-redpanda br-temporal | sort -u)" == "healthy" ]] && break
  sleep 5
done
infra/deploy/bootstrap.sh
"${COMPOSE[@]}" up -d
"${COMPOSE[@]}" ps
