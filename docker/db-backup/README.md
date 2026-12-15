# Database Snapshot for ICTU Deployment

- Source: prod VPS (`agaseeyyy-oracle-vps`, container `postgres`, DB `cspc_sam_migrated`)
- Format: `pg_dump -Fc` (custom)
- **Gitignored** - production data, never commit

## Current dump

- `syllabus-prod-20261215.dump` — 216 MB · 2026-12-15
- MD5: `8164e81ba7c9db73255f3a26946a7724`
- `syllabus-uploads-20261215.tar.gz` — `backend/uploads` (17 template files, 17 MB) · MD5 `8076b86e4227605137b28eee100eff9c` — extracted to `docker/uploads/`, baked into the image

## Restore

- First `docker compose up` (empty volume): auto-restored via `docker/db-init/`
- Dump carries `_prisma_migrations` (32) → backend `migrate deploy` is a no-op
- Rebuilds/restarts never re-restore (init scripts run on empty data dir only)
- Re-restore from scratch:

```sh
docker compose down -v
docker compose up -d --build
```

- Manual restore into a running stack:

```sh
docker compose exec -T db pg_restore --clean --if-exists \
  --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  /backups/syllabus-prod-20261215.dump
```

## New backup (via XPipe/SSH/Any Server management tool)

```sh
docker exec postgres sh -c 'pg_dump -U $POSTGRES_USER -d cspc_sam_migrated -Fc --no-owner --no-privileges -f /tmp/syllabus-prod-YYYYMMDD.dump'
docker cp postgres:/tmp/syllabus-prod-YYYYMMDD.dump ~/syllabus-prod-YYYYMMDD.dump
# transfer the file into this directory
```
