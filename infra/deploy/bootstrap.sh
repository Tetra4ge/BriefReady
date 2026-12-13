#!/usr/bin/env bash
# One-time (and safe to repeat) setup of a running production stack:
# Redpanda topics, the Temporal namespace and search attributes, and the daily retention schedule.
# Run from the repository root after `docker compose ... up -d redpanda temporal`.
set -euo pipefail

TOPICS=infra/redpanda/topics.json
TEMPORAL=infra/temporal/setup.json
DAY_MS=86400000

command -v jq >/dev/null || { echo "jq is required (sudo apt-get install -y jq)"; exit 1; }

echo "Topics"
jq -r --argjson day "$DAY_MS" '
  .deadLetterRetentionDays as $dlq
  | .families[]
  | ., (. + {name: (.name + ".dlq"), retentionDays: $dlq})
  | "\(.name) \(.partitions) \(.retentionDays * $day)"' "$TOPICS" |
while read -r name partitions retention; do
  out=$(docker exec br-redpanda rpk topic create "$name" -p "$partitions" -c "retention.ms=$retention" 2>&1) || true
  case "$out" in
    *ALREADY_EXISTS*) echo "  $name (already there)" ;;
    *"$name"*) echo "  $name" ;;
    *) echo "  could not create $name: $out"; exit 1 ;;
  esac
done

temporal() { docker exec br-temporal temporal "$@"; }
namespace=$(jq -r .namespace "$TEMPORAL")

echo "Temporal namespace $namespace"
temporal operator namespace describe --namespace "$namespace" >/dev/null 2>&1 ||
  temporal operator namespace create --namespace "$namespace"

jq -r '.searchAttributes[] | "\(.name) \(.type)"' "$TEMPORAL" | while read -r name type; do
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    if out=$(temporal operator search-attribute create --namespace "$namespace" --name "$name" --type "$type" 2>&1) ||
       [[ "$out" == *already* ]]; then
      echo "  search attribute $name"
      break
    fi
    [[ $attempt -eq 10 ]] && { echo "  could not create $name: $out"; exit 1; }
    sleep 2
  done
done

echo "Retention schedule (once a day)"
if temporal schedule describe --namespace "$namespace" --schedule-id retention >/dev/null 2>&1; then
  echo "  already there"
else
  temporal schedule create --namespace "$namespace" --schedule-id retention \
    --workflow-type retentionWorkflow --task-queue analysis --interval 24h
fi
echo "Done."
