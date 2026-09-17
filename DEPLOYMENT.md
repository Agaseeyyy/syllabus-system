# Deployment Guide

This repository includes an automated CI/CD pipeline using GitHub Actions to deploy updates directly to your VPS on every push to `main`.

## GitHub Repository Secrets

Configure the following secrets in GitHub under **Settings > Secrets and variables > Actions** under the **Secrets** tab (click **New repository secret**, do not use the Variables tab):

| Secret Name       | Required | Description                                  | Example / Default                       |
| ----------------- | -------- | -------------------------------------------- | --------------------------------------- |
| `VPS_HOST`        | **Yes**  | Public IP address or domain name of your VPS | `138.2.84.179`                          |
| `VPS_USERNAME`    | **Yes**  | SSH user on your VPS                         | `ubuntu`                                |
| `VPS_SSH_KEY`     | **Yes**  | Private SSH key (PEM / OpenSSH format)       | Content of your private key file        |
| `VPS_PORT`        | No       | SSH port (defaults to 22)                    | `22`                                    |
| `VPS_DEPLOY_PATH` | No       | Full repository directory path on your VPS   | `/home/ubuntu/projects/syllabus-system` |
| `VPS_PASSPHRASE`  | No       | Passphrase for private SSH key if encrypted  | (leave blank if unencrypted)            |

## How the Deployment Works

When commits are pushed to the `main` branch (or triggered manually via `workflow_dispatch`):

1. GitHub Actions connects to your VPS using `appleboy/ssh-action` over SSH.
2. The environment loads Node.js (via NVM or system), pnpm, and pm2.
3. The latest commits are fetched and hard-reset to `origin/main`.
4. Dependencies are installed (`pnpm install`).
5. Shared workspace package is built (`pnpm --filter shared build`).
6. Prisma client is regenerated and pending migrations are applied (`pnpm --filter backend exec prisma generate && prisma migrate deploy`).
7. Frontend Next.js application is built for production (`pnpm --filter frontend build`).
8. The PM2 process (`syllabus-system`) is restarted and saved.

## Manual Deployment

To run deployment manually on the VPS:

```bash
cd /home/ubuntu/projects/syllabus-system
git pull origin main
pnpm install
pnpm --filter shared build
pnpm --filter backend exec prisma generate
pnpm --filter backend exec prisma migrate deploy
pnpm --filter frontend build
pm2 restart syllabus-system
pm2 save
```

## One-time: switching a production database to `migrate deploy`

`prisma migrate deploy` applies migrations from `backend/prisma/migrations`
and records them in the `_prisma_migrations` journal. Neither database has
a journal it can trust:

- **VPS** was built entirely with `prisma db push`, so it has no
  `_prisma_migrations` table at all. `db push` also cannot create `GENERATED`
  columns, so its `book_chunk.searchVector` is a plain empty column and the
  keyword half of hybrid search matches nothing.
- **Local** has a journal that lies: 6 of its 20 entries were marked applied
  without ever executing (including `20260712000000_add_book_trgm_indexes`,
  whose trigram indexes are therefore missing locally too).

Neither history is replayable, and patching either journal would preserve
those lies.

So we do not adopt the old history at all. We rebuild the database from a
single consolidated `0_baseline` migration (generated with
`prisma migrate diff --from-empty --to-schema`, plus the raw SQL Prisma
cannot express), then restore the data into it. The 17 old migrations were
deleted once `0_baseline` was confirmed to contain every construct they
defined, including the three raw-SQL ones listed below. They remain
recoverable from git history at commit `e7333a2e`.

The whole cutover was rehearsed end to end against a scratch copy of this
database: 23 tables rebuilt, row counts identical on every table (including
158,438 `book_chunk` rows with embeddings and search vectors intact), and
`migrate status` reporting "Database schema is up to date!".

It was then rehearsed a second time against a copy of the actual VPS
production database (`pg_dump` transferred from the VPS, sha256 verified),
which is in a different and worse state than local: no `_prisma_migrations`
table at all, no `pg_trgm` extension, no trigram or GIN indexes, and a
`searchVector` column that is a plain empty tsvector rather than a GENERATED
one. That rehearsal reproduced the failure described in step 5, fixed it,
and ended with 29,390 of 29,390 vectors populated, full-text search
returning 2,895 hits for a test query, `migrate status` clean, and 98/99
backend tests passing (the one failure is pre-existing, see below).

Run this **once** on the production database. `pg_dump` first, every time.

On the VPS, Postgres runs in the `postgres` Docker container and `psql` is
not on the host PATH. Run the `psql` / `pg_dump` / `pg_restore` commands
through the container instead, e.g. `docker exec postgres psql ...`. The
dump file is written inside the container's filesystem, so copy it out with
`docker cp` before restoring from a host path (or run the whole restore from
inside the container). The container has all three tools at `/usr/bin`.

Node and pnpm are also not on the default (non-login) PATH on the VPS, and
`bash -lc` does not load them either. Prefix every command block with:

```bash
export PATH="/home/ubuntu/.nvm/versions/node/v22.23.2/bin:$PATH"
```

The VPS has Prisma 7.8.0, matching local.

```bash
cd /home/ubuntu/projects/syllabus-system/backend
export DATABASE_URL="postgresql://USER:PASS@HOST:5432/DBNAME"

# 1. Back up. Non-negotiable. Verify it is non-empty before continuing.
pg_dump "$DATABASE_URL" -F c -f /tmp/pre-cutover-$(date +%Y%m%d).dump
ls -l /tmp/pre-cutover-*.dump

# 2. Take the app out of the deploy rotation now (stop PM2, or hold deploys).
#    Steps 4-6 rebuild the database; writes during that window are lost.

# 3. Confirm the baseline really matches this database before touching it.
#    Expected: only the constructs Prisma cannot model (see the list below).
prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma

# 4. Rebuild the schema from the baseline into a FRESH database, and mark
#    the migration applied. Do not run this against the live database.
createdb "$DATABASE_URL_CLEAN"                       # empty, e.g. DBNAME_clean
psql -v ON_ERROR_STOP=1 "$DATABASE_URL_CLEAN" \
  -f prisma/migrations/0_baseline/migration.sql
prisma migrate resolve --applied 0_baseline

# 5. Restore the data only.
#
#    IMPORTANT: this database was last synced with `prisma db push`, which
#    cannot create GENERATED columns. Its `book_chunk.searchVector` is a
#    plain tsvector column, so a COPY of it into the baseline's GENERATED
#    column is rejected with "Generated columns cannot be used in COPY".
#    pg_dump skips generated columns automatically, so the local rehearsal
#    needed no special handling. This database does.
#
#    Fix: demote the column to plain on the TARGET before the restore, then
#    re-add it as GENERATED afterwards — Postgres backfills it from
#    `content` and we recreate the GIN index. The old column is dropped, so
#    the dump's all-NULL values are discarded, never copied. This is what
#    fixes production full-text search: on the VPS all 29,390 rows had an
#    empty searchVector, so `WHERE searchVector @@ query` matched nothing.
psql -v ON_ERROR_STOP=1 "$DATABASE_URL_CLEAN" <<'SQL'
  ALTER TABLE "book_chunk" DROP COLUMN "searchVector";
  ALTER TABLE "book_chunk" ADD COLUMN "searchVector" tsvector;
SQL
pg_restore -l /tmp/pre-cutover-*.dump | grep -v _prisma_migrations > /tmp/toc.txt
pg_restore --data-only --disable-triggers --no-owner --no-privileges \
  -L /tmp/toc.txt -d "$DATABASE_URL_CLEAN" /tmp/pre-cutover-*.dump
psql -v ON_ERROR_STOP=1 "$DATABASE_URL_CLEAN" <<'SQL'
  ALTER TABLE "book_chunk" ADD COLUMN "searchVector_gen" tsvector
    GENERATED ALWAYS AS (to_tsvector('english', "content")) STORED;
  ALTER TABLE "book_chunk" DROP COLUMN "searchVector";
  ALTER TABLE "book_chunk" RENAME COLUMN "searchVector_gen" TO "searchVector";
  CREATE INDEX "book_chunk_searchVector_idx" ON "book_chunk" USING GIN ("searchVector");
SQL

# 6. Verify the rebuilt database before switching to it.
psql "$DATABASE_URL_CLEAN" -c 'select count(*) from book_chunk;'   # VPS: 29390
prisma migrate status       # must report "Database schema is up to date!"
# Full-text search was dead on the VPS. Confirm it now returns results:
psql "$DATABASE_URL_CLEAN" -c \
  "select count(*) from book_chunk where \"searchVector\" @@ to_tsquery('science');"
# Expected: a non-zero count (VPS rehearsal: 2895 of 29390 rows). Before the
# cutover this returned 0, because db push had created searchVector as a plain
# empty column instead of a GENERATED one.

# 7. Only now, point the app at the rebuilt database and restart it.
#    Drop the old database once you have confirmed the app serves traffic.
```

If any step fails, the old database is untouched. Roll back by pointing the
app back at it.

## Adding future schema changes

Use `prisma migrate dev --name <description>` after editing
`prisma/schema.prisma`. It diffs against the baseline and emits only the
delta, so hand-written SQL is not needed for anything Prisma can model.

**Never run `prisma migrate dev` against a database with real data.** If
the journal has drifted it will prompt for `migrate reset`, which drops the
entire schema. Run it against a scratch database, then `migrate deploy` the
result.

Three constructs in this schema are **not** modelable in Prisma, so they
live in hand-written SQL in `0_baseline` and are NOT declared in
`schema.prisma`. A future `migrate dev` will therefore emit `DROP` /
`DROP DEFAULT` statements for them. **Delete those lines** from any
generated migration before applying it:

1. `book_chunk.searchVector` — a `tsvector` column
   `GENERATED ALWAYS AS (to_tsvector('english', "content")) STORED` plus its
   GIN index. The schema declares it `Unsupported("tsvector")` so the client
   can read it, but the generation clause cannot be expressed. Dropping it
   destroys full-text search (queries fall back to a sequential scan over
   158k rows).
2. `book_title_trgm_idx` / `author_name_trgm_idx` — trigram
   (`gin (col gin_trgm_ops)`) indexes behind the book/author
   `contains, mode: insensitive` lookups in
   `book-lookup.service.js`. `@@index` can only emit btree.
3. `syllabus_courseId_curriculumId_academicYear_active_key` — a partial
   unique index (`WHERE "archived" IS DISTINCT FROM true`); Prisma has no
   syntax for a `WHERE` on a unique constraint.

All three are already in `0_baseline`.

## Troubleshooting

- **Check PM2 logs**: `pm2 logs syllabus-system`
- **Check PM2 status**: `pm2 status`
- **Verify database connectivity**: Check that the PostgreSQL Docker container is running (`docker ps`).
