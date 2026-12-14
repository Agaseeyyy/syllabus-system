# Production Docker setup

## Quick start

- `cp .env.docker.example .env` — set `POSTGRES_PASSWORD` + `BETTER_AUTH_SECRET`
- `docker compose up -d --build`
- Frontend: `http://localhost:3000` (`APP_PORT` overrides)
- Backend: internal only — browser `/api/*` proxied by Next.js

## Services

- `db` — `pgvector/pgvector:pg18` · `vector` + `pg_trgm` · volume `/var/lib/postgresql` (PG18 `PGDATA` moved there)
- `backend` — Express :5000 · migrates on start · `uploads` volume
- `frontend` — Next.js :3000 · only published port · standalone output

## Notes

- No Redis/queue/proxy — AI jobs are in-memory → exactly 1 backend replica
- TLS terminated in front → HTTPS `FRONTEND_URL`/`BETTER_AUTH_URL` + `AUTH_COOKIE_SECURE=true`

## Build

- Stages: `base` → `deps` → `build` → `runtime`
- Base: `node:22-bookworm-slim` (glibc) — Alpine/musl breaks ONLYOFFICE `x2t`/`docbuilder` + `onnxruntime-node`
- `NEXT_PUBLIC_API_URL` is a build arg (Next evaluates the `/api/*` rewrite at build time)
- ONLYOFFICE from `docker/vendor/*.deb`; `allfontsgen` postinst reproduced
- No LibreOffice/Chromium libs — replaced by `x2t`
- Size tips: `COPY --chown` (plain `chown -R` duplicates `node_modules`); `docker builder prune -f` clears build cache

## DB lifecycle

- Entrypoint: `prisma migrate deploy` on every backend start (`RUN_MIGRATIONS=false` opts out)
- Seed: never runs
- First init only: prod dump auto-restores (`docker/db-init/`) — rebuilds/restarts untouched
- Re-restore: `docker compose down -v` → next `up`
- Details: [db-backup/README.md](db-backup/README.md)

## Embeddings

- Model: `Xenova/all-MiniLM-L6-v2` (fp32, ~90 MB) — **not** in the npm package
- First use downloads from Hugging Face → needs internet once per container
- Keep fp32 — stored pgvector vectors were produced by it

## Environment

- Template: `.env.docker.example`
- `DATABASE_URL` derived from `POSTGRES_*` by Compose — don't set manually
- `BETTER_AUTH_SECRET` shared by backend + frontend
- Local (`backend/.env`, `frontend/.env`) vs Docker (root `.env`) — check drift:
  - `python3 docker/env-align.py --check`
  - `python3 docker/env-align.py` (regenerate root `.env`, no secrets printed)

## Commands

```sh
docker compose logs -f backend frontend
docker compose ps
docker compose exec backend pdftotext -v
docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c '\dx'
docker compose down        # volumes preserved
docker compose down -v     # wipes DB + uploads (next up re-restores prod dump)
curl -i http://localhost:3000/api/auth/get-session
```
