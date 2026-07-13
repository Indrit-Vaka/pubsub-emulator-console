#!/bin/sh
# Seed the Pub/Sub emulator with demo topics and subscriptions so the console
# has something to show on first run.
#
#   PUBSUB_EMULATOR_HOST=localhost:8086 PROJECT=demo sh scripts/seed.sh
#
# Defaults target a local emulator on localhost:8086, project "demo".
set -e

HOST="${PUBSUB_EMULATOR_HOST:-localhost:8086}"
PROJECT="${PROJECT:-demo}"
BASE="http://${HOST}/v1/projects/${PROJECT}"

echo "Waiting for emulator at ${HOST}..."
i=0
until curl -sf -o /dev/null "${BASE}/topics"; do
  i=$((i + 1))
  [ "$i" -ge 30 ] && { echo "emulator not reachable at ${HOST}"; exit 1; }
  sleep 1
done

echo "Seeding project '${PROJECT}'..."

create_topic() {
  curl -sf -o /dev/null -X PUT "${BASE}/topics/$1" \
    && echo "  topic: $1" || echo "  topic: $1 (already exists)"
}

create_sub() {
  curl -sf -o /dev/null -X PUT "${BASE}/subscriptions/$1" \
    -H 'Content-Type: application/json' \
    -d "{\"topic\":\"projects/${PROJECT}/topics/$2\"}" \
    && echo "  sub:   $1 -> $2" || echo "  sub:   $1 (already exists)"
}

for t in orders payments user-events analytics; do create_topic "$t"; done
create_sub orders-worker orders
create_sub payments-processor payments
create_sub analytics-sink analytics

echo "Done."
