# Weeks 6–7 have no references — read-only diagnostic for draft `cmwpebpk50002llsenicbemes`

Date: 2026-11-21 (local +0800). HEAD inspected: `dfd5ef6f74f34eed53a8846ff3af2ed34c92cba9`.
All DB access was `SELECT` only. No code changes, no writes, no clicks, no generation.

---

## 0. Environment / provenance (verify)

- `backend/.env`: `DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103"` — clone DB is PostgreSQL 18.4 (`SELECT version()`).
- Draft **is present in the clone DB**, so no prod/`my-oracle-vps` lookup was needed. Provenance: local clone DB (QA instructor draft), not prod.
- Running backend on :5000 = `node server.js` (pid 976665), cwd `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend`; `git log -1` in that worktree = `dfd5ef6f` (§67 docs), and the §66 code is present in the working tree (`grep -c weekGapDiscovery topic-citation-planner.js` = 15). Process env was **not readable** (`/proc/976665/environ` permission denied), but the persisted proposal diagnostics (§2) prove the flag was enabled at generation time.
- **Timezone is the trap**: DB timestamps are UTC, git timestamps are +0800.

| Event | UTC (DB) | Local +0800 |
|---|---|---|
| Draft created | 2026-11-20 19:52:40.23 | 2026-11-21 03:52:40 |
| Proposal created | 2026-11-20 19:57:56.912 | 2026-11-21 03:57:56 |
| Proposal applied / draft updated | 2026-11-20 20:07:45.03/.075 | 2026-11-21 04:07:45 |
| §66 feature `0ddeae88` | — | 2026-11-21 00:57:07 |
| §66 docs `c8a9bb39` | — | 2026-11-21 01:22:10 |
| §67 code `3a0543c5` / docs `dfd5ef6f` | — | 2026-11-21 03:17:28 / 03:17:35 |

**Generation was AFTER both §66 and §67.** The "before the fix" hypothesis is false.
§67 is a reference-cell separator / URL-alignment export fix (`INSTRUCTOR_COURSE_SELECTION_FIXES_HANDOFF.md:3660+`); it cannot affect retrieval or assessor verdicts. The fallback was active.

**Draft truth:** `status=DRAFT`, `archived=f`, `templateId=cmw3bfkv70003d7seat5iemp1`, `courseId=cmv0hgkmj00013qsex0nm56r1` (ITA 315, *METHODS OF RESEARCH IN COMPUTING*), `curriculumId=cmu5o0a8q0000zmse4o8n6hzf`, AY 2027-2028, 1st Semester, yearLevel 3, creator `usr_qa_instructor`.

---

## 1. Weeks 6–7 row — verbatim

Weeks 6–7 are **one combined row** (`learning_plan[3]`, rowIndex 3, `time_frame: "Weeks 6-7"`), not two rows. Full verbatim record is in `week67_row.txt`; the decisive fields:

```json
{
  "time_frame": "Weeks 6-7",
  "references": "",
  "_referenceMapping": {
    "gaps": [{
      "phrase": "Stakeholder Needs Assessment and Evaluation of Scholarly Works; Needs assessment techniques and instruments; Translating user needs into requirements and evaluation criteria; Evaluating and assessing published scholarly works in computing; Critical appraisal of research quality and relevance",
      "reason": "no_supported_evidence",
      "status": "unsupported",
      "componentId": "t1:c1"
    }],
    "status": "unsupported",
    "classification": "instructional",
    "retrievalStatus": { "truncated": false, "unavailable": false, "pathsCompleted": 0 },
    "citationCellHash": "e3b0c44298fc1c149afbf4c8",
    "sourceMembership": "weekly",
    "sources": [], "evidence": [], "assignments": [], "renderedCitations": [],
    "repairRound": 1,
    "citationPolicy": { "countMode": null, "yearFloor": null, "excludedTitles": [],
      "requestedCount": null, "excludedBookIds": [],
      "allowedSourceTags": ["CSPC_LIBRARY","OPEN_ALEX","OAPEN"],
      "generalReadingTitles": [], "writableBibliographyKeys": ["suggested_additional_references"] },
    "suitableReadings": [
      {"title":"Researching information systems and computing","sourceId":"cmu1l8hb902zuf18kkqey5d7g","verdict":"not_suitable",
       "reason":"reviewed as different instructional meaning: Catalog lists 'Reviewing the literature' and description mentions assessing academic papers, adjacent to evaluating scholarly works. Needs assessment techniques, translating user needs into requirements, and critical appraisal criteria are absent."},
      {"title":"Social research methods","sourceId":"cmu1kdrty01f4f18k5tuxu8bv","verdict":"not_suitable",
       "reason":"reviewed as different instructional meaning: Contents cover literature review, data quality/reliability and validity, but not needs assessment techniques/instruments, translating user needs into requirements/evaluation criteria, or appraising computing scholarly works."},
      {"title":"Management and business research","sourceId":"cmtsgctlc00k0cz8kh6ea5hh5","verdict":"not_suitable",
       "reason":"reviewed as different instructional meaning: Catalog covers business/management research methods and literature review, but not needs assessment techniques/instruments, translating user needs into requirements, evaluating computing scholarly works, or critical appraisal."},
      {"title":"International handbook of engineering education research","sourceId":"cmtj8ldgu00ay5v8kyc9a5971","verdict":"not_suitable",
       "reason":"reviewed as different instructional meaning: The handbook's research methods and assessment chapters concern engineering education research, not needs assessment techniques, translating user needs into requirements, or critical appraisal of published computing studies. Adjacent research-methods area only."}
    ]
  }
}
```

Topic text of the row (content_area): *Stakeholder Needs Assessment and Evaluation of Scholarly Works — Needs assessment techniques and instruments; Translating user needs into requirements and evaluation criteria; Evaluating and assessing published scholarly works in computing; Critical appraisal of research quality and relevance.*

Note: `suitableReadings` = 4 **judged-and-refused** books (all `different_instructional_meaning`), i.e. the "best of a bad pool" case that §66 was written for — not a provider failure, not a budget failure, not `no_usable_candidates`.

### Empty-reference census (all 13 rows)

| row | time_frame | status | gap reason | suitableReadings | refs | classification |
|---|---|---|---|---|---|---|
| 0 | Week 1 | unsupported | `no_supported_evidence` | 5 | `""` | instructional (orientation-heavy topic) |
| **3** | **Weeks 6-7** | **unsupported** | **`no_supported_evidence`** | **4** | **`""`** | **instructional** |
| 6 | Week 10 | *(no `_referenceMapping`)* | — | 0 | `""` | **CARE WEEK** — by design |
| 12 | Week 19 | *(no `_referenceMapping`)* | — | 0 | `""` | **CARE WEEK** — by design |

Other 9 rows are `complete` with 1–3 citations. `citationCellHash` for rows 0 and 3 is `e3b0c44298fc1c149afbf4c8` = SHA-256 of the empty string; rows 6/12 have no mapping at all. All rows show `pathsCompleted: 0` and no `citationDiagnostics`.

---

## 2. Proposal / job metadata (verbatim)

Only one proposal exists: `prop_a4de4a70b0070763529d45e4`, `requestId=76d3cfa6-86ab-44b5-b4a9-f8be0e8df99d`, `status=APPLIED`, `promptVersion=2.0`, `baseUpdatedAt=2026-11-20 19:52:40.23`, `standardsRevision=5a71dbd9…`, `templateHash=bd32f79fe823cac4`, `courseHash=a6927d496b63a8cf`, `contextHash=16a80e7f11bfc239`.

**9 groups, all `REGENERATE`** (1–3 `section_text`, 4–9 `section_rows`), covering every section → **full auto generation, catalog-assisted**. `group_7` (learning_plan) has `freshGeneration: true`. `choiceSelections = {"_courseSdgs":["SDG4","SDG9"]}` only — **no selected books**, so `catalogAssisted = Boolean(catalogAssisted) && !selectedBooks` is true and the §66 fallback was eligible (`topic-citation-planner.js:804`). Not segment/dropdown, not operation/refine, not revision.

`group_7.metadata.weekGapDiscovery` **verbatim**:

```json
{"enabled": true, "timeouts": 0, "elapsedMs": 3863, "skippedReason": null,
 "weeksAttempted": 2, "candidatesAdded": 6}
```

`group_7.metadata.searchStats` **verbatim** (relevant fields):

```json
{"pathMetrics":{"pathMs":{},"totalMs":0,"requests":0,"candidates":0,...},
 "blockQueries":0, "backupQueries":0, "campusQueries":0,
 "evidencePairs":42, "proposedItems":11, "discoveryWallMs":0,
 "repairCandidates":2, "replacementItems":2, "replacementRecords":1,
 "weekGapCandidates":2, "proposedCandidates":38, "proposedComponents":21,
 "retainedCandidates":0, "retainedComponents":0, "namedExcludedNoEvidence":3}
```

No `citationDiagnostics`, no `draftLookups` keys in the proposal. `pathsCompleted: 0` in every row is the catalog-assisted-path signature (per-week sweep skipped), not a failure.

**Decoding the counters (critical):** `candidatesAdded: 6` = 3 staged per week × 2 weeks (`topic-citation-planner.js:897`), but `weekGapCandidates: 2` = **only two judge calls actually happened**. Cause: `:910` builds `fixed = new Map([[annotationKey, {book: round.books[0], limit: ranked.length}]])` and `:515` reduces `candidates` to `[fixed.book]` — only the **top-1** of each week's stage is replayed, regardless of `limit` (`:534`). Verified against §66's own M2/M5 artifacts: `weeksAttempted:3, candidatesAdded:9, weekGapCandidates:3, weekGapComponents:1` — exactly 1 judgment per week. The §66 event text "9 top-ranked candidate(s) replayed through the existing reviewer" (`test-records/week-gap-fix/REPORT.md:136`) therefore overstates actual judge coverage; the report itself only claims a top-K cap of 3 (`:146`).

Eligibility / cap checks:
- Reason is exactly `no_supported_evidence` (`:815-824` gate) — **eligible**. CARE/orientation rows are absent from `active`; both empty instructional rows (Week 1 and Weeks 6–7) are the 2 attempted weeks.
- `WEEK_GAP_MAX_WEEKS=3` default; `weeksAttempted: 2 < 3`, `skippedReason: null`, `timeouts: 0` → **cap not exhausted, no timeout, no total-budget stop**.
- Write path is faithful: the proposal's `metadata.referenceMapping` row 3 is byte-equivalent to the applied draft row 3 (same `citationCellHash e3b0c442…`, same 4 `suitableReadings`). No write/merge bug.

---

## 3. Catalog reality for Weeks 6–7 (offline, read-only)

Ran the pipeline's own `discoverCandidates()` (`backend/src/modules/book-lookup/lib/catalog-evidence.js:64`) via `catalog_search_w67.cjs` against the clone DB, with the exact `component.phrase`, `sourceTags = CATALOG_SOURCE_TAGS`, `contextQuery = "METHODS OF RESEARCH IN COMPUTING. <topic text>. <phrase>"`, `limitPerPool=10`, `chunkLimit=10`, vector search injected — the same call as `topic-citation-planner.js:840-847`. Output: `STATUS {"title":"completed","vector":"truncated","description":"completed","contents":"completed","subjects":"completed","chunks":"truncated","selection":"truncated"}`, `candidateCount=44`, 8,835 ms. Top 10:

| # | id (short) | title | year | source | sim | Gate | Plausible for this topic? | Judged by fallback? |
|---|---|---|---|---|---|---|---|---|
| 0 | `cmu1l8hb9…` | Researching information systems and computing | 2022 | CSPC_LIBRARY | 0.5765 | pass | **Already refused** ("Reviewing the literature", adjacent only) | **YES — top-1, refused again, deduped** |
| 1 | `cmu1lmb9…` | Designing and evaluation of research in library | 2022 | CSPC_LIBRARY | 0.5414 | pass | Weak — library-specific | No (staged, not judged) |
| 2 | `cmu1m3l4…` | Evaluating research | 2023 | CSPC_LIBRARY | 0.5413 | pass | **Yes** — "Reading and research report", "Measurement", appraisal-adjacent | No (staged, not judged) |
| 3 | `cmu1lm58…` | Applied research in library and information science | 2022 | CSPC_LIBRARY | 0.5280 | pass | Weak — library-specific | No |
| 4 | `cmu1lnv9…` | Applied research in library and information science | 2022 | CSPC_LIBRARY | 0.5222 | pass | Weak | No |
| 5 | `cmtj8mrq…` | How to write a research paper | 2022 | CSPC_LIBRARY | 0.5175 | pass | Partial (critique, not needs assessment) | No |
| 6 | `cmw8g5in…` | Research design and methods | 2020 | CSPC_LIBRARY | 0.5115 | pass | Generic | No |
| 7 | `cmtj8oak…` | Understanding research design and methods | 2023 | CSPC_LIBRARY | 0.5084 | pass | **Yes** — "Developing survey instruments", "Sampling technique", "Gathering and collecting…" | No (rank 8, outside top-K) |
| 8 | `cmw8g4zz…` | Encyclopedia of research techniques in library and information science, vol. 1 | 2023 | CSPC_LIBRARY | 0.5036 | pass | Weak — library-specific | No |
| 9 | `cmu1mlkw…` | Doing research in the real world | 2022 | CSPC_LIBRARY | 0.5030 | pass | Generic | No |

**Gates applied** (`citation-policy.js:56-60`, `topic-citation-planner.js:865-871`): `allowedSourceTags` includes `CSPC_LIBRARY`; `excludedBookIds=[]`, `excludedTitles=[]`, `yearFloor=null`; no bibliography-identity conflict and no selected-book title exclusion. **All 10 pass the deterministic gates.** The topic is instructional and citable (not exam/CARE/orientation). Plausible books exist (notably #2 *Evaluating research* and #7 *Understanding research design and methods*), but #2 was staged and never judged and #7 never entered top-K.

**Assessor reality:** the only book the fallback actually judged for this week was #0 — the same generic book the earlier round had already refused for "different instructional meaning". `recordSuitability` dedupes by book id (`topic-citation-planner.js:405`), so the repeat refusal overwrote the existing entry instead of adding a new one — which is why `suitableReadings` still has exactly 4 titles and none of #1/#2 appear.

---

## 4. Verdict

### Weeks 6–7 → **(d) fallback ran but missed plausible candidates — with a top-K replay implementation gap**

Evidence chain:
1. `weekGapDiscovery {enabled:true, weeksAttempted:2, candidatesAdded:6, timeouts:0, skippedReason:null}` in `group_7.metadata` — the fallback ran on both eligible weeks after §66/§67 were deployed.
2. Eligibility satisfied: reason `no_supported_evidence`, classification `instructional`, substantive topic, `suitableReadings` 4×`not_suitable`; catalog-assisted full generation, no selected books (`topic-citation-planner.js:804,820-824`).
3. Not (a): instructional, citable topic; not CARE/orientation; `retrievalStatus.unavailable/truncated=false`; reason is not `no_usable_candidates`/`provider_unavailable`/`CARE`.
4. Not (b): correct path and correct reason code.
5. Not (c): 2 of 3 budget weeks used; no timeout, no skip reason.
6. Not (e): proposal row 3 == applied draft row 3 (`citationCellHash e3b0c442…`); write path preserved an honest empty.
7. (d) mechanism: `topic-citation-planner.js:910` passes only `round.books[0]`; `:515` confirms `[fixed.book]`; `:556` counts only 2 real judgments (`weekGapCandidates:2`). Offline top-1 is the already-refused generic book (#0); plausible #2 (staged) and #7 (outside top-K) were never judged. §66's own M2/M5 artifacts confirm the 1-judgment-per-week behavior, and `test-records/week-gap-fix/REPORT.md:146` acknowledges the bounded-recall limit.

### Secondary finding — diagnostics gap (f)

`weekGapDiscovery` records counts only, not *which* weeks/rowIndexes were attempted, which titles were staged, or which were judged and with what verdict. Attribution above uses eligibility inference plus offline ranking; it cannot be read directly from the metadata. This is a partial (f) — the *outcome* is (d), but the diagnostics prevent a one-line confirmation.

### Other empty rows (for completeness)
- Week 1 (row 0) — same (d) mechanism; orientation-heavy but classified instructional and attempted.
- Week 10 / Week 19 — **(a) by design**: `CARE WEEK`, no `_referenceMapping`, no references expected.

---

## 5. Smallest next step (design only) + proving test

**Next step.** In `backend/src/modules/ai/references/topic-citation-planner.js:900-911`, make the existing bounded week-gap round replay the top-K it already stages instead of only `books[0]`: pass every `round.books` entry into `reviewRetainedRound` (e.g. one call per book with `limit:1`, or key `fixed` by book rather than only by `annotationKey`), reusing the *same* `reviewRetainedRound`/`decide()` assessor and the same source/year/identity/exclusivity gates. Keep `WEEK_GAP_TOP_K=3`, `WEEK_GAP_MAX_WEEKS=3`, prompts, policy and grader unchanged. Add `weeks[]` detail to `weekGapDiscovery` (rowIndex, time_frame, staged titles, judged titles, verdicts) to close the (f) gap. No prompt-checklist expansion, no full-regen benchmark, no budget/timeout increases, no candidate-level grading, no model swaps, no per-cell evidence panels.

**Test that proves it.** Extend `backend/tests/ai-week-gap-discovery.test.js` (existing stubbed 3-candidate week): candidate #1 refused, candidate #2 supported. Assert `searchStats.weekGapCandidates === 3` (not 1), `weekGapComponents ≥ 1`, the row becomes `complete` with candidate #2's citation, and the flag-off golden byte-identity test still passes. Live proof on a **clone** of `cmwpebpk50002llsenicbemes`: regenerate full/catalog-assisted, then assert the Weeks 6–7 row's `references` is non-empty, `weekGapCandidates ≥ 3` for rowIndex 3, and the judged-title list includes a plausible title such as *Evaluating research* — while Week 10/Week 19 stay empty by design.

---

## Artifacts

`/tmp/opencode/week67/test-records/week67/`:
- `contents_full.json`, `learning_plan_pretty.json` — verbatim draft
- `census.txt`, `extract.py`, `extract2.py`, `extract3.py` — row census and verbatim Weeks 6–7 row
- `week67_row.txt` — full verbatim Weeks 6–7 row
- `proposals_list.txt`, `proposal_groups_pretty.json`, `proposal_metadata.txt` — proposal + diagnostics
- `catalog_search_w67.cjs`, `offline_candidates_w67.txt` — offline discovery evidence
- `REPORT.md` — this report

No commits made; user draft untouched.
