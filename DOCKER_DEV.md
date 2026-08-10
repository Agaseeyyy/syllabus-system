# Docker Dev Environment

Run the full stack (Postgres + backend + frontend) in containers with hot
reload, without installing Node, pnpm, or `nub` on the host.

## Prerequisites

- Docker with Compose v2 (Docker Desktop or `docker compose` plugin)
- A copy of this repo (clone or copy the folder)

## Setup

1. Create your env file from the template:

   ```bash
   cp .env.docker.example .env
   ```

2. Fill in at minimum:

   - `BETTER_AUTH_SECRET` (any long random string)
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (OAuth sign-in)
   - `LLM_API_KEY` / `LLM_PROVIDER` / `LLM_MODEL` / `CUSTOM_BASE_URL` (AI)

   Database settings are provided by the compose file; leave
   `DATABASE_URL` commented in `.env`.

## Run

```bash
docker compose -f docker-compose.dev.yml up --build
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

The database uses the `pgvector/pgvector:pg16` image because the schema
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

## Ports

If the host already runs Postgres, Next, or the backend on the default
ports, override them without editing the file:

```bash
DB_PORT=5433 APP_PORT=3001 BACKEND_PORT=5001 \
  docker compose -f docker-compose.dev.yml up --build
```

`FRONTEND_URL`, `BETTER_AUTH_URL`, and `NEXT_PUBLIC_API_URL` follow
`APP_PORT`/`BACKEND_PORT` automatically.

## Common commands

```bash
# Stop containers (data volume persists)
docker compose -f docker-compose.dev.yml down

# Stop and wipe the Postgres data volume
docker compose -f docker-compose.dev.yml down -v

# Rebuild after dependency changes
docker compose -f docker-compose.dev.yml up --build

# Follow logs
docker compose -f docker-compose.dev.yml logs -f app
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
