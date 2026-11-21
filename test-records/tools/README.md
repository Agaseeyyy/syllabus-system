# Recovered QA harness scripts (2026-11-21 reboot preservation)

Reusable Playwright / Node / Python probe scripts recovered from volatile
`/tmp/opencode/`. Copied, never moved. The originals are still in `/tmp/opencode`.

## Layout

- `refresh-login.mjs` — canonical, scrubbed login/cookie-jar refresher (use this one).
- `<source-dir>/<script>` — every `.mjs` / `.cjs` / `.js` / `.py` / `.sql` / `.sh`
  found under `/tmp/opencode/`, mirrored by source path so name collisions are
  avoided (e.g. `books-fmt/refresh-login.mjs`, `round63/refresh-login.mjs`).
  These are verbatim copies except for secret redaction described below.

## Secrets scrubbed

The following hardcoded credentials were removed from the copies (values NOT
included here):

- `rubric-fix/pending-check.mjs`, `rubric-fix/replays.mjs` — hardcoded QA
  account password replaced with `process.env.QA_PASSWORD`.
- `books-fmt/inspect_template.cjs` — hardcoded `PGPASSWORD` replaced with
  `process.env.PGPASSWORD`.
- All `cookies*.txt`, `cookie.txt`, `storage-state.json`, `auth-probe.txt`
  files were **excluded** from the copy. They must be regenerated locally.

No cookie/token values were copied anywhere under `test-records/`.

## Required environment variables

| Var | Used by | Purpose |
|---|---|---|
| `QA_PASSWORD` | `refresh-login.mjs`, `rubric-fix/*` | Instructor QA account password (no default) |
| `QA_EMAIL` | `refresh-login.mjs`, `rubric-fix/replays.mjs` | QA account email (falls back to local dev account) |
| `PGPASSWORD` | `books-fmt/inspect_template.cjs`, `week8/queries.sql` | Local Postgres password |
| `COOKIE_JAR` | `refresh-login.mjs` | Where to write the regenerated cookie jar |
| `QA_BASE_URL` / `API_BASE_URL` | `refresh-login.mjs` | App / API origins (local defaults) |

Most probe scripts read a cookie jar with a hardcoded `/tmp/opencode/<dir>/cookies.txt`
path. That path is a local scratch path (not a secret) and is intentional —
regenerate it with the canonical `refresh-login.mjs` before re-running a probe.
If your session was reset, set `COOKIE_JAR` to that exact path or re-run the
per-directory `refresh-login.mjs` copy.

## Dependencies

Scripts resolve `playwright`, `pg`, `prisma` etc. from the repo-root
`node_modules` symlinks that existed in `/tmp/opencode/<dir>/`; run them from a
checkout with dependencies installed. Python scripts need `python-docx`
(the original `/tmp/opencode/docxenv` venv was intentionally NOT preserved —
it is a disposable cache; recreate it with `pip install python-docx`).
