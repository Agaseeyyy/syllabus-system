# Week 8 empty-references diagnostic — draft `cmwox7n08000hlasezq433nj4`

**Mode:** read-only. No code changes, no DB writes, no applies, no generation runs, no clicks on the draft.
**Repo:** `syllabus-system-book-selection` @ HEAD `20469ea515ca3f41d2f1603d94f36d02c477b749`
**DB verified:** `backend/.env` → `postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103` (`psql SELECT current_database()` = same). Server clock `2026-11-21 00:16+08`.

---

## 0. Bottom line

Week 8's `references` cell is empty because the planner marked the row **`status: "unsupported"`** with gap **`reason: "no_supported_evidence"`**: it assessed exactly **three** candidate books, all generic CS textbooks, and the assessor returned **`not_suitable`** for all three. The cell was then written as `renderedCitations.join("\n")` of an **empty array**.

The catalog **does** contain on-topic books — e.g. *Ethics in information technology* (2022, CSPC_LIBRARY, TOC literally "An overview of ethics -- Computer & Internet crime -- Organization privacy -- **Intellectual property** -- Ethics of IT…"), *Information and computer ethics* (2020, CSPC_LIBRARY), *Professionals and careers in computer science and technology* (2021, CSPC_LIBRARY, TOC "Professionalism in computer science -- Regulating technology"). None of these IDs appear **anywhere** in the proposal. They were never retrieved into the run's candidate pool and never assessed.

**Verdict: (b) search/recall deficiency**, specifically: the full-generation path ran in **`catalogAssisted` mode, which disables per-week catalog discovery**; the model's few broad searches produced a retained pool of 8 generic CS books with no on-topic ethics title, so week 8 could only be judged against those. Secondary finding **(e) diagnostics gap**: search stats / draft lookup counts / event log are not persisted — only the per-row mapping is.

---

## 1. Draft truth (SELECT-only)

Draft: `status=DRAFT`, AY 2027-2028, 1st Semester, year level 2, course `cmu5o0akv0004zmseg8nziufj` = **IT 101 — Introduction to Computing**. Created `2026-11-20 11:53:36.824`, updated `2026-11-20 16:14:06.302`. (The "just now" generation is the only APPLIED generation proposal for this draft, below; its timestamp is 2026-11-20 16:06→16:14.)

`contents.learning_plan`: **13 rows total; 9 filled; 4 empty**.

| row | time_frame | references |
|---|---|---|
| 0 | Week 1 (5 hrs: 2 Lec, 3 Lab) | **EMPTY** `""` — orientation |
| 1 | Weeks 2-3 | FILLED (1 book) |
| 2 | Weeks 4-5 | FILLED (3 books) |
| 3 | Weeks 6-7 | FILLED (2 books) |
| **4** | **Week 8 (5 hrs: 2 Lec, 3 Lab)** | **EMPTY** `""` ← subject of this report |
| 5 | Week 9 | FILLED (1 book) |
| 6 | Week 10 | **EMPTY** `""` — `CARE WEEK` (no `_referenceMapping` at all) |
| 7 | Weeks 11-12 | FILLED (3 books) |
| 8 | Weeks 13-14 | FILLED (2 books) |
| 9 | Week 15 | FILLED (2 books) |
| 10 | Weeks 16-17 | FILLED (2 books) |
| 11 | Week 18 | FILLED (1 book) |
| 12 | Week 19 | **EMPTY** `""` — `CARE WEEK` (no `_referenceMapping` at all) |

**All empty weeks:** Week 1 (row 0), **Week 8 (row 4)**, Week 10 / CARE (row 6), Week 19 / CARE (row 12). CARE rows are intentionally skipped (no mapping). Week 1 is orientation (unsupported, non-citable).

### Week 8 row — verbatim key fields

- `_rowId`: `62d34800-d141-49a3-ae51-564ea6b5c992`
- `time_frame`: `"Week 8 (5 hrs: 2 Lec, 3 Lab)"`
- `references`: `""` (empty string)
- `content_area` (topic text):
  `<p><strong>Professional Standards, Ethics, and Societal Impact</strong></p><ul><li>Professional codes of conduct and computing standards</li><li>Intellectual property, privacy, and responsible data use</li><li>Digital inclusion and accessibility considerations</li><li>Societal and economic impact of computing</li></ul>`
- Full verbatim row: `week8_row_verbatim.json`; verbatim mapping: `week8_referenceMapping_verbatim.json`.

Other fields on the row: `assessment_tasks`, `resources_materials`, `desired_learning_outcomes`, `teaching_learning_activities`, `_sdgIds` `["SDG4","SDG8","SDG9"]`, `_sdgMapping`. No selected-books state on the row.

### Selection state
- `selectedProgramOutcomes`: 4 POs with indicators (PO1/PO3/PO2/PO4 …) — no book references.
- `choiceSelections`: `{"_courseSdgs":["SDG4","SDG8","SDG9"]}` — **no selected books**, so `priorityBookIds` was empty and `exclusiveBooks` false.
- Full dumps: `selectedProgramOutcomes.json`, `choiceSelections.json`, `contents_full.json`.

### Proposals for this draft (`syllabus_ai_update`)
| id | status | createdAt | groups | requestId |
|---|---|---|---|---|
| `prop_5534731df874a1feeba6cdc1` | **APPLIED** | 2026-11-20 16:06:21.639 | 9 | `e6ca864d-1928-4646-add0-7c4f0a9c9675` ← generation |
| `prop_ccee352de9256742b8005f50` | PROPOSED | 2026-11-20 15:15:01.242 | 1 | grading-proof-R2 (grading only) |
| `prop_9898441592fc0318e8a7b329` | PROPOSED | 2026-11-20 11:54:39.534 | 9 | `c6c08c1b-…` (earlier generation) |

The APPLIED proposal's `groups[6]` (`group_7`, `REGENERATE learning_plan`) metadata keys: `citationRequest, contextReadKeys, freshGeneration, referenceReview, referenceMapping`. There is **no `events`, `searchStats`, `draftLookups`, or reason-code array** persisted (see §4 diagnostics gap). `citationRequest`: `{countMode:null, yearFloor:null, requestedCount:null, excludedBookIds:[], excludedTitles:[], generalReadingTitles:[], allowedSourceTags:["CSPC_LIBRARY","OPEN_ALEX","OAPEN"]}`.

### Week 8 diagnostics — verbatim (these ARE persisted)

`group_7.metadata.referenceMapping[rowIndex=4]` (identical to the applied `contents.learning_plan[4]._referenceMapping`):
```json
{
  "gaps": [{"phrase":"Professional Standards, Ethics, and Societal Impact; Professional codes of conduct and computing standards; Intellectual property, privacy, and responsible data use; Digital inclusion and accessibility considerations; Societal and economic impact of computing","reason":"no_supported_evidence","status":"unsupported","componentId":"t1:c1"}],
  "rowId": "62d34800-d141-49a3-ae51-564ea6b5c992",
  "status": "unsupported",
  "sources": [], "evidence": [], "assignments": [],
  "rowIndex": 4, "topicHash": "c3116729a2f0f832b8b9b059",
  "repairRound": 1,
  "policyVersion": "topic-citations/v4-policy-verified-web-evidence-12",
  "classification": "instructional", "contractVersion": 5,
  "retrievalStatus": {"truncated": false, "unavailable": false, "pathsCompleted": 0},
  "citationCellHash": "e3b0c44298fc1c149afbf4c8",
  "sourceMembership": "weekly",
  "suitableReadings": [ /* 3 below */ ],
  "renderedCitations": []
}
```
`suitableReadings` (the **only three books assessed for week 8**) — verbatim verdicts/reasons:
1. **"Introduction to computing"** — `verdict: "not_suitable"` — `"reviewed as different instructional meaning: Back-cover text notes computing's social aspects and societal change, but no professional codes of conduct, standards, IP/privacy, responsible data use, or digital inclusion/accessibility are taught."` (basis `catalog_contents`, locator `tableOfContents[0]+description:0`)
2. **"Principles of computer science"** — `verdict: "not_suitable"` — `"reviewed as different instructional meaning: Catalog contents list only computer science fundamentals, number systems, architecture, data storage, algorithms, and databases. No professional codes, ethics, intellectual property, privacy, accessibility, or societal impact topics are named."`
3. **"Computer fundamentals"** — `verdict: "not_suitable"` — `"reviewed as different instructional meaning: The excerpt covers computer components, networks, security and graphics. It does not address professional codes, IP/privacy, digital inclusion, or societal/economic impact of computing."`

`group_7.metadata.referenceReview[rowIndex=4]` (verbatim):
```json
{"status":"needs_review","rowIndex":4,"rowStatus":"unsupported","repairRound":1,
 "evidenceStatus":"unavailable","advisoryVerdict":"unsupported",
 "uncoveredSubtopics":["Professional Standards, Ethics, and Societal Impact; Professional codes of conduct and computing standards; Intellectual property, privacy, and responsible data use; Digital inclusion and accessibility considerations; Societal and economic impact of computing"],
 "citationMappingVersion":5}
```
Note: `evidenceStatus:"unavailable"` here is **derived from `assignments.length===0`**, not a provider failure — `topic-citation-bindings.js:234`: `evidenceStatus: mapping.assignments.length ? "candidate" : "unavailable"`. The authoritative retrieval state is `retrievalStatus.unavailable:false, truncated:false`.

For comparison, every filled week has `evidenceStatus:"candidate"`, `advisoryVerdict:"supported"`, `assignments` 1–3. Rows 0 and 4 are the only `unsupported` rows.

---

## 2. Pipeline trace (why week 8 ended empty)

1. **Request strategy → full generation.** `request-strategy.js` resolves full/segment; this run was a fresh full generation (`freshGeneration:true` on every group), via the coordinated chunked path.
2. **Catalog-assisted drafting.** `generate-chunked.js:217`: `const blocksMayLookup = coordinatedFull && Boolean(tools?.lookupBook) && Boolean(lookupSubject);` and `generate-chunked.js:955`: `catalogAssisted: blocksMayLookup`. The draft prompt (`generate-chunked.js:899`) tells the model to run only "a few searches for the MAJOR ACADEMIC AREAS … not one per week", returning `scheduledContentAnnotations` with proposed `sourceIds`. It explicitly says "the references column stays empty in this draft".
3. **Assisted review, no per-week discovery.** `topic-citation-planner.js:612`: `const catalogAssisted = Boolean(options.catalogAssisted) && !options.selectedBooks;` → `topic-citation-planner.js:767`: `const phases = catalogAssisted ? [] : stages.flatMap(…)`. The discovery loop (`topic-citation-planner.js:770`) therefore **never runs**. Only `reviewRetainedRound(proposed)` + one replacement from the retained pool run (`:744-760`). This is why **every** row shows `retrievalStatus.pathsCompleted: 0` — the only place it increments is `:879`, inside that skipped loop. This is decisive proof the run was catalogAssisted.
4. **Candidate assessment.** Proposed/replacement books are judged by `decide()` (`:319-361`). A `not_suitable` verdict with `coverageRelation:"different_instructional_meaning"` yields `suitabilityOfDecision` → `"not_suitable"` (`:385-388`), recorded via `recordSuitability` (`:390-412`), and never enters `supported`.
5. **Gap reason.** With `sawCandidate:true` (3 books judged) and none of the earlier guards tripped, `:1034-1039` emits `status:"unsupported"`, `reason:"no_supported_evidence"`. The guard ladder (`:1039`) is: `bibliography_constraint` → `budget_exhausted_*` → `provider_unavailable` → `retrieval_unavailable` → `search_truncated` → `shortlist_truncated` → `annotation_*` → `no_supported_evidence` → `no_usable_candidates`. Week 8 took the `sawCandidate ? "no_supported_evidence"` branch. Not a timeout, not a provider failure, not a quota.
6. **Cell write.** `topic-citation-planner.js:1154`: `for (const mapping of mappings) planRows[mapping.rowIndex][referencesField] = mapping.renderedCitations.join("\n");`. Week 8's `renderedCitations: []` → `""`. No write/merge bug: the empty cell is the correct materialization of an empty mapping. `fresh-generation-proposal.js:28-32,74-80` carried the mapping into group metadata; the apply receipt records `learning_plan` as `modifiedCount:1`.
7. **Metadata → draft.** `topic-citation-bindings.js:226-245` derives the review shape; the applied mapping becomes `_referenceMapping` on the row.

**Other guards checked and cleared for week 8:** no `yearFloor` (`null`), no excluded book IDs/titles, no exclusive/priority books (`selectedProgramOutcomes`/`choiceSelections` contain no books), `MAX_SOURCES_PER_WEEK=3` (`:49`) never reached (0 sources), `CANDIDATE_SHORTLIST_SIZE=3` (`:45`) — only 3 books were even considered, subject gate lives in the (skipped) `lookupBook`/discovery path (`catalog-search-tool.js:41` `SUBJECT_MIN_SIMILARITY=0.35`, `:36` `TOOL_MIN_SIMILARITY=0.45`, `:28` `MAX_BOOK_SEARCHES=5`), CARE-week rows are skipped upstream (no mapping at all), no provider failure (`unavailable:false`).

---

## 3. Catalog reality check (offline, read-only)

Reused the pipeline's own `discoverCandidates()` (`book-lookup/lib/catalog-evidence.js:64`, vector search via `findBooksByVectorSimilarity`, local HF embeddings) with the exact week-8 component phrase and course context "Introduction to Computing. <topic>". Result: `status {title:completed, vector:truncated, description:completed, contents:completed, subjects:completed, chunks:truncated}`, 43 candidates. Direct SQL keyword scan independently confirms dozens of ethics-titled books.

Top 10 (similarity = book-level embedding vs course+topic context):

| # | Title | Year | Source | Sim | Would pass? |
|---|---|---|---|---|---|
| 1 | Professionals and careers in computer science and technology | 2021 | CSPC_LIBRARY | 0.652 | **PASS** — TOC "Professionalism in computer science -- Regulating technology"; campus; year floor none. Directly on-topic. |
| 2 | Information and computer ethics | 2020 | CSPC_LIBRARY | 0.638 | **PASS** — TOC "Introduction to information ethics … Normative theories and computer ethics"; canonical ethics text. |
| 3 | Computing essentials: making IT work for you | 2023 | CSPC_LIBRARY | 0.575 | Weak — general IT intro; adjacent only. |
| 4 | Researching information systems and computing | 2022 | CSPC_LIBRARY | 0.562 | Weak — research methods; "digital researcher" only. |
| 5 | Living in the IT era. | 2020 | CSPC_LIBRARY | 0.558 | Weak — IT in education/business; societal impact adjacent. |
| 6 | Data governance | 2020 | CSPC_LIBRARY | 0.556 | Partial — "responsible data use" adjacent; not codes/ethics. |
| 7 | The evolving landscape of ethical digital technology | 2021 | CSPC_LIBRARY | 0.554 | **PASS** — digital ethics anthology. |
| 8 | Practical data science for information professionals | 2020 | CSPC_LIBRARY | 0.542 | Weak — data science, not ethics. |
| 9 | **Ethics in information technology** | 2022 | CSPC_LIBRARY | 0.542 | **PASS (strongest)** — TOC "An overview of ethics -- Computer & Internet crime -- Organization privacy -- **Intellectual property** -- Ethics of IT". Matches IP/privacy/standards subtopics verbatim. |
| 10 | Living in the information technology era | 2023 | CSPC_LIBRARY | 0.530 | Weak — hardware/OS/networks. |

Also retrieved from OPEN_ALEX (similarity 0.57–0.64, all within allowed source tags): *Computer Ethics Across Disciplines* (2025), *Ethical and Legal Aspects of Computing* (2024), *Information Technology Ethics* (2025), *A Case Study for Computer Ethics in Context* (2024).

**Eligibility of #1/#2/#7/#9 under the persisted policy:** `yearFloor:null` → no year exclusion (all 2020–2022); `allowedSourceTags` includes `CSPC_LIBRARY` → pass; `excludedBookIds:[]`, `excludedTitles:[]`; no exclusive selection; subject gate anchored to "Introduction to Computing" — computing ethics/professionalism is on-course and the week's own topic names it. `mentionsComponent()` (`topic-citation-planner.js:96-100`) is a lenient "any content token" gate, so their TOCs pass evidence building. These books would very likely be assessed as `supported`.

**Compare:** the three books actually assessed were generic CS textbooks that the assessor correctly rejected. The plausible books were **never retrieved** — their IDs occur **0 times** in the entire proposal JSON (`grep -c` → 0 for `cmtsgcs04006ccz8kpkpqopmz`, `cmu1mzc2i06vaf18k4236jg8e`, `cmtsgcr3r000dcz8kl1tk9ccm`). The run's entire retained/bibliography pool was 8 generic CS books (`proposal_referenceEvidence.json`): Computer applications, Principles of internet technologies, Principles of computer science, Computer systems & networking technology, Data communication and computer networks, Computer systems & architecture, Internet and web technologies, Computer fundamentals. No ethics title.

The topic is **citable** (not orientation/exam/CARE), so "no book covers it" is false.

---

## 4. Verdict and diagnostics classification

**(b) search/recall deficiency — primary.**
- Evidence: `catalog-search-tool.js:28,36,41` (only 5 broad searches, subject/relevance floors) + `generate-chunked.js:217,955` (`catalogAssisted: blocksMayLookup`) + `topic-citation-planner.js:612,767,770,879` (per-week discovery loop skipped; `pathsCompleted:0` for all rows). The 3 assessed books (`week8_referenceMapping_verbatim.json`) are generic; the on-topic books (offline table) were never in the pool (0 hits in proposal). Gap reason `no_supported_evidence` at `topic-citation-planner.js:1039` reflects "best of a bad pool", not absence of catalog support. Write path `:1154` is correct — rule out (d).

**(e) diagnostics gap — secondary.** Proposal metadata persists `referenceMapping`/`referenceReview` (week-keyed verdicts and reasons), but **no `events`, `searchStats`, `draftLookups`, proposal/unproposed counts, candidate counts, or discovery queries**. No activity logs for the draft (`activity_logs` → 0 rows). No stored job artifact for the main generation requestId `e6ca864d-…` (only unrelated `grading-proof` artifacts under `/tmp/opencode/grading-proof` and `test-records/grading-proof`). You can see *which* three books failed and *why*, but not how many candidates discovery returned or which searches the draft ran.

Explicitly **ruled out**: (a) not pure by-design fail-closed — the correct books were never judged; (c) no floor/quota/subject misconfiguration blocked them; (d) no write/merge defect.

---

## 5. Smallest high-confidence next step (design only) + proof test

**Next step (design):** Add a *bounded week-gap targeted-discovery fallback* in the catalog-assisted path. In `planWeeklyCitations`, after the proposed + replacement rounds (currently `topic-citation-planner.js:744-760`), for any active week still `unsupported` with `gap.reason === "no_supported_evidence"` and `suitableReadings` all `not_suitable`, issue **one** week-scoped `discoverCandidates()` call using that week's component phrase + course context (the same call used in the offline check), retain the top 3 into the existing `catalogEvidence` store, and feed them through the **existing** replacement-review round and assessor. Do not change prompts, budgets, or grading; reuse the same judge and the same identity/subject/policy filters. Keep CARE/orientation rows excluded by their existing classification. Optionally persist `searchStats` + `draftLookups` + proposed/unproposed counts into `group_7.metadata` in the same change to close the (e) gap.

**Proof test (would prove the fix):**
1. *Retrieval unit test* (already effectively run here): with this draft's course + week-8 phrase, `discoverCandidates()` top-5 must include ≥1 on-topic book (e.g. `Ethics in information technology` id `cmtsgcs04006ccz8kpkpqopmz` or `Information and computer ethics` id `cmu1mzc2i06vaf18k4236jg8e`). Assert its TOC contains "intellectual property"/"ethics".
2. *Planner integration test*: stub the assessor to approve when evidence `basis:"catalog_contents"` names an ethics/IP term. Run the catalog-assisted planner with the draft's week-8 mapping. Assert week 8 becomes `status:"complete"`/`"partial"`, `assignments.length ≥ 1`, `renderedCitations` non-empty, and `planRows[4].references !== ""`; assert weeks 1/CARE remain empty.
3. *Regression guard*: replay the other 11 non-CARE weeks from this draft and assert their citations and `sources[]` are byte-identical, and no off-course subject appears. A green run proves targeted discovery fixes week 8 without changing already-correct weeks.

**Explicitly NOT re-run** (per instruction): prompt-checklist expansion, full-regen benchmarks, global budget increases, treating timeouts as empty catalog, candidate-level grading (reverted; worsened 19→47), wb/hy4free, per-cell evidence panels.

---

## 6. Artifacts
`/tmp/opencode/week8/` (copied to `test-records/week8/`):
- `REPORT.md` — this file
- `learning_plan.json`, `contents_full.json`, `selectedProgramOutcomes.json`, `choiceSelections.json`
- `week8_row_verbatim.json`, `week8_referenceMapping_verbatim.json`, `rows_table.txt`
- `proposal_groups.json`, `proposal_receipt.json`, `proposal_metadata_full.json`, `proposal_w8_referenceReview.json`, `proposal_w8_referenceMapping.json`, `proposal_referenceEvidence.json`
- `catalog_search.cjs`, `catalog_search_out.txt` (offline discovery reproduction)
- `sql_keyword_candidates.txt` (direct catalog keyword scan)
- `parse_rows.cjs`, `dump_week8.cjs`, `extract_w8_metadata.cjs`, `parse_proposal.cjs`, `candidate_analysis.cjs` (scratch readers)
