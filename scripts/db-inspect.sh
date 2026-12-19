#!/usr/bin/env bash
# Read-only inspection of a database: tables, row counts, foreign keys, applied migrations.
# Usage: DATABASE_URL=postgres://... ./scripts/db-inspect.sh
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X <<'SQL'
\echo '--- tables and exact row counts'
SELECT table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text::int AS rows
FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1;
\echo '--- foreign keys'
SELECT conrelid::regclass AS "table", conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY 1,2;
\echo '--- applied migrations (if any)'
SELECT * FROM schema_migrations ORDER BY 1;
SQL
