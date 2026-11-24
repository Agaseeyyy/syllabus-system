# §117 — Judge-time evidence oracle (Phase 1) — report

**Worktree:** `/home/agaseeyyy/.local/share/opencode/worktree/bbab95/evidence-oracle`
**Branch:** `fix/evidence-oracle` (local commits only; **no push**).
**Base:** converged §114 line `c4300b1d`; code+tests commit `5189bffc`.
**DB:** `syllabus_catalog_prod_clone_20261103` — reads + oracle evidence-cache rows only; no schema, ai_config or named-draft writes (source drafts hash-verified unchanged on every clone).

## 1. Design summary

`claim → resolve identity → retrieve → anchor with provenance → UNCHANGED judge → cache`. A bounded, opt-in oracle runs **after** all existing citation rounds and only for weeks still uncovered. It supplies real external text for *thin* catalog records (title + description, no ToC/chunks), identity-gated to the exact book, and feeds that text through the existing `admissibleEvidence` → §76 excerpt selector → `decide()` → §112 judge. It can only ADD evidence; if no line survives the gates, the honest refusal stands. Full design: `DESIGN.md`; research receipts: `research/EVIDENCE-SOURCES-REPORT.md`, `research/enrichment-fix/`.

## 2. File / module map (line refs on final code)

| File | Lines | Change |
|---|---|---|
| `backend/src/modules/ai/references/evidence-oracle.js` | 107 `resolveIdentity`, 133 `identityGate`, 163 `isThinRecord`, 227 Zenodo, 331 Open Library, 369 Google, 410 publisher, 438/458 cache, 484 factory, 513 `collect`, 541 ladder | **NEW** module |
| `backend/src/modules/ai/references/topic-citation-planner.js` | 401 `EXCERPT_BASIS_PREFERENCE`, 413 `persistedEvidenceRecord`, 636 `oracleNote`, 1717–1841 oracle phase, 1850 summary, 1904 persistence projection | hook + provenance note + projection only |
| `backend/src/modules/ai/references/evidence-bundle.js` | 150 `oracleEvidenceId`, 155 `withOracleProvenance` | additive provenance shaping |
| `backend/src/modules/ai/references/constants.js` | `ORACLE_BASIS` | names only |
| `backend/tests/ai-evidence-oracle.test.js` / `…-integration.test.js` | 11 / 4 tests | focused unit + golden |
| `test-records/evidence-oracle/` | `DESIGN.md`, `REPORT.md`, `clone.cjs`, `inject-o1.cjs`, `adjust-o1.cjs`, `live-oracle-probe.cjs`, `run.cjs`, `O*-*.json`, `live-probe-*.json` | receipts |

`evaluate-topic-evidence.js` (§112 judge) and the shared Zod mapping schema are **not edited**.

## 3. Ladder — status on this VPS

| Rung | Toggle (default) | Measured status | Gate |
|---|---|---|---|
| Zenodo OA record + CC PDF | `EVIDENCE_ORACLE_ZENODO` (true) | **WORKS** when the request uses a plain tool UA (`evidence-oracle/1.0`); browser-shaped UAs get HTTP 403 from the shared IP; `pdftotext -layout - -` works (`/usr/bin/pdftotext`) | Zenodo `id`/`conceptrecid` must contain every DOI recid (concept+version pair = one deposit; two deposits = reject), open access, license, 2.5 MB cap |
| Open Library search-inside | `EVIDENCE_ORACLE_OPENLIBRARY` (true) | **WORKS**, but probe hits belonged to other books | strict edition/ISBN match; wrong-book hits rejected (live: 3/3 rejected) |
| Google Books volumes | `EVIDENCE_ORACLE_GOOGLE_BOOKS` (true; self-disables without key) | shared-IP anonymous quota 0 (429 `RESOURCE_EXHAUSTED`) | `industryIdentifiers` ISBN; no key → `no_api_key` |
| Publisher/product page | `EVIDENCE_ORACLE_PUBLISHER` (**false**) | opportunistic (Springer/Wiley fetched in research; Packt 403) | URL must already be in `sourceUrls` |

## 4. Env flags / defaults

`EVIDENCE_ORACLE_ENABLED` **false** (master, production-inert); `…_ZENODO`/`…_OPENLIBRARY`/`…_GOOGLE_BOOKS` true; `…_PUBLISHER` false; `…_FETCHES_PER_WEEK` 2; `…_MAX_WEEKS` 19; `…_GLOBAL_FETCH_BUDGET` 12; `…_WEEK_TIMEOUT_MS` 20000; `…_TOTAL_BUDGET_MS` 60000; `…_TTL_MS` 604800000 (7 d); `…_MAX_PDF_BYTES` 2500000; `…_MAX_LINES` 12; `GOOGLE_BOOKS_API_KEY` absent (rung self-disables).

**Budget math.** Eligible weeks ≤ min(19, remaining judge calls); ≤2 outbound fetches/week, ≤20 s/week, ≤12 fetches and ≤60 s per run. The shared 32-call / 4-minute judge allowance is unchanged; one batched judge wave per week, and `assessmentExhausted()` stops the oracle. Worst case observed live: 0 fetches / 9 cache hits / 108 lines in 5.3 s.

## 5. Tests / gates

**New:** 11 unit + 4 golden = **15 tests, 0 failures** (`ai-evidence-oracle.test.js`, `ai-evidence-oracle-integration.test.js`). Golden: thin record + admissible external line → mock judge accepts `12.1 The SELECT Statement` and sees `External evidence:` in `bookContext`; wrong-book OL hit → identity gate rejects, unchanged honest refusal; no source → honest refusal + transparency event; flag OFF → 0 collect calls and byte-identical mappings (row id excluded).

**Existing suites re-run (161 tests, 0 failures):** topic-evidence 26, week-gap 29, refusals 48, over-match 13, unified-chain 9, scaled-cap 9, catalog-evidence-scoping 5, adaptive-relaxed 7, plus the 15 new. `npx eslint` clean on all four changed modules and both new tests. §112 byte-identity is asserted twice (existing relaxed-pass test + new unit test quoting the criteria fragments and verdict enums).

## 6. Live receipts (candidate server from THIS worktree, `PORT=5001`, `EVIDENCE_ORACLE_ENABLED=true`; production `:5000` PID 158815 never touched)

### O1 — real fetch path on a thin book (not the enrichment target)

Book `cmusresms00axis8k8t26ijdd` — *Databases and SQL: From 0 to 100* (OPEN_ALEX, description 2173 chars, `tableOfContents` 0, sourceUrls two Zenodo DOIs). Verbatim receipt `live-probe-1795555250525.json`:

```
identity: {"via":"doi","value":"10.5281/zenodo.19880169",
  "alternatives":["10.5281/zenodo.19880169","10.5281/zenodo.19880168"],
  "proof":{"doi":"10.5281/zenodo.19880169","candidates":[…]}}
attempts: [{"source":"zenodo","status":"ok","lines":12,"license":"cc-by-4.0"}]
lines (verbatim, first 5):
  "17 Window Functions and Analytical SQL 145"
  "The SELECT statement is the most commonly used SQL command. It"
  "parts of a SQL statement, including SELECT, FROM, and WHERE clauses."
  "Window Functions and Analytical SQL"
  "Window functions are a powerful feature in SQL that enable advanced analytical"
provenance (first record):
  basis oracle_oa_toc; locator zenodo:19880169#toc[193];
  sourceUrl https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content;
  method zenodo_oai_pdf; license cc-by-4.0; retrievedAt 2026-11-24T21:20:47.628Z;
  matchedIdentity {via doi, value 10.5281/zenodo.19880169, proof …};
  pageIdentity {kind toc_index, pageRef line:194};
  checksum 4d432fc8ac5ac4ccd13a902fc3eced16b4eef774400d2df47911413d7485b194
stats: globalFetches 2 (record + PDF), weekFetches {live-probe:2}
```

The judge-acceptance half of O1 is in the golden test (unchanged §112 logic, mocked model): quote `12.1 The SELECT Statement`, verdict `supported`, `bookContext` contains `External evidence: …`. Live, the unchanged judge sometimes accepted the thin description first (week became `complete` before the oracle ran) and refused off-topic external lines for the other weeks — an honest outcome, not a lowered floor.

### O2 — cache-first (pipeline run `O7`, verbatim terminal + events)

```
Evidence oracle (§117): 9 week(s), 0 fetch(es), 9 cache hit(s), 108 line(s) in 5296ms.
  No judge criterion, cap or verdict class changed.
Evidence oracle (zenodo_oai_pdf): retrieved 12 evidence line(s) for «Databases and SQL: From 0 to 100».  (×9)
```
Direct module re-probe (`live-probe-1795555602171.json`) confirms `fromCache:true`, `attempts:[{"source":"cache","status":"hit","lines":12}]`, `stats.globalFetches:0`. **Zero outbound fetches on cache hits.**

### O3 — negative control (no admissible source)

Three weeks in `O7` produced the exact event `Evidence oracle: no admissible external evidence for Week 1.` / `… for Week 10 - 11.` / `… for Week 13 – 14.`; their mappings stayed `unavailable`/`unsupported` with empty `sources`. A separate live probe while Zenodo was throttled logged `{"source":"zenodo","status":"record_unavailable","detail":"HTTP 403 …"}` plus `{"source":"openlibrary","status":"no_admissible_hits","rejected":3}` and no lines — graceful degradation. `O3`/`O5` (before a candidate-pool fix) likewise produced honest refusals with 0 lines.

### O4 — OL identity gate / variance

Live probe `live-probe-1795555196403.json`: `openlibrary` returned 3 hits, all 3 rejected (`no_admissible_hits`), 0 lines. Unit/golden fixtures additionally cover a wrong-book `{{{CommonJS}}}` hit being rejected and a matching-edition hit being accepted.

**Run-count note (caveat):** the directive allowed ≤4 pipeline runs; finding a viable trigger on the real judge took **9** (`O1`, `O1B`, `O1J`, `O2`, `O3`, `O4`, `O5`, `O6`, `O7` — mostly diagnostic variants on one disposable clone, several with the pre-fix candidate-pool bug). All were `auto=false` proposals, never applies to user drafts; the extra runs did not change any named draft.

## 7. Deliberately untouched

§112 judge file and its criteria strings/verdict enums/quote anchoring; the shared Zod mapping schema (parent checkout, read-only); gates, caps, main line, remote (no push), production backend `:5000`, the four named drafts (source hashes verified unchanged by `clone.cjs`); no schema migration, no ai_config write. Only oracle-tagged `book_chunk` rows were written (12 rows for one book).

## 8. Merge / rollback

- **Merge readiness:** one local commit `5189bffc` on `fix/evidence-oracle` from `c4300b1d`. To land after defense: fetch the converged main tip, `git rebase origin/main` (concurrent §115/§116 commits will have landed), resolve any planner-context conflicts, re-run the 161-test gate + eslint, then merge. **Do not push from this worktree.**
- **Rollback:** `EVIDENCE_ORACLE_ENABLED=false` + restart (byte-identical legacy path), or discard the branch immediately after clearing cache rows:
  ```sql
  DELETE FROM book_chunk WHERE "bookId" = 'cmusresms00axis8k8t26ijdd'
    AND "pageIdentity"->>'oracle' = 'true';
  ```
  Ordinary chunk rows are never touched.

## 9. Caveats

- Zenodo's shared-IP WAF rejects browser-shaped UAs; the module uses a plain tool UA and degrades if 403/rate-limited. A 10 MB PDF exceeds the 2.5 MB default cap (e.g. one Digital Marketing title) and is skipped.
- The cache is per book; cached lines are re-gated against the current week's topic on read, so an unrelated week cannot borrow window-function evidence.
- §112 may accept a thin description before the oracle is needed; that is the unchanged judge's call — the oracle never lowers or overrides it.
- The shared strict mapping contract has no provenance field; provenance is preserved in judge `bookContext`, in stored evidence text/locator, in events, and in the cache rows — not as a new mapping key.
- A whole-backend `npm test` on this isolated worktree has **46 environmental/pre-existing failures** out of 2043 (live-model fixtures, semester/term config, DOCX fixtures, DB-durability cases); none is in the 161-test focused gate above and none touches the oracle modules. `npx eslint .` likewise reports 49 pre-existing errors in untouched files; the four changed modules and two new tests are clean. Fixtures under `backend/tests/fixtures/` were copied in locally (git-ignored) to run the focused suites.
