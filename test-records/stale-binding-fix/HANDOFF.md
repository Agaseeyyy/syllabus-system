# Handoff §121 — stale citation bindings on final-row topic rewrites

**Status:** code + tests + docs complete; live clone repro APPLIED; production restarted.
**Code commit:** `7479400e` (`fix(ai): bind citations to final topic text and drop internally stale proposals`).
**Artifacts:** `test-records/stale-binding-fix/` (`REPORT.md`, two stored proposal JSONs,
harness scripts, `R3-row-receipts.json`, all R1/R2/R3 payloads/jobs/proposals/applies).

## What changed (one revertible code commit)

1. **Order (primary).** Authoritative topic rewrites now happen before citation planning.
   - Single-call: `ai.service.js:1805` `enforceWeek1Orientation` on `result` (after
     `mergeMissingGeneratedContent` at `:1795`, before `planSectionReferenceCitations`
     at `:1853`); the precomputed `week1` is passed to `persistFreshGenerationProposal`.
   - Chunked: `generate-chunked.js:911-916`, gated by `enforceWeek1BeforePlanning`
     (`ai.service.js:1633`), before `buildScheduledBlocks` and planning at `:950`.
   - `fresh-generation-proposal.js:196-207` consumes the precomputed `week1` instead of
     re-running the guard after planning.
   - No hashes are rebound; the planner still judges only the text that ships. Fill-missing
     kept topics already satisfied option (a) via `mergeMissingGeneratedContent`.
2. **Apply safety net (secondary).** `topic-citation-state.js:75-80` extends the §120
   cascade to a row whose topic hash matches the proposal's own stored row hash
   (internal staleness) ⇒ drop with `droppedCitations`, no 409. `proposalRows` is wired
   from `ai-update-apply.service.js:445-450`. Third-text edits and all other guards still
   409 at `topic-citation-state.js:91`.

## Verification

- Zero new test failures vs `445388f1` (8 pre-existing model-dependent failures reproduced
  by stashing the five source files). New suite `ai-stale-binding-fix.test.js`: 6/6.
  §120 cascade suite, endpoints/versioning, multibook, apply-defaults, contract,
  no-reviewable, unified-chain, week-gap, topic-evidence byte-pin, scaled-cap, Week-1:
  all re-run. ESLint clean on all changed files.
- Live: R1 `prop_3d99d6c…` APPLIED; R2 same-clone repeat honest `no_changes`; R3 exact
  second-fill `prop_0afe73ae…` — all 10 mappings hash-equal to shipped rows, accept-all
  `200 APPLIED`, no dropped citations, no 409, re-accept idempotent.

## Convergence / deploy

- Feature branch locally FF'd from `a7747586` to `445388f1`, then code commit `7479400e`.
- Parent local `main` FF'd to `7479400e`; unrelated modified/untracked files preserved.
- Production `:5000`: old PID `319686` killed (lsof-confirmed), new PID `344413`,
  cwd parent `backend`, fds → `/tmp/opencode/backend-main.log`, public healthz 200.
- `CITATION_ASSUME_CONTEXT=true` remains in `backend/.env:108` **and** in the new process
  environment (explicitly exported on restart).

## Rollback

`git revert 7479400e`, FF both refs, restart production from parent `backend` with
`CITATION_ASSUME_CONTEXT=true` exported.

## Next (§122)

- Re-apply a legacy internally-stale proposal (e.g. `prop_69e9c846…` shape) on a clone to
  see the new apply-side net emit `droppedCitations` live rather than 409; the deterministic
  unit test already covers it.
- Watch the Week-1 repair log for the idempotent second-run `unsafe_repair` note on the
  chunked path (cosmetic; content unchanged) and, if noisy, thread the precomputed
  `week1` report out of `generateFullChunked`.
