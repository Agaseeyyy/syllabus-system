# Production Docker setup

Runs the full stack with a single command:

```sh
cp .env.docker.example .env
# edit .env: set at least POSTGRES_PASSWORD and BETTER_AUTH_SECRET
docker compose up -d --build
```

The frontend is available at `http://localhost:3000` (override the host port
with `APP_PORT`). The backend is internal only; all browser `/api/*` calls are
proxied by Next.js to the `backend` service.

## Services

| Service | Image | Notes |
| --- | --- | --- |
| `db` | `pgvector/pgvector:pg18` | Needed for the `vector` and `pg_trgm` extensions; data volume at `/var/lib/postgresql` (PG18 moved `PGDATA` to `/var/lib/postgresql/18/docker`) |
| `backend` | built locally, tag `syllabus-system:prod` | Express on port 5000, internal only; applies Prisma migrations on start; uploads in the `uploads` volume |
| `frontend` | same image | Next.js on port 3000, the only published port |

There is no Redis, queue, mail service or reverse proxy. AI jobs are kept in
memory, so keep exactly one backend replica. If you terminate TLS in front of
the app, set `FRONTEND_URL`/`BETTER_AUTH_URL` to the public HTTPS origin and
`AUTH_COOKIE_SECURE=true`.

## Image build

`Dockerfile` has four stages:

1. `base` — `node:22-bookworm-slim` (glibc), pnpm 10.33.2, Poppler (`pdftotext`),
   fonts, OpenSSL and archive tools.
2. `deps` — frozen-lockfile install, with a build toolchain for native modules.
3. `build` — `shared` → `prisma generate` → Next.js build. `NEXT_PUBLIC_API_URL`
   is a build argument because Next.js evaluates the `/api/*` rewrite at build
   time. The default value, `http://backend:5000`, is reachable on the Compose
   network. Next.js uses `output: "standalone"`, so only its traced runtime
   dependencies and static assets are copied into the final image.
4. `runtime` — production artifacts, non-root user `appuser`, and ONLYOFFICE
   DocumentBuilder extracted from `docker/vendor/` into
   `/opt/onlyoffice/documentbuilder-9.4`.

The `.deb` is included in the repo so builds do not depend on a host path. Its
postinst is reproduced in the Dockerfile (the `allfontsgen` step) instead of
registering it with dpkg. `DOCBUILDER_PATH`, `X2T_PATH`, `DOCBUILDER_LIB_DIR`
and `LD_LIBRARY_PATH` point the application at that tree.

Debian slim is deliberate: Alpine/musl was tested and cannot run the glibc
ONLYOFFICE binaries (`x2t`, `allfontsgen`) or `onnxruntime-node`, which the
local embedding model requires. gcompat and symbol shims are not enough; both
fail with thread/runtime errors.

LibreOffice and Chromium libraries from the old dev image are intentionally
absent: DOCX-to-PDF now uses `x2t`, and `cloakbrowser` is no longer used.

## Migrations and seeding

On every backend start the entrypoint runs `pnpm --filter backend exec prisma
migrate deploy` before launching the server. This is idempotent and covers the
`vector`/`pg_trgm` extensions from `0_baseline`. Set `RUN_MIGRATIONS=false` in
`.env` if you manage schema changes yourself.

The destructive seed is never run. It requires `ALLOW_DATABASE_WIPE=yes-i-am-sure`
and is not part of this setup.

## Production backup / first-boot restore

`docker/db-backup/` holds `pg_dump` custom-format dumps of the production
database (taken 2026-12-15 from the VPS container `postgres`, database
`cspc_sam_migrated`). They are gitignored. On first init (empty `pgdata`
volume), `docker/db-init/01-restore-prod.sh` automatically restores the
newest `syllabus-prod-*.dump` before the backend starts, so a single
`docker compose up -d --build` boots with production data. The restored
`_prisma_migrations` history (32 migrations) makes the entrypoint's
`migrate deploy` a no-op. See `docker/db-backup/README.md` for details,
manual restore, and how to take a fresh backup.

## Embedding model

The app uses `Xenova/all-MiniLM-L6-v2` locally through `@huggingface/transformers`.
The npm package contains only runtime code, not the weights, so the first
embedding call downloads about 90 MB of ONNX/tokenizer files from Hugging Face
into transformers.js's cache (under `node_modules/.pnpm/@huggingface+transformers@*/node_modules/@huggingface/transformers/.cache`). Later calls reuse the cache. This means the first book search or
AI guard that needs embeddings requires outbound access to huggingface.co.
The cache lives in the container filesystem, so it is downloaded again if the
backend container is recreated.

If you later need the container to run fully offline, warm the cache once:

```sh
docker compose exec backend node -e \
  "require('@huggingface/transformers').pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{dtype:'fp32'}).then(()=>console.log('cached'))"
```

…then commit the result as a new image (`docker commit`) or add a prefetch step
to the `build` stage. Do not switch to a quantized variant: the vectors stored
in pgvector were produced by the fp32 model.

## Useful commands

```sh
docker compose logs -f backend frontend
docker compose ps
docker compose exec backend sh          # inspect inside the app container
docker compose exec db psql -U syllabus -d syllabus -c '\dx'
docker compose down                     # data volumes are preserved
docker compose down -v                  # also removes DB data and uploads
```

## Verification checklist

```sh
docker compose config -q
docker compose up -d --build
docker compose exec backend pdftotext -v
docker compose exec -T backend sh -c \
  'T=/opt/onlyoffice/documentbuilder-9.4; LD_LIBRARY_PATH=$T $T/x2t $T/empty/new.docx /tmp/out.pdf; stat -c %s /tmp/out.pdf'
docker compose exec db psql -U syllabus -d syllabus -c "SELECT extname FROM pg_extension ORDER BY 1"
curl -i http://localhost:3000/api/auth/get-session
```

The `x2t` check should print a non-zero PDF size. If it fails, check
`docker compose exec backend ldd $X2T_PATH` for `not found` entries or missing
font packages.

## Environment variables

See `.env.docker.example` for every variable that must be supplied. The Compose
file derives `DATABASE_URL` from `POSTGRES_USER`/`POSTGRES_PASSWORD`/
`POSTGRES_DB`; do not set it manually. `BETTER_AUTH_SECRET` must be identical
for backend and frontend (both read it from the same `.env`).

### Keeping local and Docker env in sync (drift)

Local runs read `backend/.env` and `frontend/.env`; Docker reads the root
`.env`. The shared values that must agree everywhere are
`BETTER_AUTH_SECRET` and `AUTH_COOKIE_SECURE`. Use the helper script instead
of copying secrets by hand (it never prints secret values):

```sh
python3 scripts/env-align.py --check   # verify the shared values agree
python3 scripts/env-align.py           # regenerate root .env from backend/frontend
```

Workflow when rotating a secret: set the new value in `backend/.env`, copy it
to `frontend/.env`, then run the sync command above and `--check` again.
