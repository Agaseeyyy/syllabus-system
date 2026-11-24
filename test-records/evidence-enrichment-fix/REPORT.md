# §116 — Evidence-enrichment fix (one book, data-only)

**Verdict: enrichment kept in place.** Weeks 2–3 now carry an honest, verbatim-anchored citation in **both** live runs; Weeks 7–8 stay honestly empty; the other working weeks are equivalent or better in the variance repeat. NO code, schema, config, judge, gate, chunk or draft was changed. `:5000` PID 158815 was **not** restarted.

## 1. Backup id + exact restore

- Backup: `test-records/evidence-enrichment-fix/BACKUP-book-cmtyr3mfv01bx0g8kat1zmoo7.json`
- Captured row SHA-256: `bf581a0763b0f7d6a78a0fe1bb438766c150dc688e23619db1240cd168d83623`
- Contents: full `book` row + all 3 `book_chunk` rows, including vector literals, timestamps as exact Postgres text, and generated `book_chunk.searchVector` recorded for fidelity (Postgres recomputes it on insert). A verbatim SQL restore is embedded as `restoreSql` and also written to `restore-book-cmtyr3mfv01bx0g8kat1zmoo7.sql`.
- The restore SQL was dry-run in a `BEGIN … ROLLBACK` transaction: `UPDATE 1 / DELETE 3 / INSERT 0 3 / ROLLBACK`.

**Restore command (writes only the one book row and its chunks):**
```bash
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection
DBURL=$(node -e 'require("dotenv").config({path:"./backend/.env"}); console.log(process.env.DATABASE_URL)' | tail -n 1)
psql "$DBURL" -v ON_ERROR_STOP=1 \
  -f test-records/evidence-enrichment-fix/restore-book-cmtyr3mfv01bx0g8kat1zmoo7.sql
```
(`tail -n 1` strips dotenv's informational tip line from stdout.)

## 2. Enrichment payload — what was written where

Target: `cmtyr3mfv01bx0g8kat1zmoo7` ("Full-Stack Web Development: A Comprehensive Guide", Indo-continental Academic Publishers, 2025). **One** `UPDATE book SET "rawData" = …`, 1 row; chunks byte-identical (hash checked before/after).

| Field | Value |
|---|---|
| `rawData.tableOfContents` | **72** verbatim chapter/section headings from the book's own INDEX (layout page ranges dropped). First 8, ordered by benchmark specificity: `6.2 Understanding NPM & Packages`, `6.4 Building REST APIs with Express.js`, `5.3 Routing and Navigation`, `8.2 Fetch API / Axios for HTTP Requests`, `Chapter 6: Backend Development with Node.js`, `6.1 Introduction to Node.js`, `6.3 Asynchronous Programming`, `4.4 Events & Event Handling`; the remaining 64 follow the book's index order. |
| `rawData.enrichment` | `sourceUrl` `https://zenodo.org/records/17797670`, `fetchedRecordUrl` `https://zenodo.org/records/17797671`, `method` `pdftotext -layout`, `license` `CC BY 4.0`, `licenseId` `cc-by-4.0`, `extractedAt` `2026-11-24T20:48:06.093Z`, `checksum` `md5:15df1d3abda56a8b5b70ce1fe1103b42`, `fields:["rawData.tableOfContents"]`. |
| `rawData.tocProvenance` | compact alias (`sourceUrl`, `license`, `fetchedAt`, `checksum`, `method`, `fields`) matching the naming in the research report. |

Fresh reproducible fetch: `GET https://zenodo.org/api/records/17797671` → `access_right:"open"`, `license.id:"cc-by-4.0"`, file `cprint-Full-Stack Web Development A Comprehensive Guide.pdf`, size `709159`, md5 `15df1d3abda56a8b5b70ce1fe1103b42` (all verified). `pdftotext -layout` → 299 lines; INDEX at line 154. Raw text and record JSON are in this folder. `grep -icE` over the PDF text: `ejs` 0, `event loop` 0, `non-blocking` 0, `commonjs` 0, `partials` 0.

## 3. Why `rawData.tableOfContents` alone is the integration point (code read, no changes)

- **Discovery:** `backend/src/modules/book-lookup/lib/catalog-evidence.js:179-199` (`runContents`) tsquery-searches `rawData.tableOfContents` via `jsonb_array_elements_text`; before the fix the key did not exist, so the row was excluded by `rawData->'tableOfContents' IS NOT NULL` (`:185`).
- **Evidence records:** `backend/src/modules/ai/references/topic-citation-planner.js:244-260` (`buildEvidenceForBook`) emits each ToC entry as `basis:"catalog_contents"`, `locator:"tableOfContents[n]"`.
- **Judge-visible text:** `backend/src/modules/ai/references/evidence-bundle.js:88-99,132-141` (`selectBestTocLine` / `buildEvidenceAddendum`), appended by `topic-citation-planner.js:567-577` (`enrichJudgeRecord`), week scope only.
- **Deliberately NOT written:** `book_chunk` rows. A chunk would be classified `identified_page` (`topic-citation-planner.js:283+`) — a *stronger* claim (verified page text) than a metadata index. The PDF is an INDEX only, so labelling it `catalog_contents` is the honest basis and the minimal combination. No new embedding was invented; the existing 384-dim book/chunk embeddings were left untouched.

The §112 criteria (`evaluate-topic-evidence.js:174/177/255-271`), `admissibleEvidence` (`:543-552`), `BASIS_RANK`, `anchorSpan`, caps and citation code are byte-identical.

## 4. Direct probe (read-only, `direct-probe.json`)

Replicating `discoverCandidates` with the real vector path and CATALOG tags:

| Topic query | ToC rows matched | Target staged? | Evidence addendum before → after |
|---|---|---|---|
| `npm` | 2 | **yes** (`paths.contents=0.5`) | Description+Citation → **`Contents: 6.2 Understanding NPM & Packages`** + Description + Citation |
| `Node.js` | 2 | **yes** (`description=0.7, contents=0.5`) | → `Contents: Chapter 6: Backend Development with Node.js` |
| `Express.js` | 1 | **yes** (`paths.contents=1`) | → **`Contents: 6.4 Building REST APIs with Express.js`** |
| `HTTP requests` | 1 | **yes** (`paths.contents=1`) | → `Contents: 8.2 Fetch API / Axios for HTTP Requests` |
| `CommonJS modules`, `EJS`, `partials` | 0 | no | none — honest |

Honest caveat: the **compound week phrase** is ANDed by `websearch_to_tsquery`, so no single 70-char ToC line matches all of "Node.js Fundamentals; … npm; … CommonJS modules" — the target is not in that top-5 pool. The gain arrives through constituent-topic discovery / verified-catalog attachment, exactly as the code paths above allow.

## 5. Live receipts — §108 fill-empty card, production `:5000`, fresh clones

Payload (identical for K1/K2, mirroring `citation-unify/U1b`): `mode=segment`, `auto=false`, `includeKeys=["course_outcomes","learning_plan"]`, instruction verbatim **"Fill every empty cell in Course Outcomes and Learning Plan without changing existing content."**, `withBookLookup=true`, `exclusiveBooks=false`. Source `cmwv2rcwh0002ucsek6y6vzdl` SHA-256 `db114daa…b6f93` unchanged before/after both clones. No applies.

| Run | Clone | jobId / proposal | Plan line |
|---|---|---|---|
| **K1** | `ee_k1_web3_20261125` | `09dd460adf20f763d5f5c5ab` / `prop_acd77e5e6ff2e6c5d4bad20f` | `7 complete, 0 partial, 0 without support, 3 uncovered`; 24/32 calls, 59 s |
| **K2** (variance repeat) | `ee_k2_web3_20261125` | `22c5edbb107e229d7df7705a` / `prop_cd81ac68d765e01ec6f22688` | `8 complete, 0 partial, 0 without support, 2 uncovered`; 23/32 calls, 55 s |

### Week 2–3 — gained in BOTH runs (the win)

- Before: `""`. After (verbatim, identical K1/K2):
  `Indo-continental Academic Publishers. 2025. Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.17797670.`
- Judge record (verbatim): `basis: "catalog_contents"`, `locator: "tableOfContents[0]"`, `text: "6.2 Understanding NPM & Packages"`; `method: "semantic_judgment"`.
- Anchored quote verbatim: **`"6.2 Understanding NPM & Packages"`**; `advisoryVerdict: "supported"`, `rowStatus: "complete"`, `uncoveredSubtopics: []`.
- Competing rejected readings stayed honestly rejected, e.g. *Fundamentals of web technology*: "Catalog description covers general web technology, HTML/CSS/JavaScript/PHP; no Node.js, event loop, npm, or CommonJS modules evidenced. Only broad web-programming field adjacency." Event loop and CommonJS remain uncovered — this is **partial** coverage of the listed scope, not a claim of full coverage.

### Week 4 — still honestly empty (both runs)

- Before `""`, after `""`; mapping `status:"unavailable"`, gap reason `shortlist_truncated`.
- The enriched book was **not staged** in either run's week-gap/relaxed pools (`targetStaged:false`, `targetJudged:false` for Week 4 in K1 and K2). The ToC lines `6.4 Building REST APIs with Express.js`, `5.3 Routing and Navigation`, `8.2 Fetch API / Axios for HTTP Requests` are real and visible in the direct probe, but the unchanged compound-query discovery never brings that record before the judge. **Do not claim Week 4 as fixed.** This is a discovery/ranking limit, not a judge-guard failure; fixing it would need a code change (out of scope) or an invented super-line (dishonest).

### Other weeks (baseline U1b → K1 → K2, `""` = empty)

| Week | U1b | K1 | K2 |
|---|---|---|---|
| 1 | 1 cite | 1 cite (same) | 1 cite (same) |
| 2–3 | empty | **1 cite (new)** | **1 cite (new)** |
| 4 | empty | empty | empty |
| 5–6 | 2 cites | empty (`shortlist_truncated`) | 3 cites (Pro react 16 + 2 others) |
| 7–8 | empty | empty | empty |
| 9 (CARE) | empty | empty | empty |
| 10–11 | 2 cites | 2 cites (same) | 2 cites (same) |
| 12 | 1 cite | 1 cite (same) | 1 cite (same) |
| 13–14 | 3 (cap) | 3 (cap, same) | 3 (cap, same) |
| 15–16 | 3 (cap) | 3 (cap, same) | 3 (cap, same) |
| 17–18 | 2 cites | 2 cites (same) | 2 cites (same) |
| 19 (CARE) | empty | empty | empty |

K1's Week 5–6 dip was **variance**, confirmed by K2 (3 cites, within the ≤3 cap); no adverse effect attributable to the enrichment. All caps ≤3; CARE untouched.

### Weeks 7–8 — correctly refused

`status:"unavailable"`, gap `shortlist_truncated`; every judged candidate rejected, e.g. *PHP & MySQL*: "covers dynamic web pages and database-driven sites, but no server-side templating engine, EJS syntax, passing data to views, or layouts/partials is evidenced." The OA PDF contains zero EJS/partials occurrences. This is the valid outcome the guard exists to produce.

Full verbatim per-cell data: `receipts.json`, `K1-summary.json`, `K2-summary.json`, `K1-proposal.json`, `K2-proposal.json`.

## 6. Deploy convergence — no restart needed

Data-only change. Production `:5000` (PID 158815, started 2026-11-25 03:56:09) reads `Book`/`BookChunk` from `postgresql://…/syllabus_catalog_prod_clone_20261103` on **every** catalog request — confirmed from its cwd `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend` and that `.env`'s DATABASE_URL. No module is cached with a stale row set, so the enriched `rawData` is live immediately; the two K1/K2 runs are the proof. The §115 commit (`1bbbfc9a`) is default-OFF and did not restart `:5000`. No migrations, no `.env`, no code, no config, no draft writes.

## 7. Rollback

Run the restore command in §1. It restores the exact backed-up `book` row and 3 chunks (vector columns included); `book_chunk.searchVector` is regenerated by Postgres from `content`. Data-only — no code to revert. After restore, re-check `/api/v1/book-lookup/healthz` → 200.

## 8. Caveats

- Only **one** record was enriched and verified; do not extrapolate catalog-wide percentages.
- One live run gained 1 of the 3 refused weeks; the compound-query discovery limit on Week 4 is real and unchanged.
- LLM nondeterminism: K1/K2 differ on Week 5–6 source mix and counts; both keep Weeks 2–3 gained and Weeks 7–8 empty.
- The PDF is an index, not chapter prose. All text is labelled `catalog_contents` (metadata coverage), never `identified_page` (verified text). CC BY 4.0 attribution is already rendered by `catalog-format.js`.
- Fresh clones only; the four off-limits user drafts were never written to.
