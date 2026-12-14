# Database backups

Prod dumps (`pg_dump -Fc`, custom format) from the prod VPS (`my oracle vps`,
container `postgres`). **Gitignored** — production data must never be committed.

| File | Source DB | Size | Taken |
|---|---|---|---|
| `syllabus-prod-20261215.dump` | `cspc_sam_migrated` (live prod) | 216 MB | 2026-12-15 |

MD5: `8164e81ba7c9db73255f3a26946a7724`

## Restore on first `docker compose up`

`docker-compose.yml` mounts this dir at `/backups` and
`docker/db-init/01-restore-prod.sh` at `/docker-entrypoint-initdb.d`. On first
init (empty volume) the newest `syllabus-prod-*.dump` restores into
`$POSTGRES_DB` automatically; the dump carries `_prisma_migrations` (32), so
the backend's `migrate deploy` is a no-op. Rebuilds/restarts never re-restore —
init scripts run only on an empty data dir.

Re-restore from scratch:

```sh
docker compose down -v
docker compose up -d --build
```

## Manual restore into a running stack

```sh
docker compose exec -T db pg_restore --clean --if-exists \
  --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  /backups/syllabus-prod-20261215.dump
```

## Fresh backup from prod (via XPipe, `my oracle vps`)

```sh
docker exec postgres sh -c 'pg_dump -U $POSTGRES_USER -d cspc_sam_migrated -Fc --no-owner --no-privileges -f /tmp/syllabus-prod-YYYYMMDD.dump'
docker cp postgres:/tmp/syllabus-prod-YYYYMMDD.dump ~/syllabus-prod-YYYYMMDD.dump
# then transfer the file into this directory
```
