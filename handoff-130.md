# Handoff §130 — definitive LIVE §117 evidence-oracle receipt

**Full report:** `test-records/oracle-live-e2e/REPORT.md` (raw jobs, events, mapping, cache and cleanup receipts in the same folder).

## Result — SUCCESS

One Learning Plan week cited from **oracle-retrieved external evidence** and **accepted by the unchanged §112 judge**, then reproduced from cache with zero fetches. This closes the §126–§129 gap (offline golden only / fetch-without-acceptance / 401-blocked E2E).

- Clone `oracle_live_e2e_sql_20261125`, row 9 (`Week 15 – 16`), mapping `status=complete`, source `Databases and SQL: From 0 to 100`.
- **E1** (`ed3568076f30abceb497d94b`, `prop_e7c29cb206e35b4c000050e9`): 2 fresh Zenodo fetches, 12 lines, judge quote `parts of a SQL statement, including SELECT, FROM, and WHERE clauses` (verbatim external line), `method=semantic_judgment`, 41.1 s; 12 oracle-tagged `book_chunk` rows with key-free `https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content`.
- **E2** (`796abfecf48de84b6e50c98b`, `prop_9d6ed77a5e3c67ee57ee19f9`): `0 fetch(es), 1 cache hit(s)`, same quote and byte-identical citation, 30.9 s, same 12 cache rows.
- E3/E4 unnecessary; ≤4-run budget respected.

## Auth (the §128 blocker)

`POST /api/auth/sign-in/email` with `Origin: http://localhost:3000` and the seeded QA credentials already hard-coded in `test-records/no-reviewable-changes/fix/login-5001.cjs` (user defined at `backend/prisma/seed.js:21-25`) returned 200 on the candidate. Cookie jar = `better-auth.session_token` + `better-auth.session_data` (values masked; jar in `/tmp`, mode 0600, never in artifacts). Earlier 401s were stale cookies plus `QA_*` absent from shell and both `.env` files.

## Shaping / safety

- Harness-owned seed cloned; all other LP rows set to `CARE WEEK` so the oracle ran on exactly 1 week; exclusive selection of the thin book left the shaped week uncovered by normal rounds.
- Candidate `:5001` from the feature worktree with four oracle flags inline, verified via `/proc`; `:5000` (PID 517075) and prod untouched; no `.env` or code change.
- Cleanup: clone deleted (1), oracle cache rows deleted (12, 0 remain), candidate PID 535290 stopped, `:5000` still listening. Off-limits drafts never referenced (count-only scan = 0). Secret sweep over all artifacts = 0 matches.

## Recommendation

Keep `EVIDENCE_ORACLE_ENABLED=false` in prod by default. The receipt proves the mechanism works end-to-end, but acceptance required a deliberately shaped week; measure the natural accept rate on unshaped weeks before enabling by default. No code change proposed.

**Next free section: §131.**
