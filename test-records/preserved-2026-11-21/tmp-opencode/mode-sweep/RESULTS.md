# §59 — MODE-SWEEP CONSISTENCY MATRIX (HALTED — CONTRACT #1 FAILED)

Date: 2026-11-19 · Repo HEAD `8862de77a8b57409e9e5553805204b1ee98eb948` (worktree = main = remote = VPS)
DB `syllabus_catalog_prod_clone_20261103` (verified in `backend/.env`) · backend :5000 / frontend :3000
Cookies: refreshed with the `/tmp/opencode/title-center/refresh-login.mjs` pattern; **all HTTP calls used `Cookie:` header, never `-b`**.
Raw artifacts: `/tmp/opencode/mode-sweep/` (copied to `test-records/mode-sweep/`).

## VERDICT: HALTED at R6b (resolved rerun of R6). Contract #1 FAILED. No fixes. No commits. No deploy.

---

## CONSISTENCY MATRIX

| # | Path | Fixture | Job id | Terminal | Proposal | C1 Books | C2 Rubric tables | C3 Titles | C4 Preview/accept/export | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| R1 | Full chunked, empty refs (§58 repro) | `cmwnl711f00054wses1ui6xc1` (MODESWEEP TEST, created) | `8dad8d4f8d03a01dc301df13` | done | `prop_00fd3603f8c7a93655d81e1c` (9 groups) | **PASS** len3074 / ul1 / li11 / data-list-style1 / Books1 / newlines1 | **PASS** 4 tables, 4 thead, 24 th, 28 center | **PASS** 4 centered bold titles, 0 centered prose | preview PASS (Books + ul/li in Suggested card) | **PASS** |
| R2 | Auto + single-section instruction | `cmwhd5bsz0000nysekudhr3ec` | `1b3cb9eb791b8587fffe6df4` | failed / `GENERATION_FAILED` / `full_mode_conflict` | none | n/a | n/a | n/a | §50 buttons code-trace confirmed | **RUN-PASSED-WITH-DESIGNED-CLARIFICATION** |
| R3 | Dropdown: 1 section (`course_assessment_measures`) | `cmwhd5bsz0000nysekudhr3ec` | `027febbb79c448f40041be33` | done | `prop_e7e445c645449728636a42ca` (1 group) | n/a (no refs generated) | **PASS** 4 tables / 4 thead / 24 th / 28 center | **PASS** 4 titles / 0 prose | preview PASS (4 real tables, 4 centered titles) | **PASS** |
| R4 | Dropdown: 3 sections (incl. rubric) | `cmwhd5bsz0000nysekudhr3ec` | `8193f6ff3f3aa551a531391c` | done | `prop_64310a0accfa4f7878352022` (3 groups) | n/a | **PASS** 4 tables / 4 thead / 24 th / 28 center; other 2 fields len 0 | **PASS** 4 titles / 0 prose | preview PASS; **apply #1** PASS (see below) | **PASS** |
| R5 | Auto + instruction naming 3 sections | `cmwhd5bsz0000nysekudhr3ec` | `0703bc07a71274d3ea7b5155` | failed / `GENERATION_FAILED` / `full_mode_conflict` | none | n/a | n/a | n/a | §50 buttons code-trace confirmed | **RUN-PASSED-WITH-DESIGNED-CLARIFICATION** |
| R6 | Segment refs + selected books (1st attempt) | `cmwhd5bsz0000nysekudhr3ec` | `ace30141945b32a06d509148` | failed / `INVALID_GENERATION` (evidence/duplicate gate) | none | n/a | n/a | n/a | n/a | **RUN-PASSED-WITH-DESIGNED-CLARIFICATION** |
| R6b | R6 rerun, non-duplicate books (budget spare) | `cmwhd5bsz0000nysekudhr3ec` | `35ed5f922ab19594060ed83e` | done | `prop_3111c2d60b74c87ad6899a8e` (1 group, `REFINE`) | **FAILED** — see evidence | n/a | n/a | preview shows no Books envelope | **FAILED (contract #1) → HALT** |
| R7 | FULL + books selected | — | — | — | — | ANALYZED-NOT-RUN (halted) | — | — | — | **ANALYZED-NOT-RUN** |
| R8 | Revision-style edit (operation mode) | — | — | — | — | ANALYZED-NOT-RUN (same gap proven by R6b) | — | — | — | **ANALYZED-NOT-RUN** |
| R9 | Multisection dropdown + books | — | — | — | — | ANALYZED-NOT-RUN (halted) | — | — | — | **ANALYZED-NOT-RUN** |

Runs used: **8 of 10** (R1,R2,R3,R4,R5,R6,R6b = 7 generation submissions; R2/R5/R6 are designed terminal refusals; no extra resolution reruns beyond R6b). R7–R9 not run because the STOP rule fired.

---

## FAILURE EVIDENCE — CONTRACT #1, R6b (verbatim)

Job `35ed5f922ab19594060ed83e`, proposal `prop_3111c2d60b74c87ad6899a8e`,
group `targetSection=suggested_additional_references`, `operation=REFINE`.

Persisted `groups[0].changes.values[0].value.text` (verbatim, DB SELECT):

```
Sharma, Sanjay. 2020. A text book of computer networks. S.K. Kataria & Sons. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11275.\n\nRangisetti, Anil Kumar. 2023. Advanced network simulations simplified. Packt Publishing. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=30246.\n\nShin, Bongsik. 2022. A practical introduction to enterprise network and security management. CRC Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28535.
```

Counts (verbatim): `len=499`, `newlines=4`, `<ul>=0`, `data-list-style=0`, `<li>=0`, `<strong>Books</strong>=0`.
This is byte-for-byte the §58 defect shape the round was chartered to disprove: a generated references field stored as newline-joined plain text with no Books envelope.

Preview DOM (`R6b-preview.json`, screenshot `R6b-preview.png`): `strongBooksCount=0`; the only list envelopes in the panel are the two pre-existing `<ol>` blocks (`alpha-upper` / `decimal`); no canonical `<ul data-list-style="disc">`. NO accept/reject/apply/dismiss clicks were performed.

Root cause (analysis only, **no fix applied**): the canonicalizer is reachable only from `normalizeDeterministicOutputFormatting` (`backend/src/modules/ai/generation/reference-postprocess.js:64-84`), called from the full/chunked path (`generate-chunked.js:1088`) and the section path via `clearUnverifiableReferencesOnOutage` (`section-reference-postprocess.js:234`). The bounded operations engine (`ai.service.js:1238-1275`, `runAuthorizedUpdatePath` / `runBoundedPhase`) returns BEFORE either path and never calls the choke point; its `changes.values[].value.text` is written verbatim. This is the same choke point that R8 (operation mode) and R9 (`multiEngine`) would traverse — hence ANALYZED-NOT-RUN rows share this trace.

---

## SHAPE-SIGNATURE COMPARISON (canonical forms)

| Output type | Runs | Canonical signature | Observed |
|---|---|---|---|
| Books (full chunked) | R1 | `canon_books_heading=1`, `canon_list_open=1`, `canon_item_open=11`, `ul=1`, `li=11`, `data-list-style=1`, `books_strong=1`, `newlines=1` | MATCH |
| Books (segment/operation, non-empty refs) | R6b | same canonical signature | **MISMATCH: 0/0/0/0/0/0/0, newlines=4** |
| Rubric tables | R1, R3, R4 | `table=4`, `thead=4`, `th=24`, `center=28`, centered bold titles=4, centered prose=0; non-rubric fields untouched | MATCH (all three runs) |
| Preview Books envelope | R1 | `strongBooksCount=1`, one canonical `ul` with 11 `li` | MATCH |
| Preview rubric grid | R3, R4 | 4 tables / 4 thead / 24 th / centered cells; 4 centered bold titles | MATCH |

---

## PREVIEW + EDITOR + EXPORT VERIFICATIONS (two applies authorized)

**Apply #1 — rubric (R4 proposal `prop_64310a0accfa4f7878352022`)** on TEST draft `cmwhd5bsz0000nysekudhr3ec`:
- POST `/api/v1/syllabus/…/ai-updates/…/apply` → 200 "AI update applied successfully", updatedAt `2026-11-19T13:41:02.632Z`.
- Editor (`APPLY1-editor.json` / `.png`): 4 tables, 4 thead, 24 th, 8 centered bold titles visible, 0 Accept/Reject buttons.
- Export probe (offline `require` of `backend/src/modules/templates/builder/html-parse.js`, `parseHtmlToParagraphs` on accepted content): stored HTML `table=4`, `th=24`, `center=28`; parser output **12 paragraphs, 4 of type `table`**, and **4 title paragraphs with `jc=center`**, 0 centered prose (`APPLY1-export-probe.json`, `APPLY1-export-paragraphs.json`). Tables ≥ expected, lists/alignment preserved. PASS.

**Apply #2 — books path**: NOT performed. The books proposal (R6b) failed contract #1 before apply; the STOP rule forbids proceeding. (The task's second representative apply was planned on the books path.)

---

## DB STATE DELTAS (SELECT-only; user draft untouched)

| Draft | Before | After | Notes |
|---|---|---|---|
| `cmwnl711f00054wses1ui6xc1` (MODESWEEP TEST, new) | no rows | `PROPOSED=1` | R1 |
| `cmwhd5bsz0000nysekudhr3ec` (TEST) | `REJECTED=3`, others 0 | `REJECTED=3`, `PROPOSED=2` (R3, R6b), `APPLIED=1` (R4) | contents updatedAt bumped once by apply #1 |
| `cmwndkqd80001x5sed52z5jsp` (**USER — off-limits**) | `PROPOSED=2`, `APPLIED=1`, updatedAt `2026-11-19T13:18:33.765` | identical (proposal ids, statuses, updatedAt unchanged) | no generation, click, or apply on this draft |

---

## ENVIRONMENT NOTES / UNTESTABLE / ADAPTATIONS

1. No pre-existing draft with an EMPTY references field existed; the one allowed fixture write created `MODESWEEP TEST` (`cmwnl711f00054wses1ui6xc1`, CCCS 101, default template `cmw3bfkv70003d7seat5iemp1`, empty `suggested_additional_references`) — R1 reproduced the §58 precondition exactly.
2. The populated TEST fixture `cmwhd5bsz0000nysekudhr3ec` was found **archived** (R2 first submit: 400 "AI generation is available only for editable drafts"). `archived` was set false for the matrix (fixture-state only) and restored to true afterwards. This is not a source change.
3. Book selections are stored in browser `sessionStorage` (`sam-target-books:<id>`), not in `choiceSelections` (which holds only `_courseSdgs`); selected books were therefore passed as `selectedBookIds` in the generation payload, matching the UI (`use-draft-syllabus-ai.ts:319-327`).
4. R6's first attempt was refused by the duplicate-citation evidence gate ("These sources are already present: Computer fundamentals"); the 1 spare run in the ≤10 budget was used for R6b with three non-duplicate catalog books.
5. §50 buttons for R2/R5 (`full_mode_conflict`) are confirmed by code trace (`use-draft-syllabus-ai.ts:397-409` sets terminal clarification during the live poll; `generation-status.tsx:64-105` renders "Continue as … change" / "Continue as full regeneration"). They are not re-rendered on a fresh page load because that state is in-memory only (observed: `R2-clarification-ui.json` shows `chooseGroupPresent=false` after reload).
6. Cookie tokens were rotated by concurrent logins (401 on one R1 submit before any job was created); the refresh pattern was re-run before every run. The failed submit created no job and consumed no run.
7. R7/R8/R9 were not executed: STOP rule. Their code-path trace is recorded in the failure section (operations/full paths never reach the canonicalizer for string-vs-object `result[key]`).

---

## CLEANUP / RECORDS

- commits: **SKIPPED** (STOP rule — a contract failed). No FF, no push, no VPS/deploy (no source changes were made at all).
- Source code: **UNMODIFIED**.
- Memory (mind MCP): available; read-first of `projects/syllabus-system / instructor-book-selection-session7-2026-11-16` succeeded. REPLACE-append was **skipped** because cleanup/records are gated on an all-pass round (and `memory_update` replaces whole content — do not append casually). Status noted in the agent report.
