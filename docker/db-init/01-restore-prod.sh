#!/bin/sh
# Runs once, on first database init (empty PGDATA), via the postgres image's
# /docker-entrypoint-initdb.d mechanism. Restores the newest production dump
# found in /backups (mounted from docker/db-backup/) into $POSTGRES_DB.
#
# If no dump is present the database is left empty and the backend entrypoint
# will create the schema via `prisma migrate deploy` (fresh-install path).
set -e

DUMP=$(ls -t /backups/syllabus-prod-*.dump 2>/dev/null | head -1)

if [ -z "$DUMP" ]; then
  echo "[restore] No /backups/syllabus-prod-*.dump found — skipping restore (fresh schema via migrations)."
  exit 0
fi

echo "[restore] Restoring $DUMP into database $POSTGRES_DB ..."
pg_restore --no-owner --no-privileges --exit-on-error \
  -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$DUMP"
echo "[restore] Restore complete."
