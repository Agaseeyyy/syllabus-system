#!/usr/bin/env bash
# Build llm-router (release), install the binary and the user systemd unit,
# then enable+start the service. Idempotent: re-running rebuilds, rewrites
# the unit with identical content, and leaves an existing config untouched.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROUTER_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CARGO="${CARGO:-$HOME/.cargo/bin/cargo}"
if [ ! -x "$CARGO" ]; then
  CARGO="$(command -v cargo || true)"
fi
if [ -z "${CARGO:-}" ] || [ ! -x "$CARGO" ]; then
  echo "install-service: cargo not found (looked in ~/.cargo/bin and PATH)" >&2
  exit 1
fi

echo "== disk before build =="
df -h / || true

echo "== cargo build --release =="
(cd "$ROUTER_DIR" && "$CARGO" build --release)

BIN_DIR="$HOME/.local/bin"
CONFIG_DIR="$HOME/.config/llm-router"
UNIT_DIR="$HOME/.config/systemd/user"
STATE_DIR="$HOME/.local/state/llm-router"
mkdir -p "$BIN_DIR" "$CONFIG_DIR" "$UNIT_DIR" "$STATE_DIR"

install -m 0755 "$ROUTER_DIR/target/release/llm-router" "$BIN_DIR/llm-router"
echo "installed: $BIN_DIR/llm-router"

if [ -f "$CONFIG_DIR/config.toml" ]; then
  echo "config kept (already exists): $CONFIG_DIR/config.toml"
else
  install -m 0600 "$ROUTER_DIR/config.example.toml" "$CONFIG_DIR/config.toml"
  echo "config installed from example: $CONFIG_DIR/config.toml (0600)"
fi
chmod 0600 "$CONFIG_DIR/config.toml" || true
if [ -f "$CONFIG_DIR/router.env" ]; then
  chmod 0600 "$CONFIG_DIR/router.env" || true
fi

cat > "$UNIT_DIR/llm-router.service" <<'UNIT'
[Unit]
Description=Local LLM router (OpenAI-compatible, loopback :18765)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=%h/.local/bin/llm-router --config %h/.config/llm-router/config.toml
Restart=always
RestartSec=2
EnvironmentFile=-%h/.config/llm-router/router.env
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=default.target
UNIT
echo "unit written: $UNIT_DIR/llm-router.service"

systemctl --user daemon-reload
systemctl --user enable --now llm-router.service

echo "== systemctl --user status llm-router.service =="
systemctl --user status llm-router.service --no-pager -l || true
echo "is-active: $(systemctl --user is-active llm-router.service || true)"
echo "== disk after =="
df -h / || true
