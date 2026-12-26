#!/usr/bin/env bash
# Copies a database (e.g. Neon) into a NEW, EMPTY target database (e.g. Render PostgreSQL),
# then verifies row counts table by table. The source is only ever READ; it is never modified or deleted,
# so Neon remains your rollback until you decide otherwise.
#
# Run only after you have (1) taken a backup with db-backup.sh and (2) authorised the migration.
# Usage:
#   SOURCE_DATABASE_URL=postgres://...neon... TARGET_DATABASE_URL=postgres://...render-external... \
#   CONFIRM_MIGRATE=yes ./scripts/db-migrate-to-render.sh
set -euo pipefail
: "${SOURCE_DATABASE_URL:?}"; : "${TARGET_DATABASE_URL:?}"
[ "${CONFIRM_MIGRATE:-}" = "yes" ] || { echo "Refusing to run: set CONFIRM_MIGRATE=yes to confirm you authorised this."; exit 1; }
[ "$SOURCE_DATABASE_URL" != "$TARGET_DATABASE_URL" ] || { echo "Source and target are identical."; exit 1; }

n=$(psql "$TARGET_DATABASE_URL" -Atqc "select count(*) from information_schema.tables where table_schema='public'")
[ "$n" = "0" ] || { echo "Target already has $n tables. Use an empty database to avoid overwriting data."; exit 1; }

tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
pg_dump --format=custom --no-owner --no-privileges --file "$tmp/src.dump" "$SOURCE_DATABASE_URL"
pg_restore --no-owner --no-privileges --exit-on-error --dbname "$TARGET_DATABASE_URL" "$tmp/src.dump"

count_sql="select table_name||'='||(xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I', table_name), false, true, '')))[1]::text from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1"
diff <(psql "$SOURCE_DATABASE_URL" -Atqc "$count_sql") <(psql "$TARGET_DATABASE_URL" -Atqc "$count_sql") \
  && echo "VERIFIED: every table has identical row counts in source and target." \
  || { echo "MISMATCH between source and target row counts (diff above). Do not switch over."; exit 2; }

# Keep serial sequences ahead of migrated IDs so new rows do not collide.
psql "$TARGET_DATABASE_URL" -v ON_ERROR_STOP=1 -qc "
DO \$\$ DECLARE r record; BEGIN
  FOR r IN SELECT format('SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 1))', pg_get_serial_sequence(quote_ident(t.table_name), c.column_name), c.column_name, t.table_name) AS q
           FROM information_schema.tables t JOIN information_schema.columns c ON c.table_name=t.table_name AND c.table_schema='public'
           WHERE t.table_schema='public' AND pg_get_serial_sequence(quote_ident(t.table_name), c.column_name) IS NOT NULL
  LOOP EXECUTE r.q; END LOOP; END \$\$;"
echo "Sequences reset. Next: point the backend's DATABASE_URL at the target, test, and keep the source until you are satisfied."
