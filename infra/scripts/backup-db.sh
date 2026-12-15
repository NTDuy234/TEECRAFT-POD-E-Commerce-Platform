#!/usr/bin/env bash
set -euo pipefail

# NFR-12 Database Backup Script for TeeCraft PostgreSQL (35 tables)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
BACKUP_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUP_DIR"

PG_USER="${POSTGRES_USER:-teecraft}"
PG_DB="${POSTGRES_DB:-teecraft_db}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="$BACKUP_DIR/teecraft_${PG_DB}_${TIMESTAMP}.sql.gz"

cd "$ROOT_DIR"
docker compose exec -T postgres pg_dump -U "$PG_USER" -d "$PG_DB" --clean --if-exists | gzip > "$OUT_FILE"
echo "Backup saved: $OUT_FILE"
