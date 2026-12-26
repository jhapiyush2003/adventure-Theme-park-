#!/usr/bin/env bash
# Backs up a PostgreSQL database to a timestamped custom-format dump.
# Usage: SOURCE_DATABASE_URL=postgres://... ./scripts/db-backup.sh [output_dir]
# Reads the URL from the environment only, so it never lands in shell history or the repo.
set -euo pipefail
: "${SOURCE_DATABASE_URL:?Set SOURCE_DATABASE_URL (e.g. your Neon connection string)}"
out="${1:-./backups}"; mkdir -p "$out"; chmod 700 "$out"
file="$out/adventure-world-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges --file "$file" "$SOURCE_DATABASE_URL"
pg_restore --list "$file" >/dev/null && echo "Backup OK and readable: $file"
echo "Treat this file as sensitive (it contains customer data). Do not commit it."
