# §120 — Handoff (next free section after §119)

§119 (convergence of §115–§118) is taken; §120 records the **reject→accept atomic citation cascade**.

| item | value |
|---|---|
| code commit | `9a8ea1d8` — `fix(ai): drop declined topic's citation and bibliography line atomically` |
| branch | `fix/concept-match-judge-tier`, based on converged `c9be6930` |
| docs | this folder (`REPORT.md`, verbatim apply receipts, clone harness) |
| scope | backend only — `topic-citation-state.js`, `ai-update-apply.service.js`, 2 test files |
| flags | no new flag; works with `CITATION_ASSUME_CONTEXT=true` (ON) and without it |
| DB | `syllabus_catalog_prod_clone_20261103`; clones only, user drafts hashed unchanged |

## Contract change (intentional)

A field-level **declined topic** (incoming topic hash = baseline hash, planned binding = a different proposed topic) no longer 409s. The row's proposed citation cell reverts to baseline, `_referenceMapping` is not installed, and that citation's **new** bibliography line is withdrawn from the references section. Pre-existing bibliography lines and all other rows are byte-untouched. The withdrawal count is reported in the existing `diffSummary.droppedCitations` (no schema change). A topic edited to a **third value** still 409s; all other apply guards (row identity, stale cell, catalog/web evidence, policy, course context, assessment scope) are unchanged.

Three scenarios in `ai-update-endpoints-and-versioning.test.js` that asserted the old 409 were updated; they now assert the atomic drop. Five new focused tests pin the discriminator, the third-value 409, full accept, `assumed:true` parity and exact HTML line removal.

## Verification

- 12 focused suites: 310 tests, 302 pass, 8 pre-existing failures reproduced against HEAD — **zero new failures**; eslint clean on all four changed files.
- Live (fresh clones, fixed candidate `:5001`, same DB): Accept-all `prop_c444cbe6a7a47e2f83a1f06f` → 200 with 2 dropped citations; Accept-section `prop_59c5fa4e2b7e4f29f5653351` → 200 with 1 dropped citation (8 `assumed:true` entries present); regression `prop_9f9302517d148930954ad7aa` → 200 with 10/12 rows installed. Pre-fix Accept-all replay → verbatim 409. Full receipts in `REPORT.md`.
- Caveat: on this draft, standards managed values rewrite Week 1's proposed topic, so plain all-accept on the rewritten-topic clones still 409s on row 0 independent of this fix. Verified in `RA4-REG-apply-response.json`; out of scope.

## Deploy / rollback

FF push feature `c9be6930..54e2b9fb`, FF push `Agaseeyyy/main 6c7d6499..04c31dcb` after regular merge into parent `main` (no force; user work preserved). Production `:5000` restarted from parent `backend/` as PID `319686`, fd 1/2 → `/tmp/opencode/backend-main.log`, healthz 200; `CITATION_ASSUME_CONTEXT=true` confirmed in `backend/.env` and in the live process environ. Deployed-code smoke apply → 200. Rollback: `git revert 9a8ea1d8`. First free section after §120 is **§121**.
