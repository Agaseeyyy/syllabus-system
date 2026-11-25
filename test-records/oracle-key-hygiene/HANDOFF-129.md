# Handoff §129 — Google Books key hygiene

## State

- Feature worktree `fix/concept-match-judge-tier`: **code commit `a8d9104e`** (`fix(oracle): keep Google key out of persisted evidence; explain rung-3 identity rejections`) + this docs commit.
- Start tip `034784fd`; every ref move FF-only. `git fetch Agaseeyyy` verified `main` and `feature/concept-match-judge-tier` at `034784fd` before the push.
- Both remote refs pushed FF to `a8d9104e`; parent checkout `main` FF-merged; local backend restarted from the parent `backend` as PID **517075** (was 490530), fds 1/2 → `/tmp/opencode/backend-main.log`, `/api/v1/book-lookup/healthz` 200.
- Prod auto-deployed to `a8d9104e`, `DIRTY=0`, `gk=0 oe=0 og=0`, public healthz 200. `EVIDENCE_ORACLE_ENABLED` remains absent — do not enable it as part of this change.

## What changed (one revertible code commit)

`backend/src/modules/ai/references/evidence-oracle.js`: central `sanitizeSourceUrl()` / `redactUrlText()`; keyed Google URL confined to `ctx.get()`; sanitization at provenance, cache read/write (column + embedded jsonb), error strings and all attempt details; reasoned `identity_rejected` for rung-3 gate failures. `backend/tests/ai-evidence-oracle.test.js`: 6 new focused tests. No change to rung order/toggles/defaults, budgets, TTL, line extraction, planner hook, §112 judge, citations or flags.

## Evidence

`REPORT.md` has the full masked table. Headlines: 26/26 oracle tests, 35/35 byte-pin + unified-chain, eslint clean, zero new full-suite failures (54 pre-existing in both runs), DB/log/artifact sweeps all 0, live call 1 line + key-free persisted URL + cache hit with 0 fetches, harness rows cleaned (global cache 0).

## Rotation

Not required by the sweep (no key material found anywhere; prod has no key). Re-check rotation if DB backups/WAL snapshots from the §128 window are retained — that report saw transient keyed rows before cleanup.

## Rollback

```
cd <feature worktree>
git revert a8d9104e
git push Agaseeyyy HEAD:refs/heads/feature/concept-match-judge-tier
git push Agaseeyyy HEAD:refs/heads/main
cd <parent checkout> && git fetch Agaseeyyy && git merge --ff-only Agaseeyyy/main
# restart local backend from parent/backend:
kill <PID 517075>; cd <parent>/backend && setsid node server.js > /tmp/opencode/backend-main.log 2>&1 &
```

Verify after rollback: `/api/v1/book-lookup/healthz` 200 and prod HEAD = revert commit. No DB migration or env edit to undo.

## Open items (not in scope)

- Optional E2E with a valid QA session is still unverified (§127/§128); the oracle stays flag-off in production.
- 54 unrelated pre-existing full-suite failures remain outside this fix.
