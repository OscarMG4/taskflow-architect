#!/usr/bin/env bash
# Breaks each dependency while tasks are being created and checks the report after every failure.
# Usage: docker compose up -d --build --wait && ./scripts/demo-resilience.sh
set -euo pipefail

cd "$(dirname "$0")/.."
API="http://127.0.0.1:${API_PORT:-3000}"
EMAIL="demo-$(date +%s)-$RANDOM@example.com"
CREDENTIALS="{\"email\":\"$EMAIL\",\"password\":\"demo-password\"}"
TOKEN=none
PENDING=0
COMPLETED=0

trap 'compose start rabbitmq worker analytics-db' EXIT

compose() { docker compose "$@" >/dev/null 2>&1; }

step() { printf '\n==> %s\n' "$*"; }

call() {
  curl --silent --show-error --fail-with-body --max-time 10 \
    -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' "$@"
}

field() { sed -E "s/.*\"$1\":\"([^\"]+)\".*/\1/"; }

create_tasks() {
  local id
  for ((i = 0; i < $1; i++)); do
    id=$(call "$API/tasks" -d '{"title":"Demo"}' | field id)
    if ((i < $2)); then
      call -X PATCH "$API/tasks/$id/status" -d '{"status":"completed"}' >/dev/null
    fi
  done
  PENDING=$((PENDING + $1 - $2))
  COMPLETED=$((COMPLETED + $2))
  echo "Created $1 tasks, completed $2"
}

# messages are processed in order, so a new report includes every earlier change
check_report() {
  local id csv="" attempt
  id=$(call "$API/reports" -d '{"format":"csv"}' | field id)
  for ((attempt = 0; attempt < 60; attempt++)); do
    if csv=$(call "$API/reports/$id" 2>/dev/null); then break; fi
    sleep 0.5
  done
  if grep -qx "pending,$PENDING" <<<"$csv" && grep -qx "completed,$COMPLETED" <<<"$csv"; then
    echo "OK: the report shows $PENDING pending and $COMPLETED completed"
  else
    printf 'FAILED: expected %s pending and %s completed, got:\n%s\n' "$PENDING" "$COMPLETED" "$csv"
    exit 1
  fi
}

call "$API/auth/register" -d "$CREDENTIALS" >/dev/null
TOKEN=$(call "$API/auth/login" -d "$CREDENTIALS" | field token)

step "Everything running"
create_tasks 2 1
check_report

for service in worker rabbitmq analytics-db; do
  step "$service stopped"
  compose stop "$service"
  create_tasks 3 1
  compose start "$service"
  echo "$service started again"
  check_report
done

step "Every event of the system delivered a second time"
docker compose exec -T db psql -qU taskflow -c 'UPDATE outbox SET published_at = NULL'
check_report

step "Nothing was lost and nothing was counted twice"
