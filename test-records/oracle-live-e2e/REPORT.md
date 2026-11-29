# §130 — definitive LIVE §117 evidence-oracle receipt (2026-11-25)

## Verdict: SUCCESS

One Learning Plan week was **cited from oracle-retrieved external evidence and accepted by the unchanged §112 judge**, then the same request was **served from cache on rerun** with zero outbound fetches and the identical citation. This closes the missing receipt from §126–§129 (offline golden only / evidence fetched but no acceptance / E2E blocked by 401).

- Shaped week: clone `oracle_live_e2e_sql_20261125`, LP row 9 (`Week 15 – 16`), mapping status **`complete`**.
- Book: `Databases and SQL: From 0 to 100` (`cmusresms00axis8k8t26ijdd`), thin record, DOI identity `10.5281/zenodo.19880169`.
- Judge acceptance is a **verbatim quote of an oracle-retrieved line**: `parts of a SQL statement, including SELECT, FROM, and WHERE clauses`.
- E1: 2 fresh Zenodo fetches, 12 lines, `semantic_judgment` → `supported`; E2: **0 fetches, 1 cache hit**, same quote and citation.

## Environment / preconditions (verified)

| Check | Result |
|---|---|
| Feature tip | `git fetch Agaseeyyy`; worktree `HEAD=6da91d18c436bd9a76dc43f50ab10f89961288e5`; parent worktree `HEAD=6da91d18…`; remote `main` and `feature/concept-match-judge-tier` both `6da91d18…` |
| Candidate `:5001` | `PORT=5001 EVIDENCE_ORACLE_ENABLED=true EVIDENCE_ORACLE_ZENODO=true EVIDENCE_ORACLE_OPENLIBRARY=true EVIDENCE_ORACLE_GOOGLE_BOOKS=true setsid node server.js`, cwd feature-worktree `backend/`, PID 535290, stdout/stderr `/tmp/opencode/oracle-e2e.log`, flags read from `/proc/535290/environ`, fds verified, healthz 200 |
| Local `:5000` | PID 517075, cwd `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`, listening before and after; **untouched** |
| Prod | **untouched** — no prod connection, file, env or deploy command in this task |
| DB | local clone `syllabus_catalog_prod_clone_20261103` (clone-draft writes only); no `.env` edit; no product code change |
| Off-limits drafts | none referenced in any script/artifact (count-only scan = 0) |

## Step 1 — Auth (the §128 blocker, solved)

Copied the working harness pattern from `test-records/no-reviewable-changes/fix/login-5001.cjs` and `test-records/oracle-fallback-testing/e2e-run.cjs`:

```
POST {BASE}/api/auth/sign-in/email
Origin: http://localhost:3000
{"email":"qa-instructor@cspc.edu.ph","password":"<seeded QA password>"}
```

The seeded user is defined in `backend/prisma/seed.js:21-25`; the password was already hard-coded in the older harness (absent from the shell and both `.env` files, which is why §128 saw no `QA_PASSWORD`). Login returned **HTTP 200** on the candidate. The response `Set-Cookie` jar contains `better-auth.session_token` and `better-auth.session_data` (values **masked**; jar kept at `/tmp/opencode/oracle-live-e2e-cookie.txt`, mode 0600, never in artifacts). The harness relogs in on any 401. E1 and E2 each used the same route; there were **0 re-authentications** during polling.

## Step 2 — shaped, winnable case (clone-only)

- **Book is still thin:** 0 `book_chunk` rows, no `rawData.tableOfContents`, nonempty description; `sourceUrls` = `https://doi.org/10.5281/zenodo.19880169` and `…19880168` (one Zenodo concept/version pair, so DOI identity is unambiguous). `isThinRecord` conditions re-confirmed against the live DB row.
- **Source draft:** harness-owned seed `oracle_smoke_web3_20261125` (not a user draft); fresh clone `oracle_live_e2e_sql_20261125`; seed hash unchanged after cloning (`clone-receipt.json`).
- **Shaped row 9 topic** (verbatim, chosen to match retrieved lines):
  `<p><strong>SQL SELECT statements and database queries</strong></p><ul><li>The SELECT statement is the most commonly used SQL command</li><li>parts of a SQL statement, including SELECT, FROM, and WHERE clauses</li></ul>`
- **All other LP rows set to `CARE WEEK`** in the clone, so oracle eligibility (instructional + still-uncovered week) applies to exactly one week. Oracle event confirms `1 week(s)`.
- **Why normal rounds leave it uncovered:** request used `includeKeys:["learning_plan"]`, `exclusiveBooks:true`, `selectedBookIds:[book]`, `withBookLookup:false`; the only staged book is the thin record whose description says only "Databases and SQL form the foundation…" and never names SELECT statements or query clauses. The oracle hook runs **after** all normal rounds on the still-uncovered week; `citation_plan` shows `1 complete, 0 partial, 0 without support` only after the oracle judgment (3/32 assessment calls, 0 campus/backup searches).

## Step 3 — live runs (candidate `:5001`, oracle ON)

| Run | Job / proposal | Oracle events (verbatim) | Mapping + judge | Citation text | Cache | Latency |
|---|---|---|---|---|---|---|
| **E1** fresh | `ed3568076f30abceb497d94b` / `prop_e7c29cb206e35b4c000050e9` | `Evidence oracle (zenodo): retrieved 12 evidence line(s) for «Databases and SQL: From 0 to 100».` · `Evidence oracle (§117): 1 week(s), 2 fetch(es), 0 cache hit(s), 12 line(s) in 6690ms. No judge criterion, cap or verdict class changed.` | row 9 `status=complete`, `sources[0].title=Databases and SQL: From 0 to 100`, `advisoryVerdict=supported`, `evidenceStatus=candidate`, `rowStatus=complete`, assignment `method=semantic_judgment`, **quote `parts of a SQL statement, including SELECT, FROM, and WHERE clauses`**; `bookContext` carries `External evidence: https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content (zenodo_oai_pdf, cc-by-4.0, retrieved 2026-11-25T05:29:07.643Z, identity doi=10.5281/zenodo.19880169).` | `Saman Siadati. 2021. Databases and SQL: From 0 to 100. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.19880169.` | 0 → **12** oracle-tagged `book_chunk` rows; key-free `sourceUrl` (below) | 41.1 s total; oracle 6.69 s; 3/32 calls; 9 s/240 s assessment |
| **E2** cache-first | `796abfecf48de84b6e50c98b` / `prop_9d6ed77a5e3c67ee57ee19f9` | `Evidence oracle (zenodo_oai_pdf): retrieved 12 evidence line(s) for «Databases and SQL: From 0 to 100».` · `Evidence oracle (§117): 1 week(s), 0 fetch(es), 1 cache hit(s), 12 line(s) in 1051ms. No judge criterion, cap or verdict class changed.` | same row 9 `complete`, same source, **same quote**, same `bookContext` provenance (locator now `cache+cache @ …`) | byte-identical citation string | **12 → 12**, same 12 row ids, no new inserts; `fromCache:true`, source `zenodo_oai_pdf` | 30.9 s total; oracle 1.05 s; 3/32 calls; 3 s/240 s assessment |
| **E3 / E4** | — | not run: E1 accepted and E2 reproduced from cache; the ≤4-run budget was not needed | — | — | — | — |

No relaxed-second-pass / web-gap / `no admissible external evidence` events fired in either run (`relaxedOrWebGapEvents: []`); there was no judge refusal to record. Job status `done`, `reasonCode: null`, terminal event `done: Draft completed.` in both runs. Requests were proposals only — no draft was applied.

### Cache row proof (key-free)

All 12 rows inserted by E1 carry the single URL:

```
https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content
```

E2 read those rows (no fetch) and produced the same accepted quote. Full predicate, counts and probe-correction note: `test-records/oracle-live-e2e/cache-proof.md`. Artifacts: `E1-cache-after.json`, `E2-cache-before.json`, `E2-cache-after.json`.

## Cleanup receipts

| Item | Receipt |
|---|---|
| Throwaway clone | `oracle_live_e2e_sql_20261125` deleted (`cleanup-receipt.json`, `deletedCloneCount:1`); harness seed unchanged |
| Oracle cache rows | 12 deleted, 0 remaining (`cleanup-receipt.json`) |
| Candidate `:5001` | PID 535290 SIGTERM, `/proc` entry gone, port free |
| `:5000` | PID 517075 still listening, same cwd, healthz 200 before and after |
| Prod | never contacted; no env, deploy or code change |
| Code / `.env` | no product-code change, no `.env` edit; at task start both worktrees + remote were at `6da91d18`; the only local commit after the runs is docs-only `da45a22d` in this worktree (not pushed); parent worktree and both remote refs remain `6da91d18` |

## Caveats

- Acceptance required deliberate clone shaping: a week whose topic is nearly verbatim the book's retrieved sentence, exclusive selection of the thin book, and all other rows set to CARE. Unshaped live weeks (§126) still produced honest refusals; real-world hit rate is unproven.
- One book, one external rung (Zenodo OA PDF), one judge provider (`deepseek-v4-1-flash-1017` via Mistral). The optional Google-rung case was not run — it was unnecessary once E1 accepted.
- The persisted mapping contract has no provenance field, so `basis` is projected to `catalog_contents`; the key-free source URL, license, retrieval time and DOI identity are preserved **inside the evidence text and locator** (see mapping evidence above).
- E1's first cache probe used a Prisma JSON predicate that could not match a JSON boolean; raw artifacts from that moment show `0`, corrected in `E1-cache-after.json` and documented in `cache-proof.md`. Oracle's own E1 event independently shows `0 cache hit(s) / 2 fetch(es)`.
- No proposal was applied to any draft; the "final references cell text" is the proposal's rendered citation value (operation `op_13030053…`), not an accepted edit to a saved syllabus.

## Recommendation

**Keep the flag OFF by default in production.** This receipt proves the mechanism is genuinely end-to-end correct — real external text is retrieved, the *unchanged* judge accepts a verbatim quote, and the cache makes reruns cheap — but the one success was obtained by shaping a clone week to the retrieved sentence. Before flipping the default, sample unshaped real weeks to measure the natural accept rate; until then, leave `EVIDENCE_ORACLE_ENABLED=false` in prod and enable it only per-request for controlled pilots on thin SQL/database records. No code change is proposed.

**Rollback / cleanup:** already done (cache rows deleted, clone deleted, candidate stopped); env flag was never set in prod.
