## §126 — Evidence-oracle source-ladder testing (rungs + end-to-end)

Next free section: **§127**.

**Deliverable:** `test-records/oracle-fallback-testing/{REPORT.md,HANDOFF-126.md}` (docs-only commit). Raw harness scripts and receipts remain in the same directory as untracked testing artifacts. No production code, schema, migration, `ai_config`, user-draft or citation-pipeline behavior was changed.

**Result:** all four rungs exercised directly on the merged code at `d77e73be`:
- R1 Zenodo OA PDF — works (12 verbatim CC BY 4.0 lines, full provenance, 2 fetches, cache write); mixed-deposit DOI pair rejected; cross-title valid deposit **accepted** (defect D1, HIGH).
- R2 Open Library — gate correct but structurally yields 0 lines for the catalog (24 thin ISBN books, 67 hits / 67 rejected); positive acceptance proven with injected matching-edition hits.
- R3 Google Books — self-disables without `GOOGLE_BOOKS_API_KEY` (absent locally); injected key + stub proves wrong-ISBN volume rejection.
- R4 Publisher — default OFF (`disabled`, 0 fetches); enabled yields real HTTP 404 (deepublish), 403 (Packt), 200-with-no-matching-heading (Wiley).
- Budgets (per-week 2, global 12, total time, week timeout, oversized PDF), stop-on-first-success, and cache hit/TTL/delete all verified with counters. D2 (LOW): budget exhaustion under-reported when the next rung is disabled.

**E2E:** candidate backend on `:5001` with `EVIDENCE_ORACLE_ENABLED=true` inline; production `:5000` untouched. 2 of ≤4 runs: E1 job `9a071300b1ad3ca80889dff1` / proposal `prop_ec9aa1e63ccc8ad8e48a6c0d`; E2 (rerun) job `85a116b90cda4f021021fd6d` / proposal `prop_8facf131506ff55578bc2f99`. Both reported `10 week(s), 8 fetch(es), 6 cache hit(s), 79 line(s)`; 6/10 weeks cache-served each run, mappings and judge verdicts all `unsupported` (no live accepted external line), CARE/Week-17/caps untouched. Candidate server stopped after E2.

**Recommendation:** leave `EVIDENCE_ORACLE_ENABLED` absent/false in production. Before any enablement, fix D1 (`fetchZenodoOa` must compare record title tokens with the book title; same for `fetchDoiLanding`), and optionally D2 (budget check before the disabled-rung `continue`). Rollback: flag off + restart; `DELETE FROM book_chunk WHERE "pageIdentity"->>'oracle' = 'true';`. No fix was applied — user approval required first.
