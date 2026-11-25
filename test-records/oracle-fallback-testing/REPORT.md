# §126 — §117 evidence-oracle source ladder: rung-by-rung + end-to-end testing

**Verdict:** 3 active rungs + 1 default-off rung, all exercised. R1 (Zenodo OA PDF) works and yields verbatim, provenance-tagged lines; R2 (Open Library) is identity-correct but structurally yields **0** lines for 24 catalog ISBN books (67 hits, 67 rejected); R3 self-disables cleanly without `GOOGLE_BOOKS_API_KEY`; R4 (publisher) is opt-in and degrades on 403/404. Budgets, stop-on-first-success and the cache all behave as designed. **One correctness defect found** (D1: cross-title DOI deposit accepted); no code changed. Oracle remains **DISABLED in production**; all pipeline runs used a candidate server on `:5001`, and `:5000` was never touched.

Receipts: `direct-results.json`, `direct-fixups.json`, `negative-gate.json`, `direct-log.txt`, `direct-fixups-log.txt`, `E1-*`, `E2-*`, `E2E-analysis.json`, `E2E-clone.json`, harness `.cjs` files (all in this directory). Secrets/URLs with tokens are masked in artifacts; the session cookie was kept at `/tmp/opencode/oracle-fallback-cookie.txt`, never in artifacts.

## 0. Environment / safety verification

- `git fetch Agaseeyyy`: `Agaseeyyy/main` = `d77e73bec0a87c18403ea07ec81198864d4b721f`; worktree `Documents/projects/personal/syllabus-system` (`main`) = `d77e73be`; this feature worktree (`fix/concept-match-judge-tier`) = `d77e73be`. The separate `~/.local/share/opencode/worktree/bbab95/evidence-oracle` (`fix/evidence-oracle`) is still at `373b8552` (pre-convergence tip, not used here).
- DB: `backend/.env` `DATABASE_URL` points to local clone `syllabus_catalog_prod_clone_20261103` (masked in artifacts). Only clone-draft rows and tagged `book_chunk` cache rows were written; all tagged rows created by testing were deleted at the end (12 + 12 removed, 0 remaining for the two tested book ids before E2E; 12 remain for E1/E2 cache).
- Prod: read-only probe only (`ssh -o BatchMode=yes my-oracle-vps`, `docker exec postgres psql … SELECT count(*)`); no env/flag or DB change.
- Candidate server: `PORT=5001 HOST=127.0.0.1 EVIDENCE_ORACLE_ENABLED=true node server.js` from this worktree's `backend/`; `/proc/<pid>/environ` confirmed `PORT=5001`, `HOST=127.0.0.1`, `EVIDENCE_ORACLE_ENABLED=true`. Parent `.env` untouched. Server stopped after E2 (exit 143 SIGTERM); `:5000` (PID 462474) still listening.
- User drafts listed in the directive were never read for writing or written; source-draft hashes were recorded before/after clone (`E2E-clone.json`, seed unchanged).

## 1. Task 0 — the ladder as built (exact names and defaults)

Variable names in code carry the `EVIDENCE_ORACLE_` prefix (the abbreviated names in the directive do not exist). Defaults are frozen at `evidence-oracle.js:30-35`; env keys at `:22-28`; parsing at `:39-52`. `oracleFlag` treats any string other than `false`/`0` as true; `oracleEnv` with `integer:true` floors non-negative numbers and falls back otherwise.

| Rung | Toggle (default) | Identity gate | Stop semantics | Key file:line |
|---|---|---|---|---|
| 1a Zenodo OA record + CC PDF | `EVIDENCE_ORACLE_ZENODO` (**true**) | DOI only; Zenodo recid/conceptrecid must contain **every** DOI recid on the record; `access_right` open/absent; license + PDF + `pdftotext`; PDF ≤ `MAX_PDF_BYTES`; lines ≤ `MAX_LINES` | first rung with ≥1 admissible line **wins**; `break` | `evidence-oracle.js:227-287` (gate `:242-250`, PDF `:257-275`, lines `:280-286`) |
| 1b DOI landing (non-Zenodo DOI) | same toggle | landing HTML must contain the exact DOI; PDF link from that landing | as above | `:292-327` |
| 2 Open Library `search/inside.json` | `EVIDENCE_ORACLE_OPENLIBRARY` (**true**) | hit's `edition.key`/`editions[].key`/`isbn`/`publishers` must match the resolved ISBN, or exact title+author, or DOI | as above; up to `MAX_LINES` hits accumulated **within** this rung | `:331-366` (gate `:133-161`, call `:348`, tally `:364`) |
| 3 Google Books volumes | `EVIDENCE_ORACLE_GOOGLE_BOOKS` (**true**, self-disables without `GOOGLE_BOOKS_API_KEY`) | `industryIdentifiers` ISBN match, or exact title+author and one volume; snippet must mention topic | as above | `:369-398`, gate `:399-406`, self-disable `:371-372` |
| 4 Publisher/product page | `EVIDENCE_ORACLE_PUBLISHER` (**false**) | URL must already be in `book.sourceUrls` (exclude doi.org/zenodo.org/koha); bot challenge rejected; heading must mention topic | as above | `:410-433`, URL filter `:412-414`, default `:32` |

Master: `EVIDENCE_ORACLE_ENABLED` (**false**) gates both the planner hook (`topic-citation-planner.js:1811`) and `collect()` (`evidence-oracle.js:50-52`, `:515`). Thin-record admission: `isThinRecord` = no ToC line ≥6 chars, no supplied chunk ≥12 chars, non-empty description (`evidence-oracle.js:163-168`; planner enforces at `:1866`). Identity precedence: single DOI → ISBN-13 → ISBN-10 → exact title+single author; ambiguity = SKIP (`resolveIdentity :107-129`; two Zenodo recids are kept as ONE deposit candidate pair at `:111-117`).

**Stop vs accumulate:** `collect()` loops the ladder in order and `break`s on the first rung returning any record (`evidence-oracle.js:559-565`); later rungs are never attempted, and later events are absent. Within a winning rung, up to `MAX_LINES` (12) lines are accumulated (`selectTocLines :210-223`, OL loop `:347-363`). `sources` reports the rung name for a fresh fetch (`:561`) and the provenance method for a cache hit (`:528`).

**Budget enforcement points:** `budgetReason` checks global → per-week → total-time (`evidence-oracle.js:489-494`) at each *enabled* rung start (`:550-551`) and inside every `get()` (`:495-511`); counters increment before fetch (`:498-499`), so failed fetches count. Planner also caps eligible weeks by remaining judge calls and checks elapsed time (`topic-citation-planner.js:1816-1819`, `:1833-1836`).

**Cache:** read `book_chunk` rows tagged `pageIdentity->>'oracle'='true'`, match by `identityFingerprint` and TTL freshness (`readCache :438-456`), then re-gate every line against the current week's topic (`:524-525`); fresh hit returns `fromCache:true` with zero fetches (`:526-530`). Write deletes tagged rows for the same `sourceUrl`, then inserts tagged rows with `{oracle:true,version:1,oracleIdentity,prov}` (`writeCache :458-481`); `TTL_MS=604800000` (7d), `retrievedAt` is in `prov`, and rollback is a `DELETE` on the oracle tag (`:473`, DESIGN §6).

Other defaults: `EVIDENCE_ORACLE_FETCHES_PER_WEEK=2`, `_MAX_WEEKS=19`, `_GLOBAL_FETCH_BUDGET=12`, `_WEEK_TIMEOUT_MS=20000`, `_TOTAL_BUDGET_MS=60000`, `_MAX_PDF_BYTES=2500000`, `_MAX_LINES=12` (`evidence-oracle.js:30-35`; planner mirrors max weeks/total budget/per-week at `:1817,:1823-1824`).

## 2. Task 1 — rung matrix and receipts

Status legend: **works** = real endpoint produced admissible evidence; **structurally limited** = endpoint reachable but gate rejects catalog hits; **needs key** = rung requires a missing key; **disabled** = toggle off / self-disabled.

| Rung | Status here | Headline receipt |
|---|---|---|
| R1 Zenodo | **works** | `R1-databases-clean-real`: `attempts=[{"source":"zenodo","status":"ok","lines":12,"license":"cc-by-4.0"}]`, `globalFetches:2` (record+PDF), 12 lines ≤12. `R1-fullstack-thin-variant`: same, 12 lines. Negative mixed-deposit pair → `identity_rejected`, 0 lines. **D1**: cross-title valid deposit → `ok`, 3 wrong-book lines. |
| R2 Open Library | **structurally limited** (gate works) | 24 thin ISBN CSPC books: **67 hits, 67 rejected, 0 accepted**, all `no_admissible_hits`. Stubbed positive: `{"source":"openlibrary","status":"ok","lines":1,"rejected":1,"hits":2}`; two-hit stub accumulates `lines:2`. One Duckett run transiently hit `search_unavailable / "fetch failed"`; a repeat via curl returned HTTP 200 / 3 hits. |
| R3 Google Books | **needs key** (self-disabled) | `GOOGLE_BOOKS_API_KEY` absent in process env and `backend/.env`; attempts include `{"source":"google_books","status":"no_api_key"}`, ladder continues. With injected fake key + stub: `{"source":"google_books","status":"ok","lines":1,"volumes":2}` (wrong-ISBN volume rejected). No real key available — quota path untested. |
| R4 Publisher | **disabled by default / works when enabled** | default: `{"source":"publisher","status":"disabled"}` and 0 fetches. Enabled: deepublish URL → `page_unavailable` detail `HTTP 404 …`; Packt URL → `HTTP 403 …`; Wiley URL → `no_matching_lines` (HTTP 200, no topic heading). |

### R1 verbatim evidence (clean cache, real network)

`cmusresms00axis8k8t26ijdd` — identity `{"via":"doi","value":"10.5281/zenodo.19880169","alternatives":["…19880169","…19880168"],"proof":{"doi":"…19880169","candidates":[…]}}`; `isThinRecord:true` (0 ToC, 0 chunks). Verbatim 12 lines (`direct-fixups.json`):

```
17 Window Functions and Analytical SQL 145
The SELECT statement is the most commonly used SQL command. It
parts of a SQL statement, including SELECT, FROM, and WHERE clauses.
Window Functions and Analytical SQL
Window functions are a powerful feature in SQL that enable advanced analytical
17. Window Functions and Analytical SQL
queries. Window functions are a cornerstone of analytical SQL. They enable
17. Window Functions and Analytical SQL
Window functions can also be combined with other SQL features. For
17. Window Functions and Analytical SQL
This chapter introduced window functions and analytical SQL, which are essen-
1. What are window functions in SQL?
```

Provenance (first record): `sourceUrl=https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content`, `method=zenodo_oai_pdf`, `license=cc-by-4.0`, `retrievedAt=2026-11-25T03:49:36.756Z`, `matchedIdentity={via:doi,value:10.5281/zenodo.19880169,…}`, `pageIdentity={kind:toc_index,pageRef:line:194}`, `checksum=4d432fc8ac5ac4ccd13a902fc3eced16b4eef774400d2df47911413d7485b194`, `basis=oracle_oa_toc`, `locator=zenodo:19880169#toc[193]`.

`cmtyr3mfv01bx0g8kat1zmoo7` (Full-Stack Web Development) is **not thin as catalogued** (72 ToC lines): `skippedReason:"not_thin"`, no fetch. With `tableOfContents` cleared in a harness-only clone of the object: 12 lines, first three `FULL-STACK WEB DEVELOPMENT`, `FULL-STACK WEB DEVELOPMENT`, `Book Title Full-Stack Web Development: A`; provenance `sourceUrl=https://zenodo.org/api/records/17797671/files/cprint-Full-Stack%20Web%20Development%20A%20Comprehensive%20Guide.pdf/content`, CC BY 4.0. This is an admission-gate property, not a defect.

Negative gate (`negative-gate.json`): DOI pair `19880169 + 6927051` → `{"source":"zenodo","status":"identity_rejected","detail":"…not one Zenodo deposit (19880169,19880168,zenodo.19880169,zenodo.19880168)"}`, Zenodo contributed 0 lines.

### R2 / R3 / R4 detail

- ISBN books tested directly: Duckett `PHP & MySQL` (`9781119149224`), `Data communication networks` (`9789350141700`), `Fundamentals of computer programming and information technology` (`9788188458325`), `Systems analysis and design` (`9781867348993`), plus 24-book catalog sample. Duckett is not thin as catalogued (1 ToC line + 8 chunks); thin variant used for gate tests. Sample attempt example: `[{"source":"zenodo","status":"not_applicable"},{"source":"openlibrary","status":"no_admissible_hits","lines":0,"rejected":2,"hits":2},{"source":"google_books","status":"no_api_key"},{"source":"publisher","status":"disabled"}]`. Positive gate proof (`identityGate` with ISBN hit): accepted edition `{"editions":[{"isbn":["9781119149224"]}]}`, rejected wrong-book `{"/books/OL999M","9780000000000"}` with `{{{CommonJS}}}` snippet; unit suite also covers this (`backend/tests/ai-evidence-oracle.test.js:86-101`).
- R3 keyed stub (`GOOGLE_BOOKS_API_KEY` masked as `TEST-TOKEN-REDACTED`): attempts `[{"source":"zenodo","status":"disabled"},{"source":"openlibrary","status":"disabled"},{"source":"google_books","status":"ok","lines":1,"volumes":2},…]`; accepted text `PHP and MySQL database queries are used in dynamic web pages`, wrong-ISBN volume rejected.
- R4 attempts, default OFF: `[{"source":"zenodo","status":"disabled"},{"source":"openlibrary","status":"disabled"},{"source":"google_books","status":"no_api_key"},{"source":"publisher","status":"disabled"}]`, `globalFetches:0`. ON: same first three, then `{"source":"publisher","status":"page_unavailable","detail":"HTTP 404 for https://repository.deepublish.com/…"}`.

### Fallback ordering (verbatim `attempts`)

| Case | Attempts (verbatim, cache line omitted where noted) |
|---|---|
| (a) ISBN only, no DOI — `R2-datacom-real` | `[{"source":"zenodo","status":"not_applicable"},{"source":"openlibrary","status":"no_admissible_hits","lines":0,"rejected":2,"hits":2},{"source":"google_books","status":"no_api_key"},{"source":"publisher","status":"disabled"}]` |
| (b) no DOI/ISBN — `fallback-no-id-all-rungs-on` | `[{"source":"zenodo","status":"not_applicable"},{"source":"openlibrary","status":"no_admissible_hits","lines":0,"rejected":3,"hits":3},{"source":"google_books","status":"no_api_key"},{"source":"publisher","status":"page_unavailable",…HTTP 404…}]` |
| (c) R1 miss → R2 hit, stub | `[{"source":"zenodo","status":"not_applicable"},{"source":"openlibrary","status":"ok","lines":1,"rejected":0,"hits":1},…]`; **no** `google_books`/`publisher` attempt, `sources:["openlibrary"]` — proves stop-on-first-success. |
| R1 identity reject → ladder continues | `[{"source":"zenodo","status":"identity_rejected",…},{"source":"openlibrary","status":"no_admissible_hits","rejected":3},{"source":"google_books","status":"budget","reason":"per_week_fetch_budget"}]` |

### Budgets (asserted counters)

| Guard | Receipt |
|---|---|
| per-week = 2 | `stats:{"globalFetches":2,"weekFetches":{"budget-per-week-surfaced":2}}`; attempts `[zenodo:disabled, openlibrary:no_admissible_hits, google_books:no_admissible_volumes, publisher:budget(per_week_fetch_budget)]`, `skippedReason:"per_week_fetch_budget"` |
| global = 12 | 7 `collect()` calls on one oracle: `globalFetches:12`, `weekFetches` six weeks × 2; week 7 `fetches:0`, `skippedReason:"global_fetch_budget"`, attempts `[zenodo:disabled, openlibrary:budget]` |
| total time | `EVIDENCE_ORACLE_TOTAL_BUDGET_MS=0` → `skippedReason:"total_time_budget"`, `globalFetches:0`, attempts `[zenodo:disabled, openlibrary:budget(total_time_budget)]` |
| week timeout | `EVIDENCE_ORACLE_WEEK_TIMEOUT_MS=1` with aborting stub → `{"source":"openlibrary","status":"search_unavailable","detail":"The operation was aborted due to timeout"}` |
| oversized PDF | `EVIDENCE_ORACLE_MAX_PDF_BYTES=8`, 40-byte stub PDF → `{"source":"zenodo","status":"pdf_unavailable","detail":"body_too_large (40 > 8)"}`; 2 fetches consumed, next rung `budget` |
| global cap remains | E2E terminal reported 8 fetches for 10 weeks, within 12 |

### Cache receipts

- Clean-cache first call: `fromCache:false`, `fetches:2`, 12 tagged rows written, `attempts:[{"source":"zenodo","status":"ok","lines":12,"license":"cc-by-4.0"}]`.
- Immediate second call with a fetch function that throws: `fromCache:true`, `fetches:0`, `attempts:[{"source":"cache","status":"hit","lines":12}]`, **zero** fetch invocations, identical 12 lines.
- TTL path: forced `pageIdentity.prov.retrievedAt` 8 days into the past → `fromCache:false`, `fetches:2`, 12 lines, row count stayed 12 (delete-then-insert, no duplicates), then rows deleted.

## 3. Defects found

**D1 — Zenodo identity gate does not check the record's title (HIGH).** `fetchZenodoOa` proves only that every candidate recid belongs to the fetched Zenodo deposit (`evidence-oracle.js:242-250`); it never compares `json.metadata.title` with `ctx.book.title`, contrary to DESIGN.md:12/42 ("a DOI whose title tokens disagree with the record → skip"). Mutating the *Databases and SQL* book's DOI to the valid Full-Stack deposit (`10.5281/zenodo.17797670` + version `…17797671`) produced `{"source":"zenodo","status":"ok","lines":3,"license":"cc-by-4.0"}` with lines `MongoDB, SQL, and extends to advanced topics including Microservices,`, `4.2 Functions & Control Structures`, `7.1 SQL vs NoSQL Databases` — text from a different book attributed to the catalog record and cached with `matchedIdentity.via:"doi"`. Minimal fix (not applied): in `fetchZenodoOa`, after fetching the record and before accepting the family, require normalized title-token overlap between `String(json.metadata?.title ?? "")` and `ctx.book.title` (reuse `tokensOf`/`lineMentions` at `:63-74` with a ≥1 distinctive-token rule, or exact normalized title); on mismatch push `{source:"zenodo",status:"identity_rejected",detail:"title_mismatch"}` and return. Same guard belongs in `fetchDoiLanding` (`:292-327`). No behavior change needed in the judge, planner or cache.

**D2 — budget exhaustion is under-reported when a later rung is disabled (LOW, observability only).** The enabled check precedes the budget check (`evidence-oracle.js:549-551`), so with the default `publisher:false`, a week that has already spent 2 fetches ends with `skippedReason:"no_admissible_external_evidence"` rather than `"per_week_fetch_budget"` (the first harness run showed exactly this). Enforcement is still correct (no extra fetch). Minimal fix (not applied): evaluate `budgetReason(weekKey)` before the `if (!rung.enabled)` branch so the terminal diagnostic and event say `budget`.

No defect blocked the matrix. Stub-client `cache:write_failed` entries in harness JSON are artifacts of the in-memory stub (`$queryRaw` returns `[]`, so `nextIndex` is undefined at `:467`); they never occur with the real Prisma client.

## 4. Task 2 — E2E pipeline (candidate server, 2 of ≤4 runs)

| Run | Job / proposal | Oracle events | Terminal diagnostic | Mapping / judge | Cache |
|---|---|---|---|---|---|
| **E1** (fresh clone) | `9a071300b1ad3ca80889dff1` / `prop_ec9aa1e63ccc8ad8e48a6c0d` | 10 `grounding_gap` oracle lines; 4 `zenodo` (fresh rung), 6 `zenodo_oai_pdf` (cache method), 0 `no admissible` | `10 week(s), 8 fetch(es), 6 cache hit(s), 79 line(s) in 29495ms. No judge criterion, cap or verdict class changed.` | all 10 LP mappings `unsupported` (empty sources/evidence); `referenceReview` verdicts all `unsupported`, `evidenceStatus:"unavailable"`; **no accepted external line to quote** | 12 tagged `book_chunk` rows for `cmusresms…` |
| **E2** (same clone, rerun) | `85a116b90cda4f021021fd6d` / `prop_8facf131506ff55578bc2f99` | identical 4 fresh / 6 cache-method split | `10 week(s), 8 fetch(es), 6 cache hit(s), 79 line(s) in 31464ms. …` | same 10 `unsupported`; no accepted quotes | row count still 12 (no duplicates); 6/10 weeks served from cache with zero fetch for those weeks |

Payload (mirrors §108 / citation-unify U1b): `mode:"segment"`, `auto:false`, `includeKeys:["course_outcomes","learning_plan"]`, `instruction:"Fill every empty cell in Course Outcomes and Learning Plan without changing existing content."`, `withBookLookup:false`, `selectedBookIds:["cmusresms00axis8k8t26ijdd"]`, `exclusiveBooks:true` (forces the thin candidate into the pool, as in §117 O7). Clone `oracle_fallback_e2e_web3` was freshly created and row 9 (`Week 15 – 16`) narrowed to `Window Functions and Analytical SQL` with empty references; seed `oracle_smoke_web3_20261125` hash unchanged.

Cache-first proof is twofold: (i) 6 of 10 weeks each run emitted the cache-method source name `zenodo_oai_pdf` (fresh fetches emit the rung name `zenodo`) and the direct probe showed `fromCache:true` / `fetches:0` / 0 fetch invocations; (ii) the remaining 4 weeks legitimately re-fetch because `collect()` re-gates cached lines against each week's own topic (`:524-525`) — those topics (Node.js, Express, EJS, final project) do not mention SQL/Window functions. A global `fetches:0` pipeline rerun is therefore not expected with this fixture; this is designed behavior, not a cache failure.

CARE / Week-17 / caps: this Web-3 clone has **no CARE-labelled LP row** (before and after); `Weeks 17 – 18` references stayed empty (`refsLen 0 → 0`); every LP row's `references` length stayed 0 before/after, so reference caps were untouched. `citation_plan` still `11/32` assessment calls, `42s/240s`; no judge criterion, cap or verdict class changed. Judge live acceptance: none — all verdicts unsupported; the acceptance half (external line quoted → `supported`, `External evidence:` in `bookContext`) remains covered by the offline golden test `backend/tests/ai-evidence-oracle-integration.test.js`, consistent with §117 REPORT §6 (live judge often refuses off-topic external lines; no floor was lowered).

Observability caveat: the terminal `evidence_oracle_diagnostics` event is truncated at 300 characters by the event bus, so per-week verdict arrays cannot be read from the event; the aggregate counts in the `citation_reuse` event are complete and were used above.

## 5. Recommendation / rollback

- **Keep `EVIDENCE_ORACLE_ENABLED` absent/false in production.** With it on, expected effect is: R1 adds up to 12 CC-licensed, provenance-tagged lines per eligible thin DOI book (works on this host, 2 fetches/week, cached 7d); R2 costs one fetch/week but yields 0 admissible lines for the current ISBN holdings (strict edition gate working as intended); R3 costs 0 fetches without a key and cannot contribute; R4 stays off unless explicitly toggled and mostly 403/404 here. Judge verdicts in these runs did **not** change from `unsupported`, so enabling mainly adds transparency text and fetch/cache cost, not citations.
- **Do not set `GOOGLE_BOOKS_API_KEY` without a keyed quota**: anonymous quota on this shared IP is 0 (design §4); a key would require re-testing R3 identity and masking it in every artifact.
- **Kill switch:** unset/`false` the master flag and restart the backend; planner never requires the module at `:1811`, output is byte-identical. Cache rollback: `DELETE FROM book_chunk WHERE "pageIdentity"->>'oracle' = 'true';` (scoped by `bookId` if desired). No schema/migration/`ai_config`/user-draft changes were made.
- **Before enabling:** fix D1 (title-token check in both DOI rungs) — it is the only observed correctness risk; optionally fix D2 for accurate budget telemetry. No code fix was applied in this task (report + handoff commit only).

## 6. Caveats

1. The requested source draft `cmwv2rcwh0002ucsek6y6vzdl` is absent from both the local clone DB and the prod DB (read-only `SELECT count(*) = 0`). A fresh clone was therefore seeded from the prior unshaped Web-3 clone `oracle_smoke_web3_20261125`; its seed hash is unchanged and the clone contents match the Web-3 fixture used in §117 receipts.
2. Full-Stack book has a catalogued ToC and Duckett has ToC + chunks, so direct rung tests used harness-only thin variants; real pipeline candidate (`cmusresms…`) is genuinely thin (0 ToC, 0 chunks).
3. R3 real/quota path and publisher ToC extraction from a 200 page were not positively demonstrated (no key; Wiley 200 produced no topic-token heading). Packt 403 and deepublish 404 were captured live; research receipt `test-records/evidence-oracle/research/EVIDENCE-SOURCES-REPORT.md:97,189` independently records Packt 403.
4. Two pipeline runs used (limit ≤4); no applies, no user-draft writes. Stubbed fetch cases are labelled `source:"stub"` in receipts.
5. Harness scripts and raw receipts are left as untracked artifacts in this directory; the commit for this task contains only this report and the §126 handoff (docs-only).
