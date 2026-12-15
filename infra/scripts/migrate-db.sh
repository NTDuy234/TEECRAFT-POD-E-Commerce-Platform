#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS_DIR="$ROOT_DIR/infra/postgres/migrations"
DB_URL="${DATABASE_URL:-postgresql://teecraft:teecraft_dev_password@localhost:5432/teecraft_db}"

echo "Applying SQL migrations to PostgreSQL..."
psql "$DB_URL" -v ON_ERROR_STOP=1 -c "
CREATE TABLE IF NOT EXISTS schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);"

for file in "$MIGRATIONS_DIR"/*.sql; do
  [ -e "$file" ] || continue
  base="$(basename "$file")"
  already="$(psql "$DB_URL" -tAc "SELECT 1 FROM schema_migrations WHERE filename = '$base'")"
  if [ "$already" = "1" ]; then
    echo "  [skip] $base (already applied)"
  else
    echo "  [apply] $base"
    psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$file"
    psql "$DB_URL" -v ON_ERROR_STOP=1 -c "INSERT INTO schema_migrations (filename) VALUES ('$base');"
  fi
done

echo "All migrations complete."
