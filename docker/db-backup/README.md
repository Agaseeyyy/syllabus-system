# Database backups

Production dumps (`pg_dump -Fc`, custom format) taken from the prod VPS
(`my oracle vps`, container `postgres`, database `cspc_sam_migrated`).

| File | Source DB | Size | Taken |
|---|---|---|---|
| `syllabus-prod-20261215.dump` | `cspc_sam_migrated` (live prod) | 216 MB | 2026-12-15 |
| `cspc-sam-legacy-20261215.dump` | `cspc_sam` (legacy copy) | 82 MB | 2026-12-15 |

MD5 `syllabus-prod-20261215.dump`: `8164e81ba7c9db73255f3a26946a7724`

These files are **gitignored** — production data must never be committed.

## Restore on first `docker compose up`

`docker-compose.yml` mounts this directory at `/backups` and
`docker/db-init/01-restore-prod.sh` at `/docker-entrypoint-initdb.d`.
On first init (empty `pgdata` volume) the newest `syllabus-prod-*.dump` is
restored automatically into `$POSTGRES_DB`. The dump includes the
`_prisma_migrations` history (32 migrations), so the backend entrypoint's
`prisma migrate deploy` is a no-op afterwards.

To re-restore from scratch:

```sh
docker compose down -v   # wipes the local volume only
docker compose up -d --build
```

## Manual restore into a running stack

```sh
docker compose exec -T db pg_restore --clean --if-exists \
  --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  /backups/syllabus-prod-20261215.dump
```

## Taking a fresh backup from prod

Via XPipe, on `my oracle vps`:

```sh
docker exec postgres sh -c 'pg_dump -U $POSTGRES_USER -d cspc_sam_migrated -Fc --no-owner --no-privileges -f /tmp/syllabus-prod-YYYYMMDD.dump'
docker cp postgres:/tmp/syllabus-prod-YYYYMMDD.dump ~/syllabus-prod-YYYYMMDD.dump
# then transfer ~/syllabus-prod-YYYYMMDD.dump to this directory
```
