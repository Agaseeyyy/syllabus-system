# Production Docker setup

## Quick start

- `cp .env.example .env` and fill values (incl. `POSTGRES_*`, kept in sync with `DATABASE_URL`)
- `docker compose up -d --build` (Docker reads root `.env` directly — no symlinks needed)
- Local runs only: `ln -s ../.env backend/.env && ln -s ../.env frontend/.env`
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
- Files: prod `backend/uploads` baked from `docker/uploads/` (gitignored) → seeds `uploads` volume on first boot
- Re-restore: `docker compose down -v` → next `up`
- Details: [db-backup/README.md](db-backup/README.md)

## Embeddings

- Model: `Xenova/all-MiniLM-L6-v2` (fp32, ~90 MB) — **not** in the npm package
- First use downloads from Hugging Face → needs internet once per container
- Keep fp32 — stored pgvector vectors were produced by it

## Environment

- Single root `.env` (template: `.env.example`); Compose reads it directly for interpolation and both containers — symlinks exist only so local (non-Docker) runs read the same file
- `DATABASE_URL` derived from `POSTGRES_*` by Compose (local `DATABASE_URL` governs local runs only)
- Build arg `NEXT_PUBLIC_API_URL` fixed to `http://backend:5000` in Compose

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
