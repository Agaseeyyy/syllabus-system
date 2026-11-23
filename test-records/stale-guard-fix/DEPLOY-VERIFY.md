# §94 — Deploy verification (stale apply guard fix)

## Code / tests

- Changed files:
  - `backend/src/modules/ai/generation/proposal-service.js`
  - `backend/src/modules/syllabus/services/ai-update-apply.service.js`
  - `backend/tests/ai-update-endpoints-and-versioning.test.js`
- Gates:
  - `node --test tests/ai-update-endpoints-and-versioning.test.js` →
    **53/53 passed** (was 51/51 before adding two regression tests).
  - Without the guard change: the cosmetic-normalization regression test fails
    with the exact reported 409 message; with the fix it passes. The negative
    test (real `grading_system` percentage edit) passes both with and without
    the fix, proving real drift detection is preserved.
  - `node --test` on the other three dependency/baseline-neighbour files
    (`ai-proposal-cancellation`, `syllabus-apply-stored-defaults`,
    `ai-document-context`) → 72/74 passed; the 2 failures are pre-existing
    `ai-update-generation-pipeline` citation-fixture failures reproduced on
    clean HEAD `90865129` with these changes stashed.
  - `npx eslint` on all three changed files → exit 0.
  - Full suite: not run (no shared contract changed).

## Live/state replay (no writes to the user's draft)

- Read-only replay: `resolveSyllabusStandards` on the real draft gives
  `grading_system` fingerprint `e98b068235acaf25`; variant set
  `{e98b…, 58f7…, 914c…, dd23…, 1f37…}` contains the stored baseline
  `914cef47d8ec2dbc`, so the fixed guard does not flag it. Real edit
  `50% → 99%` produces no matching variant → still 409. Target strict check
  still matches (`8febed623afa13a1`).
- Actual apply proof: cloned the DB with `CREATE DATABASE … TEMPLATE
  syllabus_catalog_prod_clone_20261103` and applied the real latest proposal
  `prop_ed4dbea890388cf4ca1652bc` on the clone with the unmodified apply
  service from this worktree. Result: `AI update applied successfully`,
  updatedAt advanced, `learning_plan` changed, no guard 409. Clone dropped.
- Source DB verified untouched afterwards: draft `updatedAt` still
  `2026-11-22T14:50:30.638Z`; proposal still `PROPOSED`.

## Health check (one)

- `GET http://127.0.0.1:5000/api/v1/book-lookup/healthz` → **200**.
- `GET http://127.0.0.1:3000/` → **200**.

## Deploy

- Backend-only code commit; records/handoff in a follow-up docs commit.
- Parent local `main` fast-forwarded to each commit before push;
  `Agaseeyyy` remote. Automatic CI/CD deploys on `Agaseeyyy/main`.
- No force push, no `ai_config` change, no migration, no user draft writes.

## Ref convergence

All four directly readable refs converge on
`b1bb12e17f519cf4c6cb144246482ce97546b51d`:

- feature worktree HEAD: `b1bb12e17f519cf4c6cb144246482ce97546b51d`
- parent local main HEAD: `b1bb12e17f519cf4c6cb144246482ce97546b51d`
- `Agaseeyyy/main` HEAD: `b1bb12e17f519cf4c6cb144246482ce97546b51d`
- `Agaseeyyy/feature/user-book-selection` HEAD:
  `b1bb12e17f519cf4c6cb144246482ce97546b51d`
- VPS HEAD: via CI/CD (no SSH / CI API access in this session).

Code commit: `f715bd16`. Docs commit: `b1bb12e1`.

## Rollback

- `git revert f715bd16`; docs commit `b1bb12e1` may stay.
