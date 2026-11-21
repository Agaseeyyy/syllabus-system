# §73 generic week binding + neutral section_choice — verification records (2026-11-21)

Repo `syllabus-system-book-selection`, feature HEAD at the time of the live round: `27a07a8d`
(code+tests); parent local `main` was fast-forwarded to the same commit before the runs because
the dev servers (:5000 backend, :3000 frontend) run from the parent worktree.
DB `syllabus_catalog_prod_clone_20261103`. TEST fixture `scope_ui_fix_it101_20261121` only.
Auth via `test-records/tools/refresh-login.mjs` (dev quick-login role button), cookie jar
`/tmp/opencode/generic-week-binding/cookies.txt` (never committed). Generation runs used: **6/6**.

## Candidate detection (exact)

Week-binding candidates come from the EDITABLE section catalogue:

- `sectionCatalog()` keeps only AI-enabled variables/loops with at least one AI-editable field.
- Each entry gains `weekBinding = fields.some(field =>
  (field.semantic?.confirmed && field.semantic.role === "week_range") || field.binding === "week_range")`;
  `isWeekBindingCandidate()` also accepts `editableFieldRoles.includes("week_range")`.
- The named week must ALSO resolve to rows through the same mapped field (`facts.targetWeeks`,
  `request-facts.js:42-45`). No week rows resolved → the classifier/legacy schedule rules stay in charge.
- NOT used for binding: `hasWeekRows` (shape), `requirement_timeframe`, incidental week prose.
  Live clone template yields exactly `course_outline` (`week_range`) + `learning_plan`
  (`time_frame`, confirmed role/binding `week_range`). `course_requirements` has only
  `requirement_timeframe` and Week 9 prose → schedule rebuild only, never a week-binding candidate.

## Rule order (implemented in `resolveInstructionBinding`)

1. `facts.namedSections` (feature prose patterns) / generic multi-word section name → named_section.
2. exactly one mapped candidate → week_default (direct).
3. multiple + exactly one selected candidate → week_selected (direct).
4. multiple + more than one selected → week_ambiguous → neutral `section_choice`.
5. multiple + no selection → week_ambiguous → neutral `section_choice` (learning_plan default removed).
6. no candidate / no resolved week rows → classifier (unchanged).

The old hardcoded `learning_plan` switch at the row-structural site was replaced by a
generalized last-resort hint: it only fires with no resolved week rows, a classifier basis, and
exactly ONE populated mapped candidate; a tie is never silently resolved.

## Live runs (6/6, TEST fixture only, no applies)

| # | Input | Terminal | Job ID | Proposal / row diff |
|---|-------|----------|--------|---------------------|
| L1 | UI, Auto/empty selection, `reword the topic for week 3` | failed, `clarificationKind=section_choice`, prompt `Week 3 exists in more than one section. Which did you mean?`, buttons `Course Outline` / `Learning Plan`; generating=false, 0 destructive alerts, 0 status/progress nodes in the SAME frame | not captured from the browser server-action path (no direct POST to `/api/v1/ai/generate-syllabus` was emitted by the UI); UI card + frames are the evidence | no proposal |
| L2 | click `Learning Plan`: segment `learning_plan`, same instruction | `done`, 21.0s | `728c02c4e4c8cfcd56a32c2a` | `prop_b44be66bf7932356c1178482`, group `[learning_plan]`, ONE `replace_text` op on rowId `606d5981…` = `learning_plan` row 1 / `Weeks 2-3`, field `content_area`, text `Computer System Organization and Data Representation`; `operation_ready: 1 operation(s) validated in Learning Plan.` |
| L3 | click `Course Outline`: segment `course_outline`, same instruction | `done`, 10.4s | `bcc9d7046090e1e4a4404f3e` | `prop_c5ce5077489b8202a006c0dc`, group `[course_outline]`, ONE `replace_text` op on rowId `d62eadf7…` = `course_outline` row 1 / `Weeks 2–3`, field `learning_content`, text `Fundamentals of Computer Systems and Data Representation` |
| L4 | selected `learning_plan`, same instruction | `done`, 12.4s | `c7d5b2ef65c3b78a25688233` | `prop_9e68e1a7cc56fce7343ffccc`, direct (no ask), group `[learning_plan]`, one op on the same `Weeks 2-3` row |
| L5 | selected `course_outline`, same instruction | `done` | `de8b4f69fbed9b81b910ca7c` | `prop_e788e0f64ac4b8714ab2c9ce`, direct (no ask), group `[course_outline]`, one op on the same `Weeks 2–3` row. Poll was interrupted by cookie expiry; auth was refreshed and the SAME job was re-polled to `done` (no new generation run). |
| L6 | control: explicit `course outline` + `learning_plan` selected | failed, `requiresClarification=true`, `clarificationKind=scope_conflict`, requestedKeys `[course_outline]`, currentSelection `[learning_plan]` | `f8a499f0d611e63c185565f9` | no proposal; existing two-button behavior unchanged |

L1 UI evidence: `ui-L1.json`, `L1-frame-1.png` (generating, no red/progress clarification yet),
`L1-frame-2.png`, `L1-settled.png` (neutral card, both buttons visible, no `role=status`, no destructive alert).
Filled-week evidence: `L2-week3-row2.png` + `ui-week3-row2.json` (Week `Weeks 2-3` row of the bounded
proposal's section; no Accept/Reject/Apply/Dismiss click) and the exact op/location in `job-L2.json`.
Raw job payloads: `job-L2.json` … `job-L6.json`. Runner scripts: `run-case.mjs`, `ui-probe.mjs`,
`screenshot-week3.mjs`, `screenshot-week3-row2.mjs`.

## Linked-update warning retained

- Code: `LinkedUpdateCard` (`generation-status.tsx:120-168`) and `withLinkedUpdate`
  (`ai.service.js:832-886`) are untouched; adjudicators still see only `{changed, candidates}`.
- Unit proof: `frontend/test/section-choice-clarification.test.tsx` renders the warning card with
  `Course Outline is out of step with Learning Plan`, an `Update 1 row` action, and `Dismiss`.
- Live metadata proof (L2/L4): proposal group `metadata.linkedCitationUpdates` carries
  `{rowIndex:1, field:"references", reason:"topic_changed"}` and the `grounding_gap` event says
  `Row 2: topic changed; request a linked citation update. Existing citations were not rewritten.`
  No apply in the 6-run budget, so the rendered post-apply warning is code-level/unit proven,
  not live-replayed.

## DB deltas

- Fixture `scope_ui_fix_it101_20261121`: `updatedAt` unchanged (`2026-11-21T06:00:03.892Z`);
  no apply. PROPOSED 3 → 7 (exactly the four bounded proposals L2-L5); APPLIED/REJECTED unchanged.
- User drafts `cmwpu9vpe…`, `cmwpebpk5…`, `cmwox7n08…`: `updatedAt` byte-identical, untouched.

## Gates (verbatim summaries; full logs alongside)

- Backend focused (`scope-week-binding`, `request-strategy`, `ai-request-facts`,
  `ai-prompt-clarification-descriptor`, `ai-update-generation-pipeline`): **116 tests / 114 pass /
  2 fail / 0 skip**, both failures in `final2-failures.txt` → zero new. `PIPE-CLARIFY-01f`
  (full-mode suppression for bound bases) remains green inside this run.
- Full backend `node --test "tests/*.test.js"`: **1781 tests / 1736 pass / 38 fail / 7 skip**;
  `comm -23`/`comm -13` failure-name diff vs `test-records/retest-r12/final2-failures.txt` →
  **zero new / zero missing**.
- Frontend `tsc --noEmit` exit 0; focused `vitest run` (6 files) **25/25 pass**;
  `eslint` touched files **0 errors / 2 pre-existing exhaustive-deps warnings**.
- Backend `eslint` changed files **0 problems**.

## Caveats

- One fixture/subject (IT 101, Week 3). L1's job id was not captured because the UI's generate
  call goes through a Next.js server action rather than a direct browser POST; the 5 API runs
  carry job/proposal ids and row diffs.
- L5 needed one cookie refresh mid-poll (auth is ~20 min); the job itself was not resubmitted.
- The ops-style proposal diff is not rendered as a separate inline panel in this UI build; the
  filled-week evidence is the Week 3 row screenshot plus the stored one-operation diff.
