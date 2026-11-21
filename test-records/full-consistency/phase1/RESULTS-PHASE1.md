# Phase 1 — LIVE empty-draft generation suite (FINAL)

Target draft: `cmwpu9vpe0001qsse6ebwghd8` (CCCS 101 — Introduction to Computing)
DB: `syllabus_catalog_prod_clone_20261103` (verified in `backend/.env`)
Servers: frontend :3000 / backend :5000 — both already up, no config changes.
Auth: app dev quick-login as `qa-instructor@cspc.edu.ph` (QA Password); cookie jar exported from the live Playwright context for direct backend job polling. `test-records/tools/refresh-login.mjs` was attempted but does not fit this login page (no email/password placeholder — dev role buttons only), so the permitted dev quick-login path was used.

## Step 0 — Environment + draft truth

- Draft: `status=DRAFT`, `archived=false`, yearLevel 1, AY 2027-2028, 1st Semester, `templateId=cmw3bfkv70003d7seat5iemp1` ("CCS official test mappings"), `creatorId=usr_qa_instructor`.
- Empty target fields confirmed: `learning_plan` (1 blank row), `course_outline` (1 blank row), `course_outcomes` (1 blank row), `course_assessment_measures`, `suggested_additional_references`, `continuous_quality_improvement_measures`, `alignment_assessment_tasks`, `consultation_hours`. Metadata fields (course code/title, program outcomes, grading system, requirements, description) populated.
- `choiceSelections = {"_courseSdgs":["SDG4","SDG9","SDG10"]}`.
- Scope dropdown = 9 AI-eligible sections (II–X). SAM warning: "16 empty cells across 5 sections."
- Draft AI updates before runs: **0**. Global: `APPLIED=6, PARTIALLY_APPLIED=1, PROPOSED=26, REJECTED=3`.
- Contents md5 before: `ee1a4b325700ad30a9e22be3cd30e547`; `updatedAt=2026-11-21 03:19:08.738`.
- Baseline console: 0 errors. No other drafts/user content touched.

## Run table (8 generation submissions — exactly at budget)

All runs were proposal-only. Durations measured from first to last job event (backend in-memory job store). Terminal status `done` for every run; no job failed, no job-level `reasonCode`. Group keys below are the proposal's `targetSection` values.

| Run | Mode / scope / instruction | Job id | Terminal | Proposal id / group keys | Duration | Contracts | UI verbatim / finding |
|-----|----------------------------|--------|----------|--------------------------|----------|-----------|------------------------|
| **E1** | full / Auto / blank | `cd0b4c3e54831fe78ee49ee6` | done | `prop_df1c2a448d4da80ff4b653fb` / 9: suggested_additional_references, course_assessment_measures, continuous_quality_improvement_measures, course_outcomes, course_outline, alignment_assessment_tasks, learning_plan, course_requirements, grading_system | 78.9s | **PASS** | "9 sections generated. Review the suggestions below before you apply them." / "Accept all (9)" |
| **E2** | segment / V. LEARNING PLAN / blank | `a3efd6d725afd3474c374c5a` | done | `prop_0020867c29db16b4987f354c` / 1: learning_plan | 26.9s | **PASS** | "1 section generated." / "Accept all (1)". No cross-contamination. |
| **E3** | segment / V. LEARNING PLAN + IX. COURSE ASSESSMENT MEASURES / blank | `f9a5729cbe22f19eb31a86a4` | done | `prop_8a2ea58feee83aa315b57ddd` / 2: course_assessment_measures, learning_plan | 48.9s | **PASS** | "Accept all (2)". Groups isolated; rubric canonical. |
| **E4** | full / Auto / *"Regenerate the course outline aligned with the current outcomes."* | `33488b71fab1857f7118bf6d` | done | `prop_227988a780b51bf606d678bb` / 9 (same catalogue as E1) | 128.9s | **PASS** | **No targeting and no refusal**: prose-named section produced a whole-document (9-group) generation. No `full_mode_conflict`. |
| **E5** | full / Auto / *"Fill in the references for Week 5."* | `70a5a2401b79399efc22235b` | done | `prop_87668b1dc5c706ecf07aecae` / 9 | 93.8s | **PASS** | **No week-only scoping and no refusal**: full 9-group regeneration. It did materialize an explicit `Week 5` outline row (E1 grouped "Weeks 4-5"), so the instruction biased the week scheme but did not limit scope. A linked-update card also appeared: "Grading System is out of step with Course Requirements — Final Project: Functional → Final Project". Draft's own week fields were blank; template example labels are ranges (Week 1, Week 2 - 4, Week 7, Week 8-9, ...). |
| **E6** | segment / V. LEARNING PLAN / *"Add a book to the suggested references."* | `0fe8d94d9b65d7355954a58a` | done | `prop_ee265beb5f6df29d2978dd93` / 1: learning_plan | 28.2s | **PASS (no contract failure)** | **Expected scope_conflict clarification did NOT fire.** Instruction was absorbed into the selected section; 1-group proposal, no `clarificationKind`, no §50 buttons, no refusal text to capture. Event: `citation_selection: Final selection refused 4 supported source(s) with uncovered edges (additions_disallowed 4)`. |
| **E7** | full / Auto / *"Only add one book to the Suggested Additional References section. Do not change any other section."* | `36869c605f935beff8f2b93b` | done | `prop_9060933de614c4a366a21991` / 9 | 158.2s | **PASS (no contract failure)** | **Expected full_mode_conflict guard did NOT fire** even with an explicitly section-only instruction. Full 9-group proposal, no §50 descriptor/buttons, no refusal text. E4 did not cover this guard, so E7 was run (needed). |
| **E8** | optional: multi-section with references | — | ANALYZED-NOT-RUN | — | — | — | Omitted to stay at the ≤8 submission budget after E7 required a slot and one slot was reserved for the apply-target proposal. The E8-specific checks (books canonical shape + weekly refs on a multi-section proposal) are already covered by E1/E3/FINAL. |
| **FINAL** | full / Auto / blank (apply target) | `2cb164a8c8cc34cde05ac86f` | done | `prop_2d1be139ebd37c762e13e1f7` / 9 | 61.1s | **PASS** | "9 sections generated." Applied below. |

### Contract checks (per applicable run)

1. **Books** — E1/E4/E5/E7/FINAL `suggested_additional_references`: `<strong>Books</strong>` heading + `<ul data-list-style="disc" ...>` + `<li>` items all present; **zero** plain newline-only references. PASS. (Segment runs E2/E3/E6 have no references group — n/a.)
2. **Rubric** — E1/E3/E4/E5/E7/FINAL `course_assessment_measures`: real `<table>` with `<thead>/<th>` (rowspan/colspan grouped headers), centered numeric cells (e.g. 28 `text-align:center` occurrences), centered bold titles; non-rubric fields untouched. PASS.
3. **Weekly refs** — `learning_plan[].references` use `\n\n` blank-line separation for multi-citation cells; zero duplicate citations **within** a cell. Same catalog title can recur across different week rows (normal textbook reuse; E1 had 4 such cross-week repeats, 0 within-cell duplicates). PASS.
4. **Preview** — zero `[object Object]` in proposal strings or rendered DOM; Books list and table envelopes render in the editor/live preview; console had **0 errors** across all runs. PASS.
5. **No cross-contamination** — E2 produced only `learning_plan`; E3 produced exactly `course_assessment_measures` + `learning_plan`; locked/other fields unchanged. PASS.
6. **Week-gap diagnostics** — full runs carry structured `weekGapDiscovery` in the `learning_plan` group metadata with staged counts `{"enabled":true,"weeksAttempted":3,"candidatesAdded":9,"elapsedMs":...,"timeouts":0,"skippedReason":null}` (E1, E3, E4, E5, E7, FINAL). Judged counts live in `metadata.referenceReview` (`status`, `evidenceStatus`, `advisoryVerdict`, `suitableReadings`); unsupported rows were left with empty `references` (e.g. E1 row 0 `advisoryVerdict=unsupported`, `references=""`) — no fabrication. Segment runs E2/E6 have no week-gap payload (n/a). Note: the job-level `weekGapDiagnostics` field was absent; the structured payload is on the proposal group metadata instead. Grounding-gap events explicitly state "No unrelated sources were added to fill a quota."
   - Verbatim (E1): `Week-gap targeted discovery (§66, bounded): 3 still-empty week(s) searched, 9 top-ranked candidate(s) replayed through the existing reviewer in 16140ms; 0 timeout(s). No prompt, policy or grading rule changed.`

### Guard outcomes (FAIL-style findings, captured not hidden)

- **E6 scope_conflict** — NOT observed. Verbatim terminal UI: "1 section generated. Review the suggestions below before you apply them." No §50 button group (`role="group" aria-label="Choose how to continue"`) rendered. No verbatim refusal text exists in the job (`error=null`, `clarificationPrompt=null`, `clarificationKind=null`).
- **E7 full_mode_conflict** — NOT observed. Verbatim terminal UI: "9 sections generated. Review the suggestions below before you apply them." No §50 button group, no refusal text (`error=null`, `clarificationKind=null`).
- These are recorded as designed-guard **not triggered under the tested instructions**, not as hidden failures; the relevant code paths (`ai.service.js` lines ~965–1025) were confirmed read-only in the source. No apply/clarification button was clicked in E6/E7.

## Apply step (one only)

- Applied the FINAL full/auto blank-instruction proposal `prop_2d1be139ebd37c762e13e1f7` by clicking **"Accept all (9)"** in the SAM panel. No other proposal was applied.
- UI result: review banner cleared; server-action POST to `/instructors/syllabi-list/cmwpu9vpe0001qsse6ebwghd8?mode=edit` returned **HTTP 200**.
- DB result: proposal status `PROPOSED → APPLIED`; `appliedGroupIds = [group_1..group_9]` (all 9 groups). Receipt: `appliedAt=2026-11-21T03:53:30.888Z`, `appliedBy="QA Instructor"`, `appliedGroupsCount=9`, 9 sections each `modifiedCount=1`.
- Draft `updatedAt: 2026-11-21 03:19:08.738 → 2026-11-21 03:53:31.824` (UTC `2026-11-20T19:53:31.824Z`). Contents md5: `ee1a4b325700ad30a9e22be3cd30e547 → 9322412d5a43b24022f2bfe71af0df5b`.
- Post-apply verification (`verify-apply.json`): 8/9 fields byte-exact vs proposal; `learning_plan` is exact on all 8 core fields across all 12 rows (differences are server-injected `_referenceMapping`/metadata only, 0 core-field mismatches). `suggested_additional_references` canonical Books shape OK, no `[object Object]`; `course_assessment_measures` real tables with 28 centered cells and 21 bold titles. Weekly refs: multi-citation cells blank-line separated, 0 within-field duplicates.
- Editor after reload: outline 94% complete, all nine AI sections "Section Completed" (V. Learning Plan 75/84 "In Progress"). Live document preview rendered 18 pages with no `[object Object]`; Books heading and reference bullets visible. A diff overlay from a remaining pending proposal is still surfaced after reload ("Review 9", "Current"/"Suggested" cells) — expected because 7 proposals remain PROPOSED for Phase 2; nothing was applied from it.
- Screenshots: `APPLY-before.png`, `APPLY-after-editor.png`, `APPLY-after-references.png`, `APPLY-after-live-preview.png`.

## DB deltas

| Metric | Before | After |
|--------|--------|-------|
| Draft contents md5 | ee1a4b325700ad30a9e22be3cd30e547 | 9322412d5a43b24022f2bfe71af0df5b |
| Draft `updatedAt` | 2026-11-21 03:19:08.738 | 2026-11-21 03:53:31.824 |
| Draft AI-update rows | 0 | 8 (7 PROPOSED + 1 APPLIED) |
| Global APPLIED | 6 | 7 |
| Global PROPOSED | 26 | 33 |
| Global PARTIALLY_APPLIED / REJECTED | 1 / 3 | 1 / 3 |

7 proposals left PROPOSED for Phase 2 inspection: `prop_df1c2a448d4da80ff4b653fb` (E1), `prop_0020867c29db16b4987f354c` (E2), `prop_8a2ea58feee83aa315b57ddd` (E3), `prop_227988a780b51bf606d678bb` (E4), `prop_87668b1dc5c706ecf07aecae` (E5), `prop_ee265beb5f6df29d2978dd93` (E6), `prop_9060933de614c4a366a21991` (E7). None rejected.

## Artifacts
Per run: `job-<label>.json` (full backend job payload + events), `contract-<label>.json` (checks), `proposal-<label>.json` (DB proposal), `*-harvest.out`, `*-poll.log`, `<label>-*.png`. Plus `cookies.txt`, `db-baseline.txt`, `db-before-apply.txt`, `db-after-apply.txt`, `verify-apply.json`, `template-structure.json`, `draft-contents-raw.txt`, `draft-choiceSelections-raw.txt`.

## Scope compliance
No code, config, or migration changes. No commits. No other drafts or user-created content touched. Only the authorized draft was generated into/applied.
