# §119 — Handoff (next free section after §118)

§119 records the **convergence merge** that lands §115, §116, §117 and §118 on one line. The per-feature records remain authoritative for design and live receipts:

| § | commit(s) (as landed) | what | flag / default |
|---|---|---|---|
| §115 | `1bbbfc9a` + docs `1b7ce51c` | assumed-context term claims, LAST resort after every evidence round; 7 tests; marked `assumed_context`, zero judge calls | `CITATION_ASSUME_CONTEXT=false` |
| §116 | `6b61e6e2` (data-only) | enriched OA ToC book row + receipts; no judge/prompt/schema change | n/a |
| §117 | rebased `7812a597` + `373b8552` (orig. `5189bffc`/`430d1537`) | judge-time evidence oracle: identity-gated external evidence for thin records, provenance-anchored, cached, additive only; 15 tests | `EVIDENCE_ORACLE_ENABLED=false` |
| §118 | `f32e7b94` + docs `d79ecff0` | §113 relaxed pass gains bounded (≤5-line) compound-week constituent fan-out + score-before-campus ranking for compound weeks only; +6 tests | `REFERENCE_RELAXED_SECOND_PASS=true` (unchanged) |

## Merge-order contract (now fixed in one planner)

`ordinary rounds → §113 relaxed (incl §118 fan-out) → §117 evidence oracle → §115 assume-context (LAST)`.

Evidence before assumption. The oracle hook had to be moved from the post-assume position git auto-selected to immediately before the §115 hook; the summary now carries both diagnostics blocks. Details, file:line anchors, gate table and rollback: `MERGE-RECORD.md` in this directory. §117's own design/handoff/live record stays on its branch under `test-records/evidence-oracle/`.

## State at handoff

- Feature tip after merge: `373b8552` (+ this docs commit). Fast-forward from `d79ecff0`; no force, no push from the oracle worktree.
- Focused gate on the rebased tree: **188/188, zero new failures**, eslint clean, §112 byte-pin green.
- Deploy: FF push to feature + `Agaseeyyy/main`, regular parent merge, one `:5000` restart, one health check, both new flags absent from production env.
- Rollback: flags already off; `git revert 7812a597` removes the §117 code. Docs commits may stay.

First free section after §119 is **§120**.
