#!/bin/sh
set -e

# These are recreated here as well as at image build time so a named volume
# mounted over backend/uploads cannot leave a missing templates directory.
mkdir -p /app/backend/uploads/templates /app/backend/public /app/.cache/huggingface

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[entrypoint] Applying Prisma migrations..."
  pnpm --filter backend exec prisma migrate deploy
fi

echo "[entrypoint] Starting $*"
exec "$@"
