# §68 — Week-gap staged/judged diagnostics instrumentation: evidence

**Date:** 2026-11-21. **Base:** `dfd5ef6f`. **Instrumentation only** — no retrieval,
assessor, cap, prompt, ranking or behavior change. **Backend only; no UI panels.**

**DB verified:** `backend/.env` → `postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103`.
**Off-limits drafts untouched:** `cmwpebpk50002llsenicbemes` and
`cmwox7n08000hlasezq433nj4` — verified byte-identical (`updatedAt` 2026-11-20
20:07:45.03 / 2026-11-20 16:14:06.302) before and after.
**TEST fixtures:** new clone `weekgap_instr_it101_20261121` (IT 101 TEST course,
academic year 2029-2030, all learning-plan references cleared so every
instructional week is an honest gap), archived again at the end. Pre-existing
TEST fixture `weekgap_test_it101_20261121` was read only, never modified.

---

## 1. Exact schema

`weekGapDiscovery` (existing fields unchanged) gains one field:

```json
{
  "enabled": true,
  "weeksAttempted": 3,
  "candidatesAdded": 9,
  "elapsedMs": 6262,
  "timeouts": 0,
  "skippedReason": null,
  "weeks": [
    {
      "weekRef": "Week 8 (5 hrs: 2 Lec, 3 Lab)",
      "topicSnippet": "<first 140 chars of the week's topic text, tags stripped>",
      "query": "<the exact week-scoped discovery phrase>",
      "staged": [
        { "bookId": "...", "title": "...", "year": 2021, "source": "CSPC_LIBRARY", "similarity": 0.71 }
      ],
      "judged": [
        { "bookId": "...", "title": "...", "verdict": "supported" | "unsupported", "reason": "<reviewer explanation or method>" }
      ],
      "notJudged": [ { "bookId": "...", "title": "..." } ],
      "notJudgedReason": "only_first_candidate_replayed",
      "skippedReason": "assessment_budget_exhausted"
    }
  ]
}
```

- `similarity` is optional (present only when the catalog candidate carries it).
- `notJudgedReason` is present only when `notJudged` is non-empty; it names the
  **existing** behavior (only `round.books[0]` is replayed — the other staged
  books are never judged). No behavior was changed to match this label.
- `skippedReason` at week level is present only when that round was skipped.
- **Caps:** max 3 weeks, max 5 `staged` / `judged` / `notJudged` entries each.
  These bound metadata size only; they do not alter discovery or assessment.
- **Disabled path:** the whole `weekGapDiscovery` key (and the new terminal
  event) is absent; output is byte-identical to legacy.

### Where it is persisted
1. **Proposal group metadata** — `metadata.weekGapDiscovery` on the
   `learning_plan` group (the existing `citationDiagnostics` → group-metadata
   path; `stripRowReferenceMetadata` keeps it out of saved content, and
   `citationDiagnostics` is already in `CITATION_WORKING_KEYS`, so no §66-style
   desync is introduced).
2. **Job terminal summary** — `job.weekGapDiagnostics` on the poll JSON
   (`publicView`), stored via a new `week_gap_diagnostics` event intercepted by
   the controller. This is present for **both done and failed** runs, so a run
   that fails after planning still exposes staged vs judged. The existing
   human-readable `citation_reuse` event is unchanged.

---

## 2. Changed files (backend only)

| File | Change |
|---|---|
| `backend/src/modules/ai/references/topic-citation-planner.js:81-95` | Diagnostic caps/helpers (`WEEK_GAP_DIAG_MAX_WEEKS=3`, `WEEK_GAP_DIAG_MAX_ENTRIES=5`, `notJudgedReason`, week/topic label helpers). |
| `…:404,589-596` | `weekGapJudgedByStage` records the verdict/reason the SAME reviewer already returned for a `weekgap` candidate — no new call. |
| `…:837` | `weeks: []` added to the diagnostics object. |
| `…:937-984` | Per-week `staged` / `judged` / `notJudged` / `notJudgedReason` / `skippedReason` captured from the existing `ranked` set and existing round. |
| `…:1427` | `onEvent("week_gap_diagnostics", weekGapDiscovery)` terminal event, enabled path only. |
| `backend/src/modules/ai/ai.controller.js:68-79` | Persists that structured event as `job.weekGapDiagnostics`; all other events unchanged. |
| `backend/src/modules/ai/jobStore.js:48,181` | Field initialized and exposed in `publicView` (done and failed). |
| `backend/tests/ai-week-gap-discovery.test.js` | +5 tests (staged/judged, caps, flag-off, stripped output, failed-run stub). |

`frontend/next.config.ts` is a pre-existing user modification and was **not**
touched or committed.

---

## 3. Tests and gates (verbatim)

**New unit suite (`backend/tests/ai-week-gap-discovery.test.js`) — 14/14 pass:**
```
# tests 14
# pass 14
# fail 0
```

**Golden byte-identity vs clean HEAD (`dfd5ef6f`) worktree**, same offline
flag-on `rejectAll` probe:
```
diff exit: 0
sha256  860f5b85831c58a828e9bf6bb92270611951e305e0a6bdfbf5d171c5729082fb  stable-head.txt
sha256  860f5b85831c58a828e9bf6bb92270611951e305e0a6bdfbf5d171c5729082fb  stable-current.txt
4467 bytes both
```
Flag-off/caps-zero byte-identity and "no diagnostics key when disabled" are
covered by the pre-existing golden assertions, re-run in the 14/14 suite.

**Focused suites (15 files, incl. all week-gap and catalog-assisted suites):**
```
# tests 356
# pass 352
# fail 4
```
The 4 failures are all present in `test-records/retest-r12/final2-failures.txt`
(`replay: a coordinated full generation…`, `same-fixture before/after…`,
`Real Learning Plan fields…`, `RF01/RF02…`) → **zero new**.

**FULL backend suite — instrumented vs clean HEAD in the same environment:**
```
instrumented:  # tests 1761  # pass 1716  # fail 38  # cancelled 0
clean HEAD:    # tests 1756  # pass 1711  # fail 38  # cancelled 0
```
Failure-name diff vs HEAD: `comm -23` empty, `comm -13` empty → **zero new / zero missing**.
Failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **zero new / zero missing**.

**ESLint on changed files:**
```
1 problem (1 error, 0 warnings)
  planner no-unsafe-finally (HEAD line 1075 → instrumented line 1142)
```
Pre-existing at HEAD (same code, shifted by added lines): **zero new**.

---

## 4. Live proof — 1 generation run used (W2; W1 was a pre-refinement rehearsal)

`full`/auto, coordinated chunked (`catalogAssisted`), no selected books,
TEST fixture `weekgap_instr_it101_20261121`, fresh Instructor cookies:
```
jobId be8449e3e6a12e6bf6d72cfd — terminal "done" — 60841 ms — 2 groups
```
Both the proposal-group metadata and the terminal poll field carry the same
payload (verified `JSON.stringify` equal after removing the `section` label).
Verbatim per-week counts (full JSON in `live-W2-job-diagnostics.json`):

| weekRef | staged | judged | notJudged | notJudgedReason | staged titles (first) | judged verdict / reason |
|---|---|---|---|---|---|---|
| Week 1 (5 hrs: 2 Lec, 3 Lab) | 3 | 1 | 2 | `only_first_candidate_replayed` | Information technology; Introduction to computers for healthcare professionals; Managing information technology outsourcing | unsupported — "The excerpt is a Class X vocational IT syllabus covering employability skills and LibreOffice/web security units. It does not teach course orientation…" |
| Week 8 (5 hrs: 2 Lec, 3 Lab) | 3 | 1 | 2 | `only_first_candidate_replayed` | The evolving landscape of ethical digital technology; … | supported — `semantic_judgment` |
| Week 9 (5 hrs: 2 Lec, 3 Lab) | 3 | 1 | 2 | `only_first_candidate_replayed` | Computer fundamentals; … | unsupported — "Catalog contents list computer/OS basics, software-hardware interaction, and networks, but no number systems/data representation review…" |

Counts consistent: `staged (3) ≥ judged (1)`, and `staged == judged + notJudged`
for every week. Event (unchanged human-readable line):
```
Week-gap targeted discovery (§66, bounded): 3 still-empty week(s) searched, 9 top-ranked candidate(s) replayed through the existing reviewer in 6262ms; 0 timeout(s). No prompt, policy or grading rule changed.
```
No applies were made. The proposal from the run was left unapplied; the new
TEST fixture was archived after the run.

---

## 5. Caveats / next step

- This is **instrumentation only**. It makes the pre-existing
  "3 staged / 1 judged" behavior visible but does not fix it; the 2 unjudged
  candidates per week remain unjudged by design.
- `judged[].reason` is the reviewer's own explanation (or method for a
  supported verdict), bounded to 300 chars; it is descriptive, not a new
  grading signal.
- A FAILED run is covered by the controller/jobStore stub unit test; the live
  run happened to complete as `done`, so its proof came from both the proposal
  metadata and the terminal poll field.
- **Next analysis step:** complete the top-K replay (currently only
  `round.books[0]` is judged) now that the staged-vs-judged evidence shows the
  size and shape of the missed set; treat that as a separate behavior change
  with its own golden/failure-name diff, not part of this instrumentation.
