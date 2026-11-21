# §72 live proof — week-target binding + clarification UI ordering (2026-11-21)

## Environment

- Backend :5000 / frontend :3000, DB `syllabus_catalog_prod_clone_20261103`.
- Branch `feature/user-book-selection`, code commit `bcc03e1f`; parent local `main` fast-forwarded to `bcc03e1f` before the runs so the running dev servers (which live in the parent worktree) served the fixed code.
- Cookies refreshed via `test-records/tools/refresh-login.mjs` (dev role-button quick-login) into `/tmp/opencode/scope-ui-fix/cookies.txt` before each batch.
- **No user draft was touched.** The three named user drafts (`cmwpu9vpe…`, `cmwpebpk5…`, `cmwox7n08…`) and every other <24h draft were left alone.
- **Fixture:** all archived test syllabi were rejected by the API (`AI generation is available only for editable drafts`), so a dedicated TEST fixture `scope_ui_fix_it101_20261121` was created by cloning archived `weekgap_test_it101_20261121` into a fresh DRAFT (academicYear `2099-2100`, creator `usr_qa_instructor`). No production/user row was modified.
- **Generation runs used: 6 / 6** (L1, L4-UI, L2, L3, L5a, L5b). No applies; all proposals remain PROPOSED.

## L1 — week-only + selected learning_plan (PASS)

`mode=segment`, `includeKeys=["learning_plan"]`, instruction **"reword the topic for week 3"**, job `a5d5dba807cf4d0341124fe7`.

- Terminal `status: done`, **no scope_conflict**, no course_outline target.
- Event: `authorized: Authorized target fixed before generation: Resolve the requested changes within learning_plan; preserve unrelated content and managed values.`
- Proposal group: `["learning_plan"]`, operation `REFINE`; one value `Computer Systems and Data Representation: Foundations of Computing` — the Week 3 row (row 2, "Weeks 2-3") only. Course outline untouched.

## L2 — full/auto + week-only instruction (PASS)

`mode=full` (Scope Auto), same instruction, job `29767dadfeb289463890f7e7`.

- Terminal `status: done` in 10.4s, **no full_mode_conflict**, no clarification.
- Same bounded route as L1: `authorized … within learning_plan`, `operation_ready: 1 operation(s) validated in Learning Plan.`, proposal group `["learning_plan"]`, changed section `learning_plan` only.

## L3 — control: explicit "course outline" while learning_plan selected (PASS)

`mode=segment`, `includeKeys=["learning_plan"]`, instruction **"reword the course outline topic for week 3"**, job `430e95f053cd64c8aa3d12b3`.

- Terminal `status: failed`, `requiresClarification: true`, `clarificationKind: "scope_conflict"`,
  `clarificationAction: {type:"scope_conflict", requestedKeys:["course_outline"], currentSelection:["learning_plan"]}`.
- Prompt verbatim: `The request targets course_outline, but the current selection is learning_plan. Select the requested section or widen the selection.`

## L4 — UI sequence for a true full_mode_conflict (PASS)

`ui-probe.mjs` on the TEST fixture, Scope Auto, instruction **"Restyle the references in proper format."** Frames in `ui-L4.json` / `L4-frame-*.png`:

| frame | generating | elapsed | red/destructive card | clarification + buttons |
|---|---|---|---|---|
| 1 | yes | 1s elapsed | no | no |
| 2 | yes | 2s elapsed | no | no |
| 3 | **no** | none | **no** | **yes** — `Continue as suggested_additional_references change`, `Continue as full regeneration` |

No frame ever showed a destructive failure card. The clarification card and the removal of the "Generating…" panel happened in the same frame. `L4-settled.png` is the final screen (clarification card + buttons, Scope Auto, no progress panel). Pre-fix reference screenshots from §71: `/tmp/opencode/full-consistency/phase2/P10-full-mode-conflict.png` and `P9-scope-conflict.png` (clarification final state; the reported stale failure/progress sequence was the reason for this fix).

## L5 — regression

- **L5a full document (PASS):** `mode=full`, "Regenerate the complete syllabus.", job `354e49c91ae7c9cd698a318e` → `status: done`, 9 sections in the suggestion (`course_outcomes`, `alignment_assessment_tasks`, `course_requirements`, `learning_plan`, `suggested_additional_references`, `course_outline`, `course_assessment_measures`, `continuous_quality_improvement_measures`, `grading_system`), 4 proposal groups. Whole-document wording still produces a genuine full proposal; guard not triggered.
- **L5b section instruction (live FAIL, fixed offline):** `mode=segment`, includeKeys `learning_plan`, "Improve the wording of the course outcomes topics in the learning plan." → false `scope_conflict` on `course_outcomes`. Root cause: the generic multi-word label matcher treated the content phrase "course outcomes" as a second named section even though the dedicated pattern had already named "learning plan". **Fix:** `facts.namedSections` (the feature's own patterns) is now authoritative; generic matching only runs when it found nothing. Pinned by `backend/tests/scope-week-binding.test.js` ("a named section plus a content-type phrase is not a false second target (live L5b)"). Generation budget was exhausted (6/6), so this was verified by the focused/offline suite, not a 7th live run. The normal-section-instruction requirement is additionally proven live by L1 and L2 (both successful bounded learning_plan sections).

## Harness

- `run-case.mjs` — DB-backed payload builder, POST + poll to terminal, artifact capture (API runs).
- `ui-probe.mjs` — Playwright UI sequence capture (DOM state per second + screenshots).
- `job-*.json`, `ui-L4.json`, `*.png` — verbatim terminals and frames.

## Caveats

- Only one TEST fixture subject (IT 101) and one week (Week 3) were exercised; no cross-subject breadth in this round.
- L5b's live false conflict was observed before the last one-line fix; the fix is unit-pinned but not re-run live because of the 6-run cap.
- The archived fixtures could not be used (API rejects archived syllabi), so a new DRAFT fixture was created in the clone DB.
