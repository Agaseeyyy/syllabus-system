# Handoff §133 — citation gaps on owner's empty-syllabus full/Auto draft (READ-ONLY)

**Full report:** `test-records/reliability-test-draft/REPORT.md` (+ `coverage-matrix.json`). No code/config/`ai_config`/schema/template/draft change; no applies; no backend restart; **0 controlled generation runs** (0/2 clone budget used). Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`, HEAD **`0e6164d9`** (verified in both worktrees and `Agaseeyyy/main` after `git fetch Agaseeyyy`, clean). DB `syllabus_catalog_prod_clone_20261103`. Backend `:5000` PID 631761 untouched. Draft `cmwvz3p2n0002gxsea1ptvodo` never written.

## Result

Three PROPOSED/unapplied 9-group full/Auto proposals on the empty draft (18:23/18:28/18:30 PHT): `prop_1e59ec728b39207b5808ad4a`, `prop_a5dee28605fe6902054c1e5a`, `prop_4f2ff17967c34a586c7d612b`. Metadata-verified non-CARE citation coverage: **7/11 (64%), 10/12 (83%), 7/11 (64%)** — §132's 8/11/8 counts were each one high. Draft `updatedAt` still `10:20:55.344Z`: no proposal applied.

- **Honest refusals rotate** (full-1 rows 7–10, full-2 rows 11–12) but carry real judge quotes; the accessibility/e-portfolio/final-integration cluster is empty in **all three** runs (2 honest refusals + 1 provider failure). Week 10 / Week 19 are CARE weeks with no mapping — expected-empty, confirmed by template markers.
- **full-3's four `provider_unavailable` weeks are NOT a provider outage.** The assessor LLM's decision fails strict Zod validation (`evaluate-topic-evidence.js:156-170,230-235` → `invalid_decision` → planner `sawUnavailable` → `provider_unavailable` at `topic-citation-planner.js:2088`). **10 of 11** non-CARE rows in full-3 carry `verdict:"unavailable", reason:"review could not be completed (invalid decision)"` — a run-wide formatting slip, not an outage; only 4 weeks had no surviving candidate. Discarded, unmerged commit `230289ac` documents the trigger (deepseek-flash appends a redundant `reason_*` key; historical diagnostics show the discarded verdict was often `supported`) and fixes it with `invalid_assessor_decision` labeling.
- **Defects:** `provider_unavailable` mislabel; assume-context writing non-evidence-verified citations into refused weeks (full-1 Week 1, full-2 Week 13); full-2 relaxed pass stopped on `total_budget_exhausted` before reaching its 2 empty weeks; full-3 had no relaxed pass, no assume-context, week-gap only 1 week → zero rescue for the failed weeks; no memoization; all proposals unapplied.
- **Reliability verdict:** a fourth run will change *which* weeks are empty, not fill them all. Expect ~7–10/11 non-CARE weeks. `provider_unavailable` is transient/nondeterministic (0/0/10 invalid decisions across the three runs) and a retry is likely to fix it; the chronic refusals are evidence-grounded and will persist in substance.

## Top remedies (not implemented)

1. Forward-port `230289ac` (strip redundant `reason_*` keys + distinct `invalid_assessor_decision`) — recovers up to 4 mislabeled weeks. 2. Bounded same-run retry of invalid decisions. 3. Surface decision failures distinctly from refusals in UI. 4. Reserve rescue budget for all empty weeks. 5. Memoize week-gap results. 6. Strengthen candidate pools for integration/e-portfolio weeks. Full ranked table in report.

## Evidence limits

Live backend stdout/stderr are sockets and `backend-main.log` is stale (18:03:28), so no exact-run phase lines or job IDs survive; all run facts are verbatim proposal metadata. Historical `invalid_decision` diagnostics (Nov 16–23) corroborate but are not tonight's logs. Full/Auto mode inferred (not persisted). Local `.env` has `EVIDENCE_ORACLE_ENABLED=true` (task brief said OFF) but 0 oracle sources/events appear in any proposal — no oracle influence. 0 clone runs; 0 writes.

**Next free section: §134.**
