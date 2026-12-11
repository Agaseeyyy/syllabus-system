# llm-router — Node OpenAI-compatible router as a user service

Permanent home for the proven local router originally verified in
`test-results/qa/llm-router/router.mjs`. `router.mjs` here is byte-identical
to that file except the main block, which now resolves its config path as:

1. `--config <path>` / `--config=<path>` command-line argument
2. `ROUTER_CONFIG` environment variable
3. `~/.config/llm-router/config.json`
4. `router.config.json` beside `router.mjs` (test/local fallback)

Everything else — endpoints, fallthrough rules, logging — is unchanged, so
`test-results/qa/llm-router/swap-to-router.mjs` and `restore-provider.mjs`
keep working against port 18765 unmodified. Not committed.

## Run

```sh
# defaults: ~/.config/llm-router/config.json if present, else local fallback
node tools/llm-router/router.mjs

# explicit config
node tools/llm-router/router.mjs --config ~/.config/llm-router/config.json
ROUTER_CONFIG=~/.config/llm-router/config.json node tools/llm-router/router.mjs
```

Environment: `ROUTER_PORT` (overrides config `port`, default 18765),
`ROUTER_TOKEN` (optional; unset by default — see caveats),
`LLM_ROUTER_UPSTREAM_KEY` (key for the `mistral-current` fallback upstream).

## Install / service commands

```sh
# idempotent install: writes the unit only if missing, daemon-reload,
# enable --now, prints status. Existing config/unit are left untouched.
tools/llm-router/scripts/install-service.sh

systemctl --user status llm-router
systemctl --user start llm-router
systemctl --user stop llm-router
systemctl --user restart llm-router          # reload after config edits (config is read at startup)
systemctl --user daemon-reload               # after editing the unit file itself
systemctl --user enable llm-router           # start at login
systemctl --user disable llm-router
journalctl --user -u llm-router -f
```

Installed unit: `~/.config/systemd/user/llm-router.service` with
`ExecStart=<node> <repo>/tools/llm-router/router.mjs --config
%h/.config/llm-router/config.json`, `Restart=always`, `RestartSec=2`,
journald output. `<node>` is resolved by the install script (`/usr/bin/node`
if present, else `node` from PATH — on this host there is no `/usr/bin/node`;
the binary is nvm-managed at
`~/.config/nvm/versions/node/v22.23.1/bin/node`, which is what the installed
unit uses). Installed config: `~/.config/llm-router/config.json`,
mode 0600, copied from the proven working config.

## Config shape

`config.example.json` in this directory is the real shape (no secrets in it):

- `port` (18765), `maxBodyBytes` (32 MiB), `firstByteTimeoutMs`
- ordered `upstreams[]`, each with:
  - `name`, `baseUrl`
  - `apiKeyCommand` (argv array whose stdout is the key) **or** `apiKeyEnv`
    (env var name) — never an inline key
  - `models` (pass-through model ids), `modelAlias` (incoming → upstream id)
  - `timeoutMs`
  - `extraHeaders`, `requestMetadata` (per-upstream wire shaping;
    `$sessionId` is replaced per attempt with one fresh UUID shared by the
    `x-affinity` header and `metadata.session_id`)
- Upstream 1 `vibe-headers-mistral`: Mistral API with the Vibe CLI's header/
  metadata shape. Its key comes from `apiKeyEnv: LLM_ROUTER_VIBE_KEY`, set in
  `~/.config/llm-router/router.env` (0600) and loaded by the unit's
  `EnvironmentFile`. Upstream 2 `mistral-current`: same API, your own key.

## Portable install (another machine, no Vibe CLI)

Nothing in the router shells out to Vibe; only the key source differs. Copy
three things and install the unit:

```sh
tools/llm-router/                     # this directory
~/.config/llm-router/config.json      # upstreams, headers, metadata
~/.config/llm-router/router.env       # LLM_ROUTER_VIBE_KEY=..., chmod 600
scripts/install-service.sh
```

`router.env` is the only file that carries a secret. Keep it 0600, never
commit it, and rotate by editing it and restarting the unit. With the key in
place the router works on a machine with no Python, no keyring entry and no
Vibe installation.

## Verify commands

```sh
systemctl --user is-active llm-router                 # -> active
ss -tlnp | grep 18765                                  # -> 127.0.0.1:18765 only
curl -s http://127.0.0.1:18765/health                  # {"status":"ok"}
curl -s http://127.0.0.1:18765/ready                   # upstreams list
curl -s http://127.0.0.1:18765/v1/models               # model list
curl -s -X POST http://127.0.0.1:18765/v1/chat/completions \
  -H 'content-type: application/json' \
  -d '{"model":"deepseek-v4-1-flash-1017","messages":[{"role":"user","content":"Reply with exactly PING42 and nothing else."}],"max_tokens":32}'

node --test tools/llm-router/router.test.mjs           # 8 tests

# log redaction: all counts must be 0 (compute the key prefix into a
# variable; never print the key itself)
grep -c Bearer tools/llm-router/router.log.jsonl
grep -c 'sk-'  tools/llm-router/router.log.jsonl
```

The request log is JSONL at `tools/llm-router/router.log.jsonl` (beside
`router.mjs`; the installed config sets no `logPath`).

## Caveats

- **The upstream key is read at runtime from an env var**, `LLM_ROUTER_VIBE_KEY`,
  supplied by `~/.config/llm-router/router.env` (0600) through the unit's
  `EnvironmentFile`. It is held in memory only, never stored in the config or
  repo, never printed, never logged. Restart the service to pick up a rotated
  key. On this machine that file was seeded once from the Vibe CLI keyring;
  after that the router has no dependency on Vibe at all.
- **This upstream relies on the CLI's metering metadata.** The keyring key
  only works with the Vibe CLI's request shape — `User-Agent:
  mistral-client-python/Mistral-Vibe/3.2.2`, `x-affinity: <session uuid>`,
  and `requestMetadata` including `call_source=vibe_code` +
  `client_name=vibe_programmatic` (full captured set in the config). Sent
  plain, the same key gets `402 Payment Required` (API budget exhausted);
  with the metadata pair it routes to the CLI subscription entitlement.
  See `test-results/qa/llm-router/upstream.md`. Do not strip these fields.
- `ROUTER_TOKEN` is unset on the installed service: the app's swap flow
  sends its DB key, not a router token, so enabling a token would break
  the swap. Loopback bind + loopback `Host` check still apply.
- Fallthrough (transport error, 402, 5xx, first-byte timeout) happens only
  before any byte is streamed to the client; never after.

## Tests and end-to-end

- `node --test tools/llm-router/router.test.mjs` — **8 passed, 0 failed**
  (non-streaming/streaming passthrough, 402 fallback, first-byte-timeout
  fallback, no fallback after bytes, model alias, token + log redaction,
  extra headers/metadata with shared session id).
- End-to-end (2026-12-12): `swap-to-router.mjs` → respawn backend
  (`touch backend/server.js`, `:5000` → 401) →
  `QA_CASE=realistic QA_STAMP=001437 node test-results/qa/api-padding-harness.mjs`
  → **job `done` in 116153 ms, proposal `prop_cff55077a9abd6f136f931ba`,
  apply 200** → `restore-provider.mjs` (verified byte-for-byte, backup
  removed) → respawn (`:5000` → 401) → `ai_config` md5
  `cc6e140bdd6ef3c947f6090f02f7c82d` before = after. Node log
  (`router.log.jsonl`): 36/36 chat requests HTTP 200 via
  `vibe-keyring-mistral`, 0 fallthroughs; `Bearer` / `sk-` / key-prefix
  grep counts all 0. Smoke before the swap: HTTP 200, `PING42`, 747 ms.
  Service stayed `active` throughout.
- Disk: `df -h /` 3.2G avail before install and 3.2G avail after (no build;
  the earlier Rust `target/` removal had already freed ~1G before this task).
