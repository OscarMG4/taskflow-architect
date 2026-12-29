#!/bin/sh
# Existing secrets are kept: the database only accepts the password it was created with.
set -eu

generate() {
  file="/secrets/all/$1"
  if [ ! -s "$file" ]; then
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$file.tmp"
    chmod 444 "$file.tmp"
    mv "$file.tmp" "$file"
    echo "Generated $1"
  fi
}

# each service only receives the secrets it uses
give() {
  secret=$1
  shift
  generate "$secret"
  for service in "$@"; do
    cp -p "/secrets/all/$secret" "/secrets/$service/$secret.tmp"
    mv "/secrets/$service/$secret.tmp" "/secrets/$service/$secret"
  done
}

give db_password db api
give jwt_secret api
give analytics_db_password analytics-db worker
give rabbitmq_password rabbitmq api worker
