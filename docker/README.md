# Production Docker setup

## Quick start

- Ensure `backend/.env` sets `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` (see `backend/.env.example`)
- `docker compose --env-file backend/.env up -d --build`
- Every compose command needs `--env-file backend/.env` (interpolation) — tip: `alias dc='docker compose --env-file backend/.env'`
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
- Base: `node:22-bookworm-slim` (glibc, required by ONLYOFFICE + `onnxruntime-node` binaries)
- `NEXT_PUBLIC_API_URL` is a build arg (Next evaluates the `/api/*` rewrite at build time)
- ONLYOFFICE from `docker/vendor/*.deb`; `allfontsgen` postinst reproduced
- Size tips: `COPY --chown` (plain `chown -R` duplicates `node_modules`); `docker builder prune -f` clears build cache

## DB lifecycle

- Entrypoint: `prisma migrate deploy` on every backend start (`RUN_MIGRATIONS=false` opts out)
- Seed: never runs
- First init only: prod dump auto-restores (`docker/db-init/`) — rebuilds/restarts untouched
- Re-restore: `dc down -v` → next `up`
- Details: [db-backup/README.md](db-backup/README.md)

## Embeddings

- Model: `Xenova/all-MiniLM-L6-v2` (fp32, ~90 MB) — **not** in the npm package
- First use downloads from Hugging Face → needs internet once per container
- Keep fp32 — stored pgvector vectors were produced by it

## Environment

- No root `.env` — interpolation reads `backend/.env`; containers get their own file (`backend/.env` / `frontend/.env`)
- `DATABASE_URL` derived from `POSTGRES_*` by Compose (local `DATABASE_URL` in `backend/.env` governs local runs only)
- Build arg `NEXT_PUBLIC_API_URL` fixed to `http://backend:5000` in Compose
- `BETTER_AUTH_SECRET` + `AUTH_COOKIE_SECURE` must match in both env files, check/sync:
  - `python3 docker/env-align.py` (check) · `--sync-secret` (backend → frontend, no secrets printed)

## Commands

```sh
dc logs -f backend frontend   # dc = alias above; or spell out --env-file backend/.env
dc ps
dc exec backend pdftotext -v
dc exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c '\dx'
dc down        # volumes preserved
dc down -v     # wipes DB + uploads (next up re-restores prod dump)
curl -i http://localhost:3000/api/auth/get-session
```
