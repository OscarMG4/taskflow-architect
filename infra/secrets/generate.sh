#!/bin/sh
# Creates the local secrets on first start, so the repository ships none.
# Existing files are kept: the database only accepts the password it was created with.
set -eu

for name in "$@"; do
  file="/run/secrets/$name"
  if [ ! -s "$file" ]; then
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$file.tmp"
    chmod 444 "$file.tmp"
    mv "$file.tmp" "$file"
    echo "Generated $name"
  fi
done
