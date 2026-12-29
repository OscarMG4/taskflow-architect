#!/usr/bin/env bash
set -euo pipefail
umask 077

readonly BACKUP_DIR=/var/backups/taskflow
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
readonly STAMP

cd "$(dirname "$0")/../.."

dump() {
  local service=$1 database=$2
  local partial="$BACKUP_DIR/$database.partial" file="$BACKUP_DIR/$database-$STAMP.dump"
  docker compose exec -T "$service" pg_dump -U taskflow -Fc "$database" >"$partial"
  mv "$partial" "$file"
  echo "Saved $file"
}

dump db taskflow
dump analytics-db analytics

find /var/backups/taskflow -maxdepth 1 -type f -name '*.dump' -mtime +7 -delete
