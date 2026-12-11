# llm-router — permanent Rust replacement for the Node QA router

Loopback OpenAI-compatible router on `127.0.0.1:18765`, running as a systemd
*user* service. Drop-in replacement for `test-results/qa/llm-router/router.mjs`:
same port, same endpoints, same fallthrough rules, same JSONL log contract, so
`swap-to-router.mjs` / `restore-provider.mjs` work unchanged. Nothing in the
application was touched; all code lives in this directory. Not committed.

## Build and install

```sh
cd tools/llm-router
cargo test            # fake-local-upstream integration tests (no network)
cargo build --release

# full install (build + binary + unit + enable --now); idempotent
tools/llm-router/scripts/install-service.sh
```

`install-service.sh` builds `--release`, installs the binary to
`~/.local/bin/llm-router` (0755), installs
`~/.config/llm-router/config.toml` from `config.example.toml` **only if
missing** (0600, existing config never overwritten), writes
`~/.config/systemd/user/llm-router.service`, then
`systemctl --user daemon-reload && systemctl --user enable --now llm-router.service`
and prints status + disk. Re-running it was verified idempotent: config and
unit md5s unchanged, service pid unchanged.

Dependencies are deliberately minimal: `tokio` (net/io/time/signal/process),
`serde`/`serde_json`, `toml`, `reqwest` (rustls-webpki-roots + stream, no
native-tls/default features), `uuid`. The HTTP/1.1 server is hand-rolled on
tokio TCP (no web framework); upstream requests use reqwest.

## Service operations

```sh
systemctl --user status llm-router
systemctl --user daemon-reload       # after editing the unit file
systemctl --user restart llm-router  # reload: SIGTERM drain, then rebind
systemctl --user stop llm-router
journalctl --user -u llm-router -f
curl http://127.0.0.1:18765/health    # {"status":"ok"}
curl http://127.0.0.1:18765/ready     # {"status":"ready","upstreams":[...]}
ss -tlnp | grep 18765                 # 127.0.0.1:18765 only
```

Unit essentials: `ExecStart=%h/.local/bin/llm-router --config
%h/.config/llm-router/config.toml`, `Restart=always`, `RestartSec=2`,
journald output, `EnvironmentFile=-%h/.config/llm-router/router.env`
(optional; see token note below), no `User=` (user service, never root).

## Configuration

`~/.config/llm-router/config.toml`, mode 0600. **No secret is ever stored in
the file** — keys resolve at runtime. Redacted shape (full file:
`config.example.toml`):

```toml
port = 18765
bind = "127.0.0.1"
max_body_bytes = 33554432
max_concurrent = 32
first_byte_timeout_ms = 30000
# log_path defaults to ~/.local/state/llm-router/router.log.jsonl

[[upstreams]]
name = "vibe-keyring-mistral"
base_url = "https://api.mistral.ai/v1"
# prints the keyring key to stdout at runtime; value never stored/logged
api_key_command = "<vibe venv python> -c \"import keyring,...get_password('ai.mistral.vibe','MISTRAL_API_KEY')\""
models = ["deepseek-v4-1-flash-1017"]
model_alias = {}
timeout_ms = 30000
first_byte_timeout_ms = 30000
extra_headers = { "User-Agent" = "mistral-client-python/Mistral-Vibe/3.2.2", "x-affinity" = "$sessionId" }
request_metadata = { client_name = "vibe_programmatic", call_source = "vibe_code", session_id = "$sessionId", "..." = "..." }

[[upstreams]]
name = "mistral-current"
base_url = "https://api.mistral.ai/v1"
api_key_env = "LLM_ROUTER_UPSTREAM_KEY"
models = ["deepseek-v4-1-flash-1017"]
model_alias = {}
timeout_ms = 30000
first_byte_timeout_ms = 30000
```

Notes:

- Upstreams are tried in order. The `vibe-keyring-mistral` extra headers and
  `request_metadata` are config values ported verbatim from the Node config;
  `$sessionId` is replaced per attempt with one fresh UUID shared by the
  `x-affinity` header and `metadata.session_id`.
- `api_key_command` accepts a shell string (`sh -c …`, the form installed) or
  the Node config's argv array. Result is cached for the process lifetime
  (as in Node) — restart the service to pick up a rotated key. Command
  timeout 15 s, stdout capped at 4096 bytes, failure ⇒ empty key.
- Key resolution order per upstream: `api_key_env` → `api_key_command` →
  client's own `Authorization` (never the router token itself).
- Model resolution: incoming model preserved when listed in the upstream's
  `models`, else rewritten via `model_alias`, else the upstream is skipped.
- Env overrides: `ROUTER_PORT`, `ROUTER_TOKEN` (wins over config `token`),
  `ROUTER_CONFIG` (config path). `--config PATH` also accepted.
- Timeouts: `first_byte_timeout_ms` (fallback `timeout_ms`, then global,
  then 30 s) bounds time-to-first-byte per attempt (response headers *and*
  first body chunk, cumulative). Fallthrough happens **before** any byte is
  sent to the client; once streaming to the client has started there is
  never a retry.

## Contract

- `POST /v1/chat/completions` — streaming (SSE, chunk-framed) and
  non-streaming passthrough. Response bytes are forwarded exactly as
  received, chunk by chunk, never reserialised. Request bodies are forwarded
  byte-identical unless the model must be rewritten or `request_metadata`
  merged (the same cases where the Node router reserialised).
- `GET /v1/models` (upstream-aggregated, config-union fallback),
  `GET /health`, `GET /ready`.
- Loopback only: binds `127.0.0.1` (non-loopback `bind` config is refused)
  and rejects non-loopback `Host` headers with 403.
- Optional `ROUTER_TOKEN`: constant-time compare, 401 on mismatch. Not
  enabled on the deployed service — the app's swap flow sends its DB key,
  not a router token, so enabling it would break the swap; the mechanism
  is covered by tests (set `ROUTER_TOKEN` via `~/.config/llm-router/router.env`,
  mode 0600, to turn it on).
- Fallthrough to the next upstream on transport error, 402, 5xx, or
  first-byte timeout. Request body bounded at 32 MB (413), concurrent
  in-flight requests bounded by `max_concurrent` (503 when saturated),
  graceful drain (≤5 s) on SIGINT/SIGTERM.
- JSONL log `~/.local/state/llm-router/router.log.jsonl`: `ts`/`timestamp`,
  `path`, `upstream`, `model`, `upstreamModel`/`upstream_model`,
  `stream`/`streaming`, `status`, `firstByteMs`/`first_byte_ms`,
  `totalMs`/`total_ms`, `usage`, `sentBytes`, `fallthrough`
  (`[{upstream, reason}]`), `fallthrough_reason`, optional `error`.
  No headers, bodies, Authorization values, or keys — enforced by test.

## Tests

`cargo test` — **9 passed, 0 failed** (re-verified plain and `--offline`;
all against fake loopback upstreams, no external network):

| Test | Covers |
|---|---|
| `non_streaming_passthrough_with_known_model` | 200 passthrough, usage logged |
| `streaming_passthrough_forwards_sse_chunks` | SSE chunks + `[DONE]`, usage extracted |
| `fallback_on_402` | 402 → next upstream, reason `status-402` |
| `fallback_on_first_byte_timeout` | delayed headers → next upstream |
| `no_fallback_after_bytes_streamed` | upstream dies mid-stream: no retry, `stream-interrupted-after-bytes` |
| `model_alias_mapping_rewrites_unknown_incoming_model` | alias rewrite seen by upstream |
| `token_enforced_and_log_redaction` | 401 without token; upstream really receives its key; log contains neither token, upstream key, `Bearer`, nor `authorization` |
| `extra_headers_and_request_metadata_injected_with_shared_session_id` | UA + `x-affinity` == `metadata.session_id` |
| `health_ready_models_and_host_refusal` | `/health`, `/ready`, `/v1/models` aggregation, foreign `Host` → 403 |

The release build (`cargo build --release`, via the install script)
succeeded; installed binary is 4.4 MB stripped.

## Verification (live service)

- `systemctl --user is-active llm-router` → `active`; `is-enabled` → `enabled`.
- `ss -tlnp` → `127.0.0.1:18765` (llm-router pid), nothing wider.
- `curl /health` → `{"status":"ok"}`; `/ready` → both upstream names.
- Real smoke: `POST /v1/chat/completions` ("Reply with exactly PING42…") →
  HTTP 200, content `PING42`, 1854 ms, upstream `vibe-keyring-mistral` —
  proves the keyring `api_key_command` works from the systemd user context.
- Log redaction on the live log (74 entries after wrap-up re-verification): counts for `Bearer`, `sk-`,
  keyring-key first-4, DB-key first-4, `authorization` — all **0**
  (prefixes computed in-process; never printed).
- `systemctl --user restart llm-router` → clean SIGTERM drain
  (`shutdown signal received, draining` in journal), rebinds, active.

## End-to-end check

With the Rust service running (pid unchanged throughout):

1. `node test-results/qa/llm-router/swap-to-router.mjs` → baseUrl
   `http://127.0.0.1:18765/v1`, backup written.
2. Respawn: `touch backend/server.js` → backend pid changed, `:5000` → 401.
3. `QA_CASE=realistic QA_STAMP=233827 node test-results/qa/api-padding-harness.mjs`
   → **job `done` in 112875 ms**, proposal
   `prop_d255d96db463011ee327779d`, apply 200. (Re-verified in wrap-up with
   stamp `234201`: job `done` in 116664 ms, proposal
   `prop_69fc847ab2802d73e6754676`, apply 200; service pid unchanged
   throughout both runs.)
4. `node test-results/qa/llm-router/restore-provider.mjs` → verified
   byte-for-byte, backup removed; respawn again (`:5000` → 401).
5. `ai_config` md5 (pipe-concat of provider|model|baseUrl|apiKey|limit —
   the hash recorded by earlier rounds): pre-swap
   `cc6e140bdd6ef3c947f6090f02f7c82d` = post-restore **same value**.
6. Router log: after the first generation 37/37 chat requests HTTP 200;
   after the wrap-up re-verification, 73/73 chat requests HTTP 200, all via
   `vibe-keyring-mistral`, 0 fallthroughs, usage present. Redaction counts
   (`Bearer`, `sk-`, resolved-key first-4, `authorization`) remain 0.
   Service stayed `active` (same pid) the whole time and after.

## Disk

`df -h /` (117 G filesystem, 99 % used throughout):

- Before build: **2.0 G avail** (2.2 G at first `cargo test`).
- After `cargo test` (debug artifacts): 1.4 G avail; `target/` 799 M.
- After `--release` install: 1.6 G avail; `target/` (debug+release) 1.1 G,
  installed binary 4.4 M in `~/.local/bin`.
- Nothing outside `tools/llm-router/target/` was deleted. Available space
  fluctuated ±0.2 G during the session (concurrent activity on this host);
  the build fit without freeing anything.

## Caveats / could not do

- **Port was not free at start**, contrary to the brief: a Node router was
  running (and was respawned once by a concurrent agent session mid-build,
  blocking the first service start into a restart loop). I stopped the
  systemd restart loop, waited for that session to finish its round (it ran
  `restore-provider.mjs` and stopped its Node router at 23:36), then started
  the Rust service. It has bound `:18765` ever since.
- `ROUTER_TOKEN` is implemented and tested but intentionally **not enabled**
  on the deployed service (see Contract) — the app cannot present it.
- Concurrency-limit (503) path is implemented but has no dedicated test;
  SIGINT drain is implemented identically to the verified SIGTERM path but
  only SIGTERM was exercised live.
- `/v1/models` upstream fetches use a fixed 3 s timeout (Node used the
  upstream's `timeoutMs`); behaviour is otherwise the Node aggregation.
- `cargo test` was run `--offline` against the pre-populated registry cache;
  the release build via the install script ran without `--offline` and
  needed no downloads (lockfile + cache).
- The app DB provider key remains budget-exhausted for direct calls
  (unchanged from the Node-router era); generation works only while the
  swap points the app at this router.
