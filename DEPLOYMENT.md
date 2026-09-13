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
6. Prisma client is regenerated and database schema is pushed (`pnpm --filter backend exec prisma generate && prisma db push`).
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
pnpm --filter backend exec prisma db push
pnpm --filter frontend build
pm2 restart syllabus-system
pm2 save
```

## Troubleshooting

- **Check PM2 logs**: `pm2 logs syllabus-system`
- **Check PM2 status**: `pm2 status`
- **Verify database connectivity**: Check that the PostgreSQL Docker container is running (`docker ps`).
