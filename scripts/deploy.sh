#!/usr/bin/env bash
set -euo pipefail

echo "========================================"
echo " Starting Syllabus System Deployment"
echo " Date: $(date -u '+%Y-%m-%d %H:%M:%S UTC')"
echo "========================================"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_DIR"

echo "📂 Working directory: $REPO_DIR"

# Ensure Node (via NVM or system) and PNPM / PM2 are available in non-interactive shells
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck source=/dev/null
  \. "$NVM_DIR/nvm.sh"
fi

export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
case ":$PATH:" in
  *":$PNPM_HOME:"*) ;;
  *) export PATH="$PNPM_HOME:$PATH" ;;
esac

# Fallback check for nvm node versions bin if not loaded
if ! command -v node >/dev/null 2>&1; then
  LATEST_NODE_BIN=$(find "$HOME/.nvm/versions/node" -maxdepth 2 -name bin 2>/dev/null | sort -V | tail -n 1 || true)
  if [ -n "$LATEST_NODE_BIN" ] && [ -d "$LATEST_NODE_BIN" ]; then
    export PATH="$LATEST_NODE_BIN:$PATH"
  fi
fi

command -v node >/dev/null 2>&1 || { echo "❌ Error: Node.js not found in PATH"; exit 1; }
command -v pnpm >/dev/null 2>&1 || { echo "❌ Error: pnpm not found in PATH"; exit 1; }
command -v pm2 >/dev/null 2>&1  || { echo "❌ Error: pm2 not found in PATH"; exit 1; }

echo "ℹ️  Node: $(node -v)"
echo "ℹ️  pnpm: $(pnpm -v)"
echo "ℹ️  pm2:  $(pm2 -v)"

# 1. Install workspace dependencies
echo ""
echo "📦 Step 1: Installing dependencies..."
pnpm install --frozen-lockfile || pnpm install

# 2. Build shared workspace
echo ""
echo "🛠️  Step 2: Building shared workspace package..."
pnpm --filter shared build

# 3. Generate Prisma client & sync database
echo ""
echo "🗄️  Step 3: Generating Prisma client & syncing database schema..."
pnpm --filter backend exec prisma generate
pnpm --filter backend exec prisma db push

# 4. Build frontend Next.js app
echo ""
echo "🌐 Step 4: Building frontend..."
pnpm --filter frontend build

# 5. Restart application with PM2
echo ""
echo "🔄 Step 5: Reloading PM2 process..."
if pm2 describe syllabus-system >/dev/null 2>&1; then
  pm2 restart syllabus-system
else
  pm2 start pnpm --name syllabus-system -- start
fi
pm2 save

echo ""
echo "========================================"
echo "✅ Deployment completed successfully!"
echo "========================================"
