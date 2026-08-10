#!/bin/sh
set -e

echo "[entrypoint] Building shared workspace..."
pnpm --filter shared build

echo "[entrypoint] Generating Prisma client..."
pnpm --filter backend exec prisma generate

echo "[entrypoint] Syncing database schema..."
pnpm --filter backend exec prisma db push

echo "[entrypoint] Seeding database (idempotent)..."
pnpm --filter backend exec prisma db seed

echo "[entrypoint] Starting backend (port 5000)..."
(cd backend && node --watch server.js) &

echo "[entrypoint] Starting frontend (port 3000)..."
(cd frontend && pnpm dev -H 0.0.0.0) &

trap 'kill $(jobs -p) 2>/dev/null' INT TERM
wait
