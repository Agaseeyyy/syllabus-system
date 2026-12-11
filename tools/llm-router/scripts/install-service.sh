#!/usr/bin/env bash
# Install llm-router as a systemd user service. Idempotent:
# writes the unit only if missing, leaves an existing config untouched,
# daemon-reload, enable --now, prints status.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROUTER_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_DIR="$(cd "$ROUTER_DIR/../.." && pwd)"
NODE_BIN="${NODE_BIN:-/usr/bin/node}"
if [ ! -x "$NODE_BIN" ]; then
  NODE_BIN="$(command -v node || true)"
fi
if [ -z "${NODE_BIN:-}" ] || [ ! -x "$NODE_BIN" ]; then
  echo "install-service: node not found (looked for /usr/bin/node and PATH)" >&2
  exit 1
fi

CONFIG_DIR="$HOME/.config/llm-router"
CONFIG_FILE="$CONFIG_DIR/config.json"
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/llm-router.service"
mkdir -p "$CONFIG_DIR" "$UNIT_DIR"

if [ -f "$CONFIG_FILE" ]; then
  echo "config kept (already exists): $CONFIG_FILE"
else
  install -m 0600 "$ROUTER_DIR/config.example.json" "$CONFIG_FILE"
  echo "config installed from example: $CONFIG_FILE (0600)"
fi
chmod 0600 "$CONFIG_FILE" || true
if [ -f "$CONFIG_DIR/router.env" ]; then
  chmod 0600 "$CONFIG_DIR/router.env" || true
fi

if [ -f "$UNIT_FILE" ]; then
  echo "unit kept (already exists): $UNIT_FILE"
else
  cat > "$UNIT_FILE" <<UNIT
[Unit]
Description=Local LLM router (OpenAI-compatible, loopback :18765)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=$NODE_BIN $REPO_DIR/tools/llm-router/router.mjs --config %h/.config/llm-router/config.json
Restart=always
RestartSec=2
EnvironmentFile=-%h/.config/llm-router/router.env
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=default.target
UNIT
  echo "unit written: $UNIT_FILE"
fi

systemctl --user daemon-reload
systemctl --user enable --now llm-router.service

echo "== systemctl --user status llm-router.service =="
systemctl --user status llm-router.service --no-pager -l || true
echo "is-active: $(systemctl --user is-active llm-router.service || true)"
