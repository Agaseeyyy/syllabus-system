# Scope "Auto" fix — general auto-mode routing (§85)

Base HEAD `791a477342731bdf22d1e0dc4c721b17ceabf8b1`. Code/tests commit
`adebf0a385ae96d3ee797495f7f4e86dfade12bd` (single revertible commit).
Clone fixture `cmwr92abv00017useulr8rafz`, DB `syllabus_catalog_prod_clone_20261103`,
backend :5000 / frontend :3000. No applies; source draft stayed byte-identical.

## 1. Verified root cause (not re-derived)

- UI Scope **Auto** = no sections selected. `runGenerate` sent `mode:"full"`,
  `includeKeys:undefined`, and **no `auto` flag**
  (`use-draft-syllabus-ai.ts:295-305,323-351`; action `:21-56,79-100`).
- Backend `wasExplicitFullMode = mode === "full" && !targetSection && !(includeKeys?.length)`
  (`ai.service.js:615`) therefore treated Auto as an explicit whole-document run.
- The guard at `ai.service.js:1011-1042` fired for Auto + a classifier-bound
  narrow instruction (`binding.basis="classifier"`), producing the wrong
  `full_mode_conflict`. Only deterministic named/week bindings or whole coverage
  escaped it.
- Explicit Full exists only as the "Continue as full regeneration" rerun
  (`terminal-clarification.ts:54-62`), not as a Scope option. No Full Scope option
  was added.

## 2. Diff (single code commit `adebf0a3`)

| File | Change |
|---|---|
| `frontend/src/modules/syllabus/actions/generate-ai-suggestion.action.ts` | `StartSyllabusGenerationParams.auto?: boolean` (`:31`); destructured default `auto = false`; `auto` added to POST body (`:94`). |
| `frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts` | `runOptions.auto?: boolean` (`:227`); derive `auto` (`:308-313`) as `!ignoreSelection && !includeKeys.length && no valid selected sections`, with explicit override; pass to the action (`:340`). |
| `frontend/src/modules/syllabus/utils/terminal-clarification.ts` | rerun `runOptions.auto?: boolean` (`:24`); the full-regeneration rerun now explicitly sends `{ ignoreSelection: true, auto: false }`. |
| `backend/src/modules/ai/ai.service.js` | destructure `auto = false` (`:590`); `wasExplicitFullMode` additionally requires `auto === false` (`:620`); new Auto routing branch (`:1002-1044`) before the full guard (`:1059`). |
| `backend/src/modules/ai/generation/request-strategy.js` | export existing `sectionChoiceLabel` so the new neutral ask reuses the §73 descriptor. |
| Tests | `backend/tests/ai-update-generation-pipeline.test.js` (+8 `AUTO-*`), `frontend/test/use-draft-syllabus-ai-coordination.test.tsx` (+6), `frontend/test/section-choice-clarification.test.tsx` (+2), new `frontend/test/start-generation-auto-flag.test.ts` (+3). |

Unchanged: judge/evidence, caps, multi-book policy, week binding, scoped
selection, §72/§73 section_choice, judge/evidence postprocess, apply path,
`ai_config`, migrations, DB schema.

## 3. Auto-flag trace

```
UI Scope Auto (empty selection)
  runGenerate(): effectiveSelection=[] -> auto=true, mode=full
  startSyllabusGeneration(): body.auto=true
  controller: params = {...req.body} -> job.params.auto=true
  runSyllabusSuggestion(): auto=true -> wasExplicitFullMode=false
  Auto branch decides bounded / section_choice / full

UI section selected
  runGenerate(): effectiveSelection=[key] -> auto=false, mode=segment
  body.auto=false -> explicit-selection guard unchanged

Clarification "Continue as full regeneration"
  buildTerminalClarificationRerun -> {ignoreSelection:true, auto:false}
  runGenerate(): auto=false -> mode=full -> backend guard still fires
  for a narrower instruction (live L6)

Direct API / older callers (no auto field)
  backend default auto=false -> byte-identical previous behavior
```

## 4. Auto routing matrix (backend branch at `ai.service.js:1002-1044`)

| Condition | Route |
|---|---|
| `auto:false` (default / explicit Full) | Existing `full_mode_conflict` guard unchanged. |
| `strategy === "regenerate_full"` or `coverage === "whole"` | Full, no conflict (branch skipped). |
| Blank instruction + Auto | No strategy -> fall through to full generation. |
| Auto + exactly one routed key | Fall through to existing bounded rewrite (`:1090-1107`): `section`/`segment`, no conflict. |
| Auto + more than one routed key | Neutral `section_choice` (`clarificationKind`, `reasonCode:SECTION_CHOICE`, `options:[{key,label}]`), no silent narrowing. |
| Auto + no routed keys | Fall through to full (existing behavior). |
| Auto + deterministic week/named binding | Unchanged §72/§73 route (bound or existing section_choice). |

"Routed keys" = unique union of `requestStrategy.sectionKeys` and `scopeKeys`,
the same set the previous guard used to decide "strictly narrower".

## 5. Empty-instruction results (backend tests AUTO-06 / AUTO-07)

- Empty instruction + Auto, no selection -> one full chunked run; proposal covers
  all sections; no clarification event.
- Empty instruction + selected section -> one section generation for that key;
  no full conflict; "leave blank to generate" preserved.
- Empty instruction + explicit full rerun (`auto:false`) -> full generation
  (the guard needs a classified narrower instruction; a blank one has no strategy).

## 6. Tests / gates

- Backend focused `tests/ai-update-generation-pipeline.test.js`: **45 tests,
  43 pass, 2 baseline failures** (both present in
  `test-records/retest-r12/final2-failures.txt`); all 8 new `AUTO-*` pass.
- FULL backend (`npm test`): **1876 tests, 1831 pass, 38 fail, 7 skipped**.
  Failure-name diff vs `test-records/retest-r12/final2-failures.txt`:
  **zero new / zero missing (38 = 38)**
  (`full-failures.txt`, `full-backend.log`).
- Frontend `tsc --noEmit`: exit 0.
- Frontend full vitest: **276 tests, 275 pass, 1 failure** — `topic-sdgs.test.tsx`
  "Selections preselects SDGs from the current mapped course header…". Confirmed
  pre-existing by stashing all fix files and re-running the same test at the base
  tree (still fails). All 11 new/updated auto tests pass in the focused run
  (40/40 across 3 files).
- Frontend eslint on changed files: exit 0 (2 pre-existing `exhaustive-deps`
  warnings at `use-draft-syllabus-ai.ts:940,1094`).
- Backend eslint on changed files: exit 0.

## 7. Live verification (clone only, ≤7 valid runs; no applies)

Cookie refreshed with the canonical `test-records/tools/refresh-login.mjs`
(role-button local-dev login). Script: `live/run.mjs`; full payloads, submit
responses, poll logs, terminal JSONs and summaries are in this directory.

| Run | Submitted (mode / auto / keys / instruction) | Job | Terminal | Clarification / reason | Proposal / groups | ms |
|---|---|---|---|---|---|---|
| L1 | full / true / none / exact SDG prompt | `0b2c25ebf81a9712d2b8022b` | done | none | `prop_65120815fe00663e58dca4c7` — `learning_plan` REFINE | 25.9s |
| L2 | full / true / none / `reword the topic for week 5` | `9f8ae6e79bfc008dde935540` | failed | `section_choice`, `SECTION_CHOICE`, "Week 5 exists in more than one section. Which did you mean?" | none | 4.4s |
| L3 | full / true / none / `Regenerate the complete syllabus in full.` | `48aeb2685f66abf8e2e60015` | done | none | `prop_508210c457adad568162a04f` — REGENERATE ×3 (suggested_additional_references, course_assessment_measures, learning_plan) | 81.3s |
| L4 | segment / false / `[learning_plan]` / empty | `e9a8cdb088f054704e20d436` | done | none | `prop_baed85fd2e074598a35bdb86` — `learning_plan` REFINE | 49.2s |
| L5 | full / true / none / empty | `50bac4b483ad39b4c82af9fa` | done | none | `prop_9675b9578413d64563fb2c14` — REGENERATE ×4 (suggested_additional_references, course_outline, alignment_assessment_tasks, learning_plan) | >300s poll window |
| L6 | full / false / none / exact SDG prompt | `4b0bdd10eb0f099d45ca957b` | failed | `full_mode_conflict`, "…learning_plan-only change, but you chose a full-syllabus regeneration…" | none | 4.5s |
| L7 | segment / false / `[learning_plan]` / exact SDG prompt | `34363155cfa0a86dfe812113` | failed | none / `INVALID_PLAN` ("The combined request could not be validated for learning_plan…") | none | 12.5s |

L1 is the decisive proof: the same SDG prompt that previously produced
`full_mode_conflict` now routes to a bounded `learning_plan` REFINE proposal
with no clarification. L6 keeps the old conflict when `auto:false`.

Source-draft safety: `L1-draft-before.json` and `draft-after.json` have identical
`contents`, `updatedAt`, `standardsRevision` and `status` (SHA-256 prefixes
`3093b00c1b99`, `56400a258a29`, `a8895b3ee24f`, `c6741366c1b7`).

**Caveats / honest notes**
- One discarded calibration submission of L1 initially reused the segment
  payload's `includeKeys:["learning_plan"]` (so it was not a true Auto run and
  ended in `CONSTRAINT_VIOLATION` because the clone's plan already has SDGs).
  The script was corrected to clear `includeKeys` for full-mode runs; the
  reported L1 is the true Auto run. This is why there are 8 submit records for
  7 valid runs.
- L7 stayed on the bounded `learning_plan` path (no full conflict) but the
  planner rejected the compound request (`INVALID_PLAN`). The routing assertion
  (no `full_mode_conflict`) holds; this is a pre-existing planner outcome, not a
  regression from the Auto flag.
- The fresh role-button QA session expired during the long L5 poll; L6/L7 were
  re-authenticated with the same canonical refresher before submission. L5's
  job finished server-side after the 300s client window; its final terminal was
  read directly from the GET endpoint (`L5-job.json`).
- No browser screenshots were needed: all assertions are on the terminal job
  JSON and the source-draft hash comparison.

## 8. Deploy + git invariant

Code commit `adebf0a3`; records/handoff commit `ac78890d`; docs-only deploy
evidence commit `f558e8e5` and a later report-only fast-forward commit. Parent
local `main` was fast-forwarded before every push; the first push was
`791a4773..ac78890d main -> main` and
`791a4773..ac78890d feature/user-book-selection -> feature/user-book-selection`,
with each docs-only commit pushed the same way on the same linear history.

At the `f558e8e5` verification checkpoint all five refs were equal:

```
feature worktree        = f558e8e5cffd459497b26abb5c402190b4fa55fe
parent local main       = f558e8e5cffd459497b26abb5c402190b4fa55fe
Agaseeyyy/main          = f558e8e5cffd459497b26abb5c402190b4fa55fe
Agaseeyyy/feature/...   = f558e8e5cffd459497b26abb5c402190b4fa55fe
VPS HEAD                = f558e8e5cffd459497b26abb5c402190b4fa55fe (branch main, clean)
```

That equality was re-verified after the later report-only fast-forward: every
ref again pointed to one commit, with the current value readable from
`git rev-parse HEAD`. VPS pm2 `syllabus-system` id 3 ONLINE (↺ 73),
`/api/v1/book-lookup/healthz` 200, frontend 200. Automatic CI/CD deployed every
push; no manual VPS git operation, no history rewrite, no force push. Verbatim
evidence: `test-records/auto-mode-fix/DEPLOY-VERIFY.md`.

## 9. Rollback

`git revert adebf0a3` restores the previous guard behavior exactly:
`wasExplicitFullMode` drops the `auto === false` condition, the Auto routing
branch disappears, and the frontend stops sending the `auto` field
(`StartSyllabusGenerationParams`, action body, hook, rerun helper revert with it).
No DB rows, `ai_config`, template, migration, config or history changes were
made, so a single commit revert is sufficient and no cleanup is required.
Proposals created by the seven live runs are ordinary PROPOSED records on the
disposable clone; none were applied and no code path depends on them.
