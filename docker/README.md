# Production Docker setup

```sh
cp .env.docker.example .env   # set POSTGRES_PASSWORD + BETTER_AUTH_SECRET
docker compose up -d --build  # frontend: http://localhost:3000 (APP_PORT overrides)
```

Backend is internal-only; browser `/api/*` calls are proxied by Next.js. No
Redis/queue/proxy — AI jobs are in-memory, so keep exactly one backend replica.
With TLS terminated in front, set `FRONTEND_URL`/`BETTER_AUTH_URL` to the HTTPS
origin and `AUTH_COOKIE_SECURE=true`.

## Services

| Service | Image | Notes |
|---|---|---|
| `db` | `pgvector/pgvector:pg18` | `vector` + `pg_trgm`; volume at `/var/lib/postgresql` (PG18 `PGDATA` moved) |
| `backend` | built locally (`syllabus-system:prod`) | Express :5000, internal; migrates on start; `uploads` volume |
| `frontend` | same image | Next.js :3000 — the only published port |

## Image build

Four stages: `base` (`node:22-bookworm-slim`, glibc — Alpine/musl cannot run
ONLYOFFICE `x2t`/`docbuilder` or `onnxruntime-node`; gcompat is not enough) →
`deps` (frozen-lockfile install + native-build toolchain) → `build`
(`shared` → `prisma generate` → Next standalone build; `NEXT_PUBLIC_API_URL`
is a build arg since Next evaluates the `/api/*` rewrite at build time) →
`runtime` (non-root `appuser`; ONLYOFFICE extracted from
`docker/vendor/*.deb` with its `allfontsgen` postinst reproduced). LibreOffice
and Chromium libraries from the old dev image are intentionally absent.

Tip: a plain `chown -R` on `/app` duplicates the whole `node_modules` layer —
the Dockerfile uses `COPY --chown` instead. Run `docker builder prune -f`
occasionally; multi-stage builds shrink the image, not the build cache.

## Migrations, seeding, first-boot restore

The backend entrypoint runs `prisma migrate deploy` on every start
(idempotent; `RUN_MIGRATIONS=false` to opt out). The destructive seed is
never run. On first init (empty `pgdata` volume) only,
`docker/db-init/01-restore-prod.sh` auto-restores the newest prod dump from
`docker/db-backup/` (gitignored); restarts/rebuilds never re-restore. Details:
[`docker/db-backup/README.md`](db-backup/README.md).

## Embedding model

`Xenova/all-MiniLM-L6-v2` via `@huggingface/transformers`. The weights are
**not** in the npm package: the first embedding downloads ~90 MB (fp32) from
Hugging Face into the package cache, so that call needs outbound access.
Do not switch to a quantized variant — stored pgvector vectors are fp32.

## Environment

See `.env.docker.example`. Compose derives `DATABASE_URL` from `POSTGRES_*`;
`BETTER_AUTH_SECRET` is shared by both apps. Local runs read `backend/.env` +
`frontend/.env`, Docker reads root `.env` — keep them aligned:

```sh
python3 docker/env-align.py --check   # verify shared values agree (no secrets printed)
python3 docker/env-align.py           # regenerate root .env from backend/frontend
```

## Commands

```sh
docker compose logs -f backend frontend
docker compose ps
docker compose exec backend pdftotext -v
docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c '\dx'
docker compose down        # volumes preserved
docker compose down -v     # also wipes DB data + uploads (next up re-restores prod dump)
curl -i http://localhost:3000/api/auth/get-session
```
