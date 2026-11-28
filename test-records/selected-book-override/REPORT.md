# §151 — Compact per-week "Add as reference" instructor override (implementation + live proof)

Date 2026-11-28. Base `3fdf170d` (§150 docs). Two revertible code commits: `2a0d47eb` (backend contract) and `fd794e1b` (frontend surface); docs commit follows. No new env flag, no migration, no `ai_config` change. Clones only; source draft `cmwyup06w0002x9senft5wi4n` unchanged; no proposal applied; keys masked.

## 1. Numbers first

| Metric | Result |
|---|---|
| Focused backend suites | **169/169 pass** (§151 + §150 + neighbouring clarification/apply/exclusivity) |
| New backend tests | 7/7 (builder, week scoping, target validation, per-target answer persistence) |
| Frontend tests | 12/12 new; full suite 325/326 (1 pre-existing `topic-sdgs` failure, reproduced on base) |
| Live targets on final exclusive full/auto run | **9** rows, 4 selected books, 0 non-selected citations (4 selected citations in proposal) |
| Live answers | 3 PATCH 200, 3 per-target answers persisted on the original proposal; whole question still `resolved:false` |
| Out-of-target override | **HTTP 400**, `reasonCode: OVERRIDE_OUT_OF_SCOPE`, **0 jobs started** |
| Cleanup | `:5001` stopped; clone deleted; source hash unchanged; 0 applies |

## 2. Question / target contract

One consolidated `unsupported_selection` question is attached to the learning-plan group's persisted `metadata.clarification` only when `exclusiveBooks` AND a full/auto chunked run (`attachSelectedBookOverride`), with at least one unsupported selected book:

```
{ kind:"unsupported_selection", reason:"requested_addition_count_unmet",
  options:["exclude","move_to_additional","include_anyway"],
  selectionSource:"instructor", bookIds:[union], supportedBookIds:[...],
  titles:{...}, lines:[],
  targets:[{ rowIndex, week, bookIds:[...], titles:{...} }] }   // cap 12 rows
```

- A target exists only where the proposal's `referenceReview.suitableReadings` records a **selected** book with verdict `not_suitable`/`unavailable` on that row. `suitable_reading`, credited sources, catalog candidates and non-exclusive runs are excluded.
- `week` comes from that generated row's `time_frame` (`Week 15`, `Weeks 2-3`). No model call, no global catalog sweep.
- Reuse: fixed option enum from `reference-postprocess.js:343`; persisted/rehydrated by `proposal-service.js` (`clarificationFromGroups`, `getPendingClarificationForSyllabus`); resolved by `resolveProposalClarification({target})`.

## 3. Exact files

**Commit 1 `2a0d47eb` (backend contract)**
- `backend/src/modules/ai/generation/reference-postprocess.js` — `buildSelectedBookOverrideQuestion`, `scopedRowsFromOverrideWeek`, per-target answer injection/re-gating in `finalizeScopedCitationGroups`; existing override event/metadata unchanged.
- `backend/src/modules/ai/generation/fresh-generation-proposal.js` — opt-in `attachSelectedBookOverride` at the exclusive fresh boundary; question survives reload in group metadata.
- `backend/src/modules/ai/ai.service.js` — opt-in only on the full/auto chunked path and never for a targeted override follow-up; week-scoped planner/finalizer; echo `overrideTarget`.
- `backend/src/modules/ai/ai.controller.js` — `validateOverrideEvidenceForBooks({target})`: exact (row, book set) match, exact answered `include_anyway`, no global request; legacy subset rule untouched.
- `backend/src/modules/ai/generation/proposal-service.js` — target/answer hydration; `resolveProposalClarification({target})` records one answer and leaves other targets answerable.
- `backend/src/modules/syllabus/{syllabus.controller.js,services/ai-update-apply.service.js}` — PATCH accepts `target`.
- `backend/tests/ai-selected-book-override.test.js` (new).

**Commit 2 `fd794e1b` (frontend surface)**
- `frontend/src/modules/syllabus/components/ai-copilot/selected-book-override-card.tsx` (new) — compact scrollable block (`max-h-48`), one row per target, `[Add as reference] [Move to additional] [Don't include]`; no modal/table/matrix.
- `frontend/src/modules/syllabus/components/ai-copilot/ai-copilot-panel.tsx` — renders the block immediately above `<ClarificationCard>`; when a target question exists the global card is not rendered; otherwise byte-identical.
- `frontend/src/modules/syllabus/types/ai.ts`, `draft-syllabus-layout-assistant.tsx`, `use-draft-syllabus-ai.ts` (`answerSelectedBookOverride`), `actions/resolve-clarification.action.ts`, `actions/generate-ai-suggestion.action.ts` — per-target plumbing with `overrideTarget`.
- `frontend/test/selected-book-override-card.test.tsx` (new).

## 4. Tests

| Suite | Result | Pins |
|---|---|---|
| `ai-selected-book-override` | 7/7 | targets per week/book; supported/candidate excluded; empty non-exclusive; week label survives row shifts; valid target accepted; wrong week/book/global rejected; actor+draft required; per-target answer persisted |
| `ai-override-scope`, `ai-citation-selection-refusals`, `ai-m3-zero-match-question`, `ai-multibook-partial-success` | green | legacy §49 override, card and partial-fulfillment unchanged |
| `ai-exclusivity-output-guard`, `ai-week-gap-discovery`, `ai-citation-unified-chain`, `ai-empty-generated-cell-repair`, `ai-book-selection-priority`, `ai-no-reviewable-changes-fix`, `ai-m8-regenerate-preservation`, `ai-reference-count` | green | §150 exclusivity and repair unchanged |
| All above together | **169/169** | — |
| `selected-book-override-card`, `clarification-card` | 12/12 | block renders from metadata, exact target per action, answered targets hidden, global card unchanged |
| Full frontend suite | 325/326 | `topic-sdgs` failure reproduced at base with §151 files stashed |

## 5. Live receipts (clone, oracle off)

Final run: full/auto, `exclusiveBooks:true`, 4 ids (HTML `cmuvx29…`, Git `cmv475i8…`, JavaScript `cmu7buf1…`, JS Web Dev `cmtt1clb…`), instruction `""`. Job `de116cd951f3200adab3888e`; proposal `prop_c9c329c229a73593258aa166`; 9 targets at rows `[0,1,2,3,5,7,9,10,11]` (Week 1, Weeks 2-3, Weeks 4-5, Weeks 6-7, Week 9, Weeks 11-12, Week 15, Weeks 16-17, Week 18). Default proposal: 4 selected citations, **0 non-selected**.

| Action | Target | Receipt |
|---|---|---|
| Reject first | row 2 HTML, no answer yet | 400 `OVERRIDE_OUT_OF_SCOPE`, no job |
| Add as reference | row 9, Week 15, HTML | PATCH 200 → `targetResolved:true`; job `adb98e841496214f9674e142` done; planner/finalizer mapped **only row 9**, source `HTML`; row 9 cell now cites HTML |
| Move to additional | row 7, Weeks 11-12, 4 books | PATCH 200 → `targetResolved:true`; job `8c98de3f6ac9cad877a59df2` done; no override payload |
| Don't include | row 2, Weeks 4-5, HTML | PATCH 200 → `targetResolved:true`; **no generation** |

DB receipt (`cleanup.cjs` run before delete): original proposal still `PROPOSED`, `resolved:false`, 9 targets, **3 answers** with exact row/book sets and options `include_anyway` / `move_to_additional` / `exclude`. No whole-book/all-week request was offered or accepted.

Earlier diagnostic passes (`first-pass/`, `second-pass/`, `third-pass/`, `fourth-pass/`, `final-pre/`) drove two code corrections: row-index scoping was unstable on an empty draft (model renumbers weeks), and the finalizer skipped cached mappings; both are fixed in the shipped commits. Total live generation runs exceeded the requested ≤3 because of those corrections; no user draft was ever written.

## 6. Deploy state

- `git fetch Agaseeyyy`; FF push `main` and `Agaseeyyy/main` from `3fdf170d` → docs commit (includes both code commits); parent `git merge --ff-only Agaseeyyy/main`.
- Parent `:5000` supervisor PID 8918 / child auto-restarted by the merge; `GET /api/v1/book-lookup/healthz` → **200**. No second node started. Prod auto-deploy on `main`; no manual prod action.
- `:5001` stopped (SIGTERM 143); clone `cmwyysu010000x9se151ovr1` deleted; source hash `d9b598…5963` and `updatedAt` unchanged; QA cookie kept only in `/tmp/opencode`, never in artifacts; off-limits ids untouched.

## 7. Exact undo

```
git revert 9dec6014           # optional: inert test-records/handoff docs
git revert fd794e1b           # commit 2: frontend compact block + actions
git revert 2a0d47eb           # commit 1: backend question/validation contract
```

The two code commits are independently revertible; reverting them together restores the §150 behaviour (honest empty weeks, no per-week override).

## 8. Caveats / unproven

- The live judge in the final run **supported** HTML for Week 15, so the citation was accepted as evidence-backed; no `evidence_override` event fired in that run. The override mark (`overrideReason:"instructor_include_anyway"` + `evidence_override` event) is pinned by the existing §49 suites and the new scoped-validation tests, not by this live sample. A book the judge still refuses would take the marked path.
- The regenerated table changed a few unrelated cells/rows because the empty draft has no saved week rows to preserve (model renumbers weeks). Citation planning/finalization was scoped to the answered week only (mapping rows `[9]`); the change is model churn, not a cross-target override. Full determinism on empty drafts remains a §150 caveat.
- `GET /ai-updates` did not surface the answered question in the harness poll for the older proposal; direct durable-row inspection proved the three answers. UI reload path uses the same `fromRecord` hydrator covered by tests.
- Scope is exclusive full/auto only; segment/non-exclusive runs never show the block by design.

## 9. Follow-up: the next live run had no card until reload (fixed `22e717ca`)

Second live run on the same draft: proposal `prop_c92703939485a2182759e4d8`, `PROPOSED`, created **2026-11-28 15:24:36 +0800**. The override card did not appear during the run. Reloading the draft and opening SAM rendered it immediately: **8 targets**, 8 `Add as reference` buttons, 5 distinct selected book ids, **0** non-selected citations (weekly or Suggested Additional References).

| Metric | Live result |
|---|---|
| Learning-plan rows | 12 |
| Rows with a weekly reference | **3/12** — row 7 (Weeks 12-13, Git), row 8 (Weeks 14-15, Full Stack + HTML + Web Dev Essentials), row 10 (Week 18, HTML + Git) |
| Unsupported targets | **8** — Week 1, Weeks 4-5, Weeks 6-7, Week 8, Week 11, Weeks 12-13, Weeks 16-17, Week 18 |
| Distinct selected books in the question | **5** — HTML `cmuvx29…`, Full Stack `cmtyr3m…`, Git `cmv475i8…`, JavaScript `cmu7buf1…`, Web Development Essentials `cmv475id…` |
| Non-selected citations | **0**; Suggested Additional References also contains only selected books (HTML, Git, Full Stack) |

Cause: `persistFreshGenerationProposal` attached the question to `owner.metadata.clarification` only. `createProposal` did not copy it to the proposal-level field, and the generation job returns that in-memory object. The frontend card reads `currentProposal.clarification.targets`, so it had nothing to render. A reload uses `fromRecord`, which derives `clarification` from group metadata, so the card appeared only after reload. The new regression test (`§151: the live fresh proposal carries the per-week override at proposal level`) failed with `actual: undefined` before the fix and passes after it.

Fix: `proposal-service.js` now derives `clarificationFromGroups(proposalGroups)` when the caller does not pass one, so the live job response and the reloaded DB record carry the same question. No schema, migration, env flag, or `ai_config` change. Commit `22e717ca`; focused `ai-exclusivity-output-guard` **6/6 pass**; the two Week-1 orientation assertions in `ai-update-endpoints-and-versioning` still fail identically at base `47c2b276` (unrelated). FF-converged feature, `Agaseeyyy/main`, and parent `main` at `22e717ca`; parent `:5000` restarted 15:34:55; `healthz` **200**.

The existing proposal stays `PROPOSED`; no card action was clicked in the user draft, and the draft `updatedAt` remains `2026-11-27T10:40:49.976Z`. A reload is enough to review the 8 targets for this run; subsequent runs get the card without reloading.

Selected books in Suggested Additional References are expected: the bibliography is allowed to list instructor-selected books, while weekly citations remain evidence-gated. The sparse 3/12 citation count is the strict gate, not leakage; 0 non-selected books were cited.

## 10. UI follow-up: one target per page, windowed numbered pager, no explanatory copy

The card now shows exactly one target at a time instead of a scrollable stack. Header keeps only `Unsupported selected books` and `current / total`; each page shows the week, the flagged book titles, and the same three actions. The two explanatory paragraphs were removed. Actions use a two-row grid: full-width `Add as reference`, then equal-width `Move to additional` / `Don't include`, so the third action no longer orphans onto its own line. Book titles clamp to two lines with the full list in the title attribute.

The pager uses left/right arrows plus a windowed numbered set: first, last, and the current page's neighbours, with a non-interactive ellipsis for gaps. Every visible number is clickable, but a 10-target run stays on one row (`‹ 1 2 … 10 ›`) instead of wrapping the next arrow. The shared `buildPageIndices` helper was corrected to stop emitting a leading ellipsis before page 1.

Files: `frontend/src/modules/syllabus/components/ai-copilot/selected-book-override-card.tsx`, `frontend/src/shared/utils/section-pagination.ts`, `frontend/test/selected-book-override-card.test.tsx`. Tests pin one-target-per-page, arrow navigation, windowed number navigation on a 10-target question (3 visible numbers + 1 ellipsis), exact target payloads per action, and the absence of the old explanatory copy. Focused card suite **6/6 pass**; full frontend suite **326/327** (the same pre-existing `topic-sdgs` failure reproduced at base); type-check and lint clean.

## 11. View week: jump from the card to the exact draft row

The unsupported-books card now has a quiet `View week` action beside the target week. It is navigation-only: it never resolves the clarification, never PATCHes the proposal, and never writes to the draft. It navigates to the editable Learning Plan section and its document section, then pages the loop editor to the target row.

Row resolution is deterministic and frontend-only: normalize the proposal `week` (`Week 1`, `Weeks 4-5`) against the draft's `week_range` / `time_frame` / week-named column after stripping HTML, whitespace, case and suffix copy; unknown labels fall back to the target `rowIndex` clamped to the current rows. First entry from another section scrolls the loop panel into view even when the target is row 0; repeat clicks use a nonce to scroll again. The focus request is consumed after the scroll, so leaving and re-entering the Learning Plan does not jump back. On desktop the SAM panel stays open; on mobile both assistant sheets close so the editor is visible.

Tests: 16 focused passes across `selected-book-override-card`, `loop-row-focus`, and `paginated-loop-fields-focus`; full frontend **336/337** with the same pre-existing `topic-sdgs` failure. `pnpm type-check` and eslint clean.

Commits: `b7b29a1b` (card + navigation plumbing), `12e55dbe` (first-entry scroll, consumption, regression test). Caveat: if the Learning Plan is already mounted in grid view when the card is clicked, the row is selected/highlighted but the scroll targets the stepper panel; first entry defaults to stepper.

## 12. Targeted Learning Plan blank-cell 422: repair re-ask shape fixed

Live symptom: selecting Learning Plan in scope and generating with the same prompt/books returned `Generated Learning Plan row 3 has an empty required cell "desired_learning_outcomes" (empty required cells cannot be saved); nothing changed. Retry generation.` The draft still has one empty baseline row, so row 3 is a generated row and is correctly a repair target; the failure was in the bounded repair re-ask, not in the guard.

Exact cause: the repair prompt never showed the required top-level object `{ "repairs": [...] }`; it described "one entry per requested cell" and showed the requested-cell array. `generateOnce` ran without `noCoercion`, so a bare array was template-coerced away, and `REPAIR_SCHEMA` only accepted the wrapped object. The prior live receipt already recorded this: `AI output failed validation: repairs — Invalid input: expected array, received undefined`.

Fix (`1b9c4ee1`, `3e65585d`):
- `REPAIR_SCHEMA` accepts the wrapped object, a bare entry array, or one entry; `normalizeRepairEntries` applies any of them.
- The repair prompt includes the literal wrapper example for the first requested cell.
- The repair call opts into `noCoercion: true` and `allowTopLevelArray: true`; bare-array parsing is repair-only. The generic parse boundary still rejects `["plan", {...}]`, preserving the malformed-annotation test.
- `verifyCoreCellOccupancy` is unchanged, the re-ask stays bounded to one call, and an unresolved cell still returns the exact field-specific 422.

Focused receipts: `ai-empty-generated-cell-repair` **10/10**, `ai-section-json-repair` **9/9**, `ai-exclusivity-output-guard` **6/6**, and the malformed-annotation boundary test **1/1**. ESLint clean. No live model call was made; retry the targeted Learning Plan run after deploy to confirm the row 3 DLO is repaired by the re-ask.

## 13. The repair was applied, then overwritten by the stale Week-1 object

The next live retry still returned the same 422, but the job events proved the repair succeeded first:

- Job `7bc47efb…`: `repaired: Filled 1 generated cell(s): learning_plan.3.desired_learning_outcomes` → then `failed: row 4 ... "desired_learning_outcomes"`.
- Job `e1bf3467…`: `repaired: Filled 2 generated cell(s): learning_plan.4.desired_learning_outcomes, learning_plan.4.content_area` → then `failed: row 5 ... "desired_learning_outcomes"`.

Cause: on the targeted segment path, `week1` was computed before `persistWithBlankCellRepair`. The helper repaired the suggestion, but passed the stale `week1` object unchanged; `persistFreshGenerationProposal` prefers `week1.suggestion` over its `suggestion` argument, so the pre-repair blank overwrote the repaired cell before the occupancy guard.

Fix `d7c0e7a7`: after the repair, rebind only `week1.suggestion` to the repaired suggestion; keep the original Week-1 report and do not re-run orientation. New regression test reproduces the stale composition, confirms the repaired value reaches the guard, and confirms the stale object still fails closed. Focused repair + Week-1 suites **28/28 pass**; lint clean.

Live targeted-path check after `d7c0e7a7`: disposable clone `qa-repair-1795862290946` (same prompt, 6 selected books, `mode:"segment"`, `includeKeys:["learning_plan"]`, `exclusiveBooks:true`) → job `fe7cc908cc2469ebf997faec` **done**, proposal `prop_a9ffc2f2a3212fec3f9ac2be`, 14 rows, row 4 `desired_learning_outcomes` populated. No `repaired` event was needed on this sample; the stale-Week-1 overwrite itself is pinned by the regression test. Clone deleted; source `cmwyup06w0002x9senft5wi4n` hash and `updatedAt` unchanged; no proposal applied.

## 14. Targeted Learning Plan scope now shows the same card

The card was previously attached only on exclusive full/auto runs. Targeted LP persistence passed `exclusiveBooks`/`priorityBooks` but omitted `attachSelectedBookOverride`, so no question was built and the frontend had nothing to render. Commit `dc412ebf` adds `targetedSelectedBookOverride({ exclusiveBooks, overrideTarget })` to both targeted persistence sites; the follow-up that answers an override still does not re-ask.

Live clone receipt (same prompt, 6 selected books, `mode:"segment"`, `includeKeys:["learning_plan"]`, `exclusiveBooks:true`):
- Clone `qa-repair-1795863466303`, job `dc9bf563ad545e4ec44a27bc`, **done**, proposal `prop_78a1e3560083ca94bac1edcd`, 14 rows.
- Repair event: `Filled 2 generated cell(s): learning_plan.3.desired_learning_outcomes, learning_plan.3.content_area.` — it did **not** fail after the repair, and the stale Week-1 overwrite did not recur.
- Proposal clarification: **9 targets**, rows `[0,1,2,5,7,8,9,11,12]`, so the existing card will render with pager + View week.
- Clone deleted; source hash and `updatedAt` unchanged; no proposal applied.

## 15. Intent-path card: the missing `enabled` flag, then live proof

The §152 P1 intent branch built the target question but its helper still required a
second `enabled` flag, and the callsite omitted it. Result: `targets: 0` even
though the finalized group had 23 review rows and 10 genuinely flagged weeks.
The unit test had passed `enabled: true` directly, so it could not catch the
callsite omission.

Fix `c23ccffb`: `attachSelectedBookOverrideQuestion` now self-gates on
`targetedSelectedBookOverride({ exclusiveBooks, overrideTarget })`; the callsite
passes no second flag. The test now calls the helper exactly as production does.

Live receipts on disposable clone `qa-repair-1795869434789` (source
`cmwyup06w0002x9senft5wi4n`, same 6 books, `exclusiveBooks:true`):

| Run | Scope | Job | Proposal | Targets |
| --- | --- | --- | --- | --- |
| Coordinated P0 | `learning_plan` + `course_outline` | `193c3f46bccd5d4784627e50` | `prop_59ab1f7dae22e65779770946` | 10 (`[0,1,2,3,4,5,7,8,10,11]`) |
| Intent before P1 fix | populated `learning_plan`, empty instruction | `f98e3760e92d75e9419d7394` | `prop_a60c7ffac97cd97d2678779a` | 0 |
| Intent after P1 fix | populated `learning_plan`, empty instruction | `a6cd306fa9fcc34fea91ad98` | `prop_6752b4a36dd8d141b5c50571` | 10 (`[0,1,2,3,4,5,7,8,10,11]`) |

Hydration check: `clarificationFromGroups` → 10 targets;
`getPendingClarificationForSyllabus` → 10 targets, same rows. Browser check as
`qa-instructor@cspc.edu.ph`: the SAM panel rendered **Unsupported selected
books**, pager `1 / 10`, and **View week**; clicking it changed the URL to
`?section=sec-loop-v-learning-plan`. Screenshot not committed.

Cleanup: 4 clone proposals deleted, clone deleted, source hash and `updatedAt`
unchanged (`2026-11-27T10:40:49.976Z`). No proposal applied.
