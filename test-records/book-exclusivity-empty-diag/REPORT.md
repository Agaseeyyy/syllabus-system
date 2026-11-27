# §148 — Book-exclusivity leak + empty-draft LP 422: diagnosis only

Date 2026-11-27. Base `c53551f0` (`fix/concept-match-judge-tier` = `Agaseeyyy/main` = parent `main`, 0/0 after `git fetch Agaseeyyy`). **No production code changed.** Parent `:5000` PID 8973 health `200` and untouched; clone backend on `:5001` used for 4 runs, then stopped; 3 DB clones deleted; source draft hash unchanged. Flags unchanged (assume-context on, judge concurrency 4, oracle not usable, async/progress off). Keys masked.

## 1. Verified inputs

| Item | Value |
|---|---|
| Draft | `cmwyup06w0002x9senft5wi4n`, template `cmw3bfkv70003d7seat5iemp1`, term 19, PROPOSED drafts untouched; 1 blank LP row (all core cells `""`) |
| Selected books (DB) | HTML (2023) `cmuvx29is090ypy8kdjd11e3u`; Beginning Git and GitHub (2024) `cmv475i8a03k21h8kq8xtl6cm`; JavaScript (2021) `cmu7buf1s02cc7q8k8pdo6472`; JavaScript for Web Developers: Understanding the Basics (2023) `cmtt1clbe00o94k8kmizzjohh` |
| User proposals (read-only, all PROPOSED) | `prop_4a488e783f7aedec99f732be` 10:46:03 (9 groups, auto/full); `prop_22896d68700218fedc83f439` 10:48:00 (1 group, LP); `prop_f998de2e33c52de990d2eab7` 10:53:56 (9 groups, auto/full) |
| `citationRequest` in all three | `countMode:null`, `requestedCount:null`, `yearFloor:null`, no book ids — selection is a separate priority pool, by design |

## 2. Clone matrix (4 runs; clones only, no applies)

| Run | Request flags | Job / proposal | Result |
|---|---|---|---|
| R1 full/auto | `mode:full`, `auto:true`, `exclusiveBooks:true`, 4 ids | `a01d982a6850ec8a793a0c72` / `prop_d333dd953577472e40953b79` | done, 9 groups; 12 LP rows / 13 citation lines; **8 non-selected books cited** |
| R2 LP segment, excl ON | `mode:segment`, `includeKeys:[learning_plan]`, `exclusiveBooks:true`, 4 ids, instruction present | `dd208e3a76d811311fc800e7` / `prop_372c05fd19db7f6131333ca1` | done, 1 group; 16 LP rows / 9 lines; **0 non-selected** |
| R3 LP segment, control OFF | same but `exclusiveBooks:false` | `37d13f34564c87e543a4607f` / `prop_1e264ab1790a9a6921236888` | done, 1 group; 13 rows / 8 unique lines; **5 non-selected + 3 selected** |
| R4 LP segment, empty instruction, excl ON | same as R2, `instruction:""` | `ec770eb93be039f0446fc406` / `prop_dcb4ad1075cff9968284dcd9` | done, 1 group, 14 rows, **0 blank core cells, no 422** |

R1 non-selected citations (id · title · year):
`cmtj8llq300bc5v8kvzsut52z` Computer fundamentals (2021); `cmtsgcr3r000dcz8kl1tk9ccm` Professionals and careers in computer science and technology (2021); `cmu1ktvg9027cf18kiqy4rka9` Mobile IP (2024); `cmtsgcs5z007qcz8kixu99svm` Operating systems (2021); `cmu1j2t6d01al9g8kdbhbzzku` Introduction to computing (2023); `cmu1lllyq03q0f18kq2a8pai2` Operating system concepts (2022); `cmu1myzcb06upf18kiruzy15s` Computer networks and communications (2021); `cmw8g5w5z00wjjmseoq01l0tu` Computer fundamentals (2024). The 3 selected books were also cited. Non-selected lines occur both in LP cells and in `suggested_additional_references`.

R1 `searchStats`: `priorityCandidates:25`, `weekGapCandidates:18`; events: `Week-gap targeted discovery … 15 top-ranked candidate(s) replayed` and `Adaptive relaxed second pass … 5 additional judgeable candidate(s)`. R3 non-selected: Patt (2020), Bhardwaj (2021), Rains (2023), Mohanty (2022), 3G E.-Learning (2020) — the same breadth pattern as the user's 10:48 proposal (Bhardwaj, Cyganek, Rogerson, Mailund, Holmes).

## 3. Root causes

**RC1 — full/auto fresh-generation bypasses the exclusive output boundary (proven).**
`exclusiveBooks:true` is accepted and reaches the engines: `ai.service.js:1402-1407` computes `selectionApplies` (template has a confirmed references section), `:1802` passes `Boolean(selectionApplies && exclusiveBooks && requestedBookIds.length)` into `generateFullChunked`, and `generate-chunked.js:984` forwards it to `planSectionReferenceCitations` together with the 4 `priorityBookIds`. The leak is downstream:

1. `topic-citation-planner.js:1247` enables the week-gap/relaxed rescue whenever `catalogAssisted && !options.selectedBooks`. `reference-postprocess.js:978/1150` passes `exclusiveBooks` and `priorityBookIds` but **never passes `selectedBooks`**, so `!options.selectedBooks` is true in an exclusive full run.
2. The rescue discovery pools at `topic-citation-planner.js:1371` (week-gap) and `:1606` (relaxed) filter by source tags, policy and identity but **omit the exclusivity predicate** that the main pools apply at `:574`, `:774`, `:1808` and `:1925`. Non-selected candidates are therefore judged and installed even with `exclusiveBooks:true`.
3. The final output guard `finalizeScopedCitationGroups` (`reference-postprocess.js:1341/1695`) is reached only from `ai.service.js:493-494` (operations engine) and `:2302-2304` (`reviewable` groups). The full/auto path persists fresh groups at `ai.service.js:1827` via `fresh-generation-proposal.js:196`, which receives no `exclusiveBooks`/`priorityBooks` and runs no exclusive check on generated reference sections. Hence unselected lines in `suggested_additional_references` are never rejected. The single-call segment path exercised in R2 does apply the planner filter and stayed clean.

**RC2 — LP-only leak tracks an OFF flag, not a backend bypass on that path.**
With `exclusiveBooks:true` via API, R2/R4 cited only selected books; with `false`, R3 reproduced the user's breadth. Static UI wiring is correct: `use-suggested-books.ts:11/18/65/71-79` persists/reads `sam-exclusive-books:<syllabusId>`; `use-draft-syllabus-ai.ts:349-356` sends `exclusiveBooks: Boolean(exclusiveBooks && targetBooks.length > 0)`; `suggested-books-panel.tsx:250-255` binds the checkbox. No UI payload receipt was captured, so the user's actual flag value remains unproven (H2 not proven either way).

**RC3 — empty-draft 422 is an all-core occupancy guard with no repair for new rows.**
`fresh-generation-proposal.js:155-180` treats every non-reference template field as core. Baseline row 0 is blank, so blanks there are allowed; for generated rows at index ≥1 there is no baseline object, so any blank/missing core cell throws the exact 422 at `:172`. `mergeRegeneratedRow` (`:104-108`) already leaves new rows untouched, so the guard is the only failure point. Instrumentation in the clone logged zero blank core cells in R1–R4 (all four generated runs were atomic-clean), so the user's exact row/index/field could not be recovered: the failing generated row is not persisted on a 422. An offline call of the instrumented guard with a new row (`index:1`) and blank `assessment_tasks` reproduces the exact message and 422 (`offline-occupancy.txt`). A prior identical transient on a 1-row fresh clone is recorded at `test-records/gad-ai-live/fix/REPORT.md:90,152`.

## 4. Explicit answers

- **(a) Was exclusivity enforced at the backend?** Partly. Yes for the segment/single-call planner pools, the operations finalizer and the main catalog-discovery pools. No for the full/auto fresh-generation output boundary and for the week-gap/relaxed rescue pools.
- **(b) Did the full/auto path bypass it?** **Yes** — R1, with `exclusiveBooks:true` in the POST body, cited 8 unselected books (RC1). This is independent of UI state.
- **(c) What triggered the empty-required-cells 422?** A generated LP row beyond the single blank baseline row with a blank/missing core cell (any of `time_frame`, `content_area`, `desired_learning_outcomes`, `teaching_learning_activities`, `assessment_tasks`, `resources_materials`); `verifyCoreCellOccupancy` throws at `fresh-generation-proposal.js:172`. Exact user row/field unproven; mechanism proven offline.
- **(d) Was UI state at fault?** Not proven and not needed to explain R1. The LP-only leak matches an `exclusiveBooks:false` request; UI code is correctly wired, but no captured client payload exists for that run.

## 5. Fix plan (no implementation in this commit)

| # | Fix | Risk |
|---|---|---|
| 1 | Gate rescue on exclusivity: `weekGapApplicable = (catalogAssisted && !options.selectedBooks && !exclusiveBooks) || noSelectionWeekAdd`, and add `(!exclusiveBooks \|\| priorityBookIds.has(id))` to the pools at `topic-citation-planner.js:1371/1606`. Also pass `selectedBooks` from `reference-postprocess.js:1150` so the existing guard is meaningful. | Medium: exclusive runs lose week-gap coverage and become honest refusals; latency/citation counts change. Needs planner contract + live exclusive run. |
| 2 | Add an exclusivity output check inside `persistFreshGenerationProposal` (or at its 3 call sites) covering every generated reference-bearing section, including `suggested_additional_references`; retain prior lines, reject only new non-selected identities with a 422 that names the line. | Medium: stricter than today; restyled/prior lines must go through the canonical registry to avoid false 422s (reuse `finalizeScopedCitationGroups` helpers). |
| 3 | Make the occupancy guard repairable: for new rows, allow only template-declared legitimate blanks (CARE/orientation), otherwise do one bounded regeneration of that row or return a field-specific 422; log `section/index/field` always. | Medium: over-permissive blanks would ship incomplete syllabi; keep fail-closed for required cells. |
| 4 | Observability for H2: echo the effective `exclusiveBooks`/`selectedBookIds` on the job event stream (clone instrumentation already proved this is cheap) and capture the client POST in a QA UI probe before re-testing the LP-only flow. | Low: observability only; no behaviour change. |

## 6. Unproven

User's actual UI POST body / sessionStorage value at 10:48; exact generated row and field behind the user's 422; whether a second exclusive LP-only attempt with a different instruction class would leak; production/VPS deployment state beyond parent `main` convergence. No proposal was applied; no user draft written.

Artifacts: `R1…R4-*-payload.json`, `*-submit.json`, `*-analysis.json`, `job-events-trimmed.json`, `existing-props-analysis.json`, `backend-5001-*.log`, `offline-occupancy.txt`, `clones.json`, `cleanup-receipt.json` in this directory.
