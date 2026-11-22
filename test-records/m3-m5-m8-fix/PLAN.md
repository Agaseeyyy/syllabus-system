# M3/M5/M8 fix run — plan

Repo HEAD at start: `b2aadf8af2cb54a4a47604094bc32ecfc81dd6be` (feature/user-book-selection == main == Agaseeyyy/main).
Fixture: `cmwqta2ul000330set2w3n4lm` (test only). DB `syllabus_catalog_prod_clone_20261103`.
Root causes: `test-records/three-defects/DIAGNOSIS.md` (authoritative; not re-derived).

## Fixes
- M8: `fresh-generation-proposal.js` — preserve populated core cells on blank model output, keep baseline `_rowId`, occupancy guard (422 repair/fail), instruction-based explicit-removal detection. References excluded.
- M5: `operation-planner.js` — `INVALID_PLAN` becomes a prompt-only clarification (`requiresClarification:true`, actionable message), distinct internal events at both throw sites. `AMBIGUOUS_TARGET` unchanged. No new UI kind.
- M3: `topic-citation-planner.js` selected phase attaches full catalog evidence to model-attached candidates; `reference-postprocess.js` zero-match question sources judged candidates (no instructor selection) and no longer says "selected book"; regression tests.

## Gates
Focused tests; full backend suite + failure-name diff vs `test-records/retest-r12/final2-failures.txt`; eslint changed files; frontend tsc/vitest only if UI touched (not planned).

## Live (≤8 runs, fixture only)
L1 M3, L2 M5, L3 M8, L4 M4, L5 M9, optional L6 M10.
