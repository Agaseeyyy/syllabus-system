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

`prisma migrate deploy` only applies migrations it can find in
`backend/prisma/migrations`, and only records them in the `_prisma_migrations`
journal. A database that has only ever been synced with `prisma db push` has
**no journal**, so on the first `migrate deploy` Prisma would try to replay
`0_init` against tables that already exist and fail.

Run this **once** on the production database, before the first deploy that
uses `migrate deploy`:

```bash
cd /home/ubuntu/projects/syllabus-system/backend
# Mark every migration as already applied without running it again.
prisma migrate resolve --applied 0_init
prisma migrate resolve --applied 20260101000000_add_curriculum_course_instructors
prisma migrate resolve --applied 20260712000000_add_book_trgm_indexes
prisma migrate resolve --applied 20260713000000_add_book_embeddings
prisma migrate resolve --applied 20260801000000_add_activity_logs_anchor_json
prisma migrate resolve --applied 20260804000000_add_finalization_tracking
prisma migrate resolve --applied 20260805000000_refactor_print_check
prisma migrate resolve --applied 20260806000000_cascade_activity_logs_on_syllabus_delete
prisma migrate resolve --applied 20260811000000_add_ai_config
prisma migrate resolve --applied 20260825000000_add_semester_term_weeks
prisma migrate resolve --applied 20260826000000_add_audit_log_and_ai_provider_config
prisma migrate resolve --applied 2026082601000000_add_sync_config
prisma migrate resolve --applied 20260905000000_hybrid_chunk_search
prisma migrate resolve --applied 20260914000000_add_koha_sweep_cursor
prisma migrate resolve --applied 20260915000000_syllabus_active_partial_unique
prisma migrate resolve --applied 20260916000000_add_program_chair
prisma migrate resolve --applied 20260917000000_program_chair
prisma migrate status   # must report "Database schema is up to date!"
```

`--applied` writes the journal entry without executing any SQL, so no data is
touched. After this, `prisma migrate deploy` is a no-op until you add a new
migration folder.

**Back up the database first** (`pg_dump`), and take the app out of the
deploy rotation while running it.

## Troubleshooting

- **Check PM2 logs**: `pm2 logs syllabus-system`
- **Check PM2 status**: `pm2 status`
- **Verify database connectivity**: Check that the PostgreSQL Docker container is running (`docker ps`).
