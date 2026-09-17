# Deployment Guide

This repository includes an automated CI/CD pipeline using GitHub Actions to deploy updates directly to your VPS on every push to `main`.

## GitHub Repository Secrets

Configure the following secrets in GitHub under **Settings > Secrets and variables > Actions** under the **Secrets** tab (click **New repository secret**, do not use the Variables tab):

| Secret Name | Required | Description | Example / Default |
|-------------|----------|-------------|-------------------|
| `VPS_HOST` | **Yes** | Public IP address or domain name of your VPS | `138.2.84.179` |
| `VPS_USERNAME` | **Yes** | SSH user on your VPS | `ubuntu` |
| `VPS_SSH_KEY` | **Yes** | Private SSH key (PEM / OpenSSH format) | Content of your private key file |
| `VPS_PORT` | No | SSH port (defaults to 22) | `22` |
| `VPS_DEPLOY_PATH` | No | Full repository directory path on your VPS | `/home/ubuntu/projects/syllabus-system` |
| `VPS_PASSPHRASE` | No | Passphrase for private SSH key if encrypted | (leave blank if unencrypted) |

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
and records them in the `_prisma_migrations` journal. A database that was
partly synced with `prisma db push` either has **no journal** or has a
**drifted** one, so the first `migrate deploy` would try to replay `0_init`
against tables that already exist and fail.

**This database is in that state.** 8 of the 23 tables (`book`, `author`,
`book_chunk`, `book_sync_job`, `activity_logs`, `system_settings`,
`_AuthorToBook`, `_SyllabusInstructors`) were created by `db push`, not by
any migration, so replaying the 17 existing migrations in order dies at
`20260712000000` with `relation "book" does not exist` (P3006/P3018). The
journal also has 20 entries for 17 files, two of which
(`20260829120000_add_template_manual_overrides`,
`20260917000000_program_chair_many_to_many`) no longer exist on disk.

Because the migration history is not replayable, you do **not** adopt it.
Instead you adopt the consolidated baseline in
`backend/prisma/migrations-staged/0_baseline`, which was generated with
`prisma migrate diff --from-empty --to-schema` and verified to build all 23
tables byte-identically to the live database (columns, indexes, and
constraints all compared). Run this **once** on the production database:

```bash
cd /home/ubuntu/projects/syllabus-system/backend

# 1. Back up. Non-negotiable.
pg_dump "$DATABASE_URL" -F c -f /tmp/pre-cutover-$(date +%Y%m%d).dump

# 2. Confirm the baseline really matches this database before touching it.
prisma migrate diff --from-config-datasource \
  --to-schema prisma/schema.prisma --script
# Expected output: two items only — the generated `book_chunk.searchVector`
# tsvector column (which the diff drops because it cannot be represented in
# the schema) and nothing else material. If you see anything else, STOP and
# reconcile the schema first.

# 3. Promote the staged baseline into the live migration directory.
rm -rf prisma/migrations/0_init prisma/migrations/2026*   # archive, don't lose
mv prisma/migrations-staged/0_baseline prisma/migrations/0_baseline
rmdir prisma/migrations-staged

# 4. Mark it applied without executing SQL — the schema already matches.
prisma migrate resolve --applied 0_baseline

# 5. Verify.
prisma migrate status     # must report "Database schema is up to date!"
```

`--applied` writes only the journal entry, so no data is touched. After
this, `migrate deploy` is a no-op until you add a new migration folder, and
fresh databases get the full schema from `0_baseline` alone.

**Back up the database first** (`pg_dump`, step 1 above), and take the app
out of the deploy rotation while running steps 3-4.

## Adding future schema changes

Use `prisma migrate dev --name <description>` after editing
`prisma/schema.prisma`. It diffs against the baseline and emits only the
delta, so hand-written SQL is not needed for anything Prisma can model.

Two constructs in this schema are **not** modelable in Prisma and will
always live in hand-written SQL appended to a generated migration:

1. `book_chunk.searchVector` — a `tsvector` column
   `GENERATED ALWAYS AS (to_tsvector('english', "content")) STORED` plus its
   GIN index. The schema declares it `Unsupported("tsvector")` so the client
   can read it, but the generation clause cannot be expressed.
2. `syllabus_courseId_curriculumId_academicYear_active_key` — a partial
   unique index (`WHERE "archived" IS DISTINCT FROM true`); Prisma has no
   syntax for a `WHERE` on a unique constraint.

Both are already in `0_baseline`. When a future migration touches either,
generate it with `migrate dev`, then append the raw SQL by hand.

## Troubleshooting

- **Check PM2 logs**: `pm2 logs syllabus-system`
- **Check PM2 status**: `pm2 status`
- **Verify database connectivity**: Check that the PostgreSQL Docker container is running (`docker ps`).
