# §117 evidence-oracle → converged main: merge record

Date: 2026-11-25. Converged base: `d79ecff0` (`Agaseeyyy/main` = feature tip after `git fetch Agaseeyyy`).

## Integration decision — rebase, then fast-forward

Chose **rebase** over merge: a two-commit topic branch replays into a clean linear tip. Originals retained as local recovery tags `oracle-pre-rebase-code` = `5189bffc` and `oracle-pre-rebase-tip` = `430d1537` (branch was based on `c4300b1d`, merge-base `a0b54025`).

Rebase result on top of `d79ecff0`:

| commit | content |
|---|---|
| `7812a597` | `feat(oracle)`: evidence-oracle module, planner hook, provenance, 15 new tests (replayed `5189bffc`) |
| `373b8552` | `docs(oracle)`: design, live receipts, handoff, research (new files only, replayed `430d1537`) |

Integrated from the **feature worktree** with `git merge --ff-only fix/evidence-oracle` (`d79ecff0..373b8552`). No push from the oracle worktree; no force anywhere.

## Conflict resolution — `backend/src/modules/ai/references/topic-citation-planner.js`

Only this file conflicted (the feature side never touched `constants.js` or `evidence-bundle.js`; the oracle's new files added cleanly). Git auto-merged every hunk except the summary object, but its auto-placement put the §117 oracle hook **after** the §115 assume-context hook — the opposite of the required phase order.

Manual resolution:

- Moved the whole §117 oracle phase to **planner:1803–1928**, immediately before the §115 block (previously auto-landed at `:1861`, after `Explicitly selected pages`).
- Resolved the summary object at **planner:1991–1995** to carry **both** `...(assumeContext?.entries.length ? { assumeContext } : {})` and `...(evidenceOracleDiag?.enabled ? { evidenceOracle: evidenceOracleDiag } : {})`.
- Kept both sides' helpers intact: §117 `ORACLE_BASIS` import / `EXCERPT_BASIS_PREFERENCE` / `basisRank` / `persistedBasis` / `persistedEvidenceRecord` / provenance merge / `oracleNote`; §115 `assumePools` capture / `qualifyAssumeCandidates` call; §118 `RELAXED_COMPOUND_MAX_UNITS` / `compoundQueryUnits` / `mergeRelaxedDiscoveries` / `stagingShortfallWeeks` / `rankRelaxed`.
- Verified `node --check` and the full focused gate on the rebased tree before integrating.

## Final phase order and event sequence (verified in code)

1. **Ordinary rounds + §113 relaxed pass incl. §118 fan-out** (unchanged). `REFERENCE_RELAXED_SECOND_PASS` (default true); bounded ≤5 constituent lines, same depth 20 / floor 0.18 / per-week timeout / K=5. Event: `grounding_gap "Relaxed second-pass discovery for <week>: N additional candidate(s)."` (`:1475`).
2. **§117 evidence oracle** — `EVIDENCE_ORACLE_ENABLED=false` default. Hook `:1803–1928`, identity-gated, provenance-anchored, cached, external fetches in a separate budget. Events: `grounding_gap "Evidence oracle (src): …"` / `"no admissible external evidence…"`, `citation_reuse "Evidence oracle (§117): …"`, `evidence_oracle_diagnostics` (`:1883, :1889, :1912, :1923, :1926`).
3. **§115 assume-context LAST** — `CITATION_ASSUME_CONTEXT=false` default. Hook `:1930–1968`; term-claim acceptance only if every phase above left the week empty; **zero judge calls**. Events: `grounding_gap "Assumed-context match for …"`, `citation_reuse "Assumed-context term claims (§115 …)"` (`:1966, :2270`).

No event-name or message collisions. Judge calls still ≤32 / 4 min; §112 criteria byte-identical (asserted twice). `EVIDENCE_ORACLE_MAX_WEEKS` is bounded by remaining judge allowance; oracle fetch budgets (`EVIDENCE_ORACLE_TOTAL_BUDGET_MS`, `_FETCHES_PER_WEEK`) are independent of the judge allowance.

## Focused gate (rebased tree, oracle worktree)

| suite | tests |
|---|---|
| topic-evidence (byte-pin) | 26 |
| week-gap discovery | 29 |
| citation refusals | 48 |
| over-match | 13 |
| unified-chain | 9 |
| scaled-cap | 9 |
| catalog-evidence-scoping | 5 |
| adaptive-relaxed (7 + 6 §118) | 13 |
| evidence-oracle unit | 11 |
| evidence-oracle integration | 4 |
| assume-context (§115) | 7 |
| no-reviewable-changes | 14 |
| **total** | **188 (188 pass / 0 fail)** |

Zero new failures vs the §117 161-test gate (15 new + 146 existing) plus §115 (7), §118 (+6) and no-reviewable (14). `eslint` 0 on all 10 changed/new modules and tests; §112 byte-pin green. No full-suite run (no `shared/` change; pre-existing environmental failures documented in `test-records/evidence-oracle/REPORT.md §6`).

## Deploy / rollback

FF push feature and `Agaseeyyy/main` (no force); regular parent merge preserving user work; one backend `:5000` restart from the parent backend dir; `EVIDENCE_ORACLE_ENABLED` and `CITATION_ASSUME_CONTEXT` absent from production env (both default OFF — merged inert).

Rollback: flags are already off, so the merged code is production-inert. To remove the code, `git revert 7812a597` (the §117 code+tests commit); docs commits may stay. §117 cache rollback (`oracle`-tagged `book_chunk` rows) is in `test-records/evidence-oracle/HANDOFF.md`.
