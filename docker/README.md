# Docker Dev Environment

Run the full stack (Postgres + backend + frontend) in containers with hot
reload, without installing Node, pnpm, or `nub` on the host.

## Layout

The compose file follows the Docker default name and lives at the repo
root, so plain `docker compose` commands work with no extra flags:

- `docker-compose.yml` — services (Postgres + app)
- `docker/Dockerfile.dev` — dev image (Node 22, pnpm, LibreOffice, Chromium libs)
- `docker/docker-entrypoint.sh` — bootstrap + dev server launcher
- `docker/postgres-init.sql` — enables `vector` and `pg_trgm` extensions
- `.env.example` — environment template
- `docker/README.md` — this file

`.dockerignore` and `.gitattributes` also live at the repo root (Docker
and git require them there).

## Setup

1. Create your env file at the repo root from the template:

   ```bash
   cp .env.example .env
   ```

2. Fill in at minimum:

   - `BETTER_AUTH_SECRET` (any long random string)
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (OAuth sign-in)
   - `LLM_API_KEY` / `LLM_PROVIDER` / `LLM_MODEL` / `CUSTOM_BASE_URL` (AI)

   Database settings are provided by `docker-compose.yml`; leave `DATABASE_URL`
   commented in `.env`.

## Run

```bash
docker compose up -d --build
```

First build installs dependencies, generates the Prisma client, and builds
the shared workspace. On every start the entrypoint syncs the database
schema (`prisma db push`), runs the idempotent seed (programs, curricula,
instructors, templates, courses, syllabi), and starts both dev servers:

- Frontend: http://localhost:3000
- Backend:  http://localhost:5000

Code changes on the host hot-reload into the containers (source is bind
mounted). `node_modules`, the Next build dir, and the generated Prisma
client live in named volumes so host filesystem state does not interfere.

The database uses the `pgvector/pgvector:pg18` image (matching the local PostgreSQL 18.4) because the schema
has `vector(384)` embedding columns. The init script
`docker/postgres-init.sql` enables the `vector` and `pg_trgm` extensions
on first boot.

The image includes LibreOffice Writer (headless) plus Liberation fonts
because the backend converts DOCX to PDF for previews, downloads, and
repository exports via `soffice --convert-to pdf`.

The image also installs the Chromium OS libraries used by the optional
book-sync browser scraper (`cloakbrowser` downloads its own Chromium
binary on first launch). Book sync is off by default
(`ENABLE_BOOK_SYNC=false`); enable it only if you ingest catalog data.

The embedding model (`all-MiniLM-L6-v2`) downloads from Hugging Face on
first use and runs locally via onnxruntime (no external service).

## Rebuilding in dev

Source files hot-reload automatically. For generated artifacts:

```bash
# Prisma schema changed: regenerate client + sync DB
docker compose exec app \
  sh -c "cd /app/backend && pnpm exec prisma generate && pnpm exec prisma db push"

# Shared workspace package changed
docker compose exec app pnpm --filter shared build

# Or just restart the container (entrypoint re-runs all of the above)
docker compose restart app

# Dependencies / Dockerfile changed
docker compose up -d --build
```

## Ports

If the host already runs Postgres, Next, or the backend on the default
ports, override them without editing the file:

```bash
DB_PORT=5433 APP_PORT=3001 BACKEND_PORT=5001 docker compose up -d --build
```

`FRONTEND_URL`, `BETTER_AUTH_URL`, and `NEXT_PUBLIC_API_URL` follow
`APP_PORT`/`BACKEND_PORT` automatically.

## Common commands

```bash
# Stop containers (data volume persists)
docker compose down

# Stop and wipe the Postgres data volume
docker compose down -v

# Rebuild after dependency changes
docker compose up -d --build

# Follow logs
docker compose logs -f app
```

## Notes

- The database schema syncs on container start via `prisma db push`, then
  the idempotent seed runs. The repo's migration history only covers part
  of the schema, so `migrate deploy` is not used.
- The container does not use `nub`; the entrypoint runs `node --watch`
  for the backend and `next dev` for the frontend directly.
- Google OAuth callback points at `http://localhost:3000`, so sign-in works
  from the same machine. For a deployed URL, update `BETTER_AUTH_URL` and
  `FRONTEND_URL` in `.env` and the Google OAuth redirect config.
