# B4 — Operations-shaped proposal review rendering (§64) — 2026-11-20

HEAD `5d1f4343` (worktree = main = remote = VPS at round start). DB `syllabus_catalog_prod_clone_20261103` (verified `backend/.env:16`). Backend :5000 (healthz 200) / frontend :3000 (200). Cookies refreshed before EVERY run via `refresh-login.mjs`; all HTTP used `Cookie:` header, never `-b`. Artifacts raw in `/tmp/opencode/b4/`, archived here (cookies.txt excluded by `.gitignore`).

## FIXTURE + BUDGET

- TEST fixture: `cmwhd5bsz0000nysekudhr3ec` (IT 1211, created 2026-11-15 by qa-instructor, archived=true). Un-archived for the round, restored `archived=true` at the end. It is the ONLY §59-§63 TEST fixture present in this clone.
- OFF-LIMITS: user draft `cmwndkqd80001x5sed52z5jsp` is absent from this clone; the only other syllabus `cmwox7n08000hlasezq433nj4` (created 2026-11-20 11:53) was NEVER opened, generated on, or applied to — `updatedAt` unchanged at `2026-11-20T11:53:36.824Z`, its PROPOSED `prop_9898441592fc0318e8a7b329` untouched (see `db-final.txt`).
- Runs used: Phase 1 = 1 (OPS1, done, 72-value REFINE proposal). Phase 3 = 2 (OPS2 refine replay → honest `INVALID_GENERATION` "did not change the selected content", no proposal; STD1 standard reformat → done). Total 3 generation submissions, within budget (Phase 1 ≤2, Phase 3 ≤2). Apply probes: 1 UI accept + 1 idempotent replay curl.

## PHASE 1 — REPRODUCTION (verbatim)

OPS1 job `44098d659f1ff4af54c766da` → `done`, proposal `prop_fca787c0206d92452d61d07a`, contractVersion 3, 1 group (`group_1`, operation REFINE, target `course_assessment_measures`, authorization.mode `document_operations`). Stored `changes.values` length 72; each value `{operationId, value:<string>}`; `metadata.operations` length 72 with `location.before.path`. Pending endpoint HTTP 200, 1 proposal, raw `changes` dict with 72 values (`pending-after-OPS1.json`).

Reload-hydration Playwright probe (`PHASE1-OPS2-preview.json`, screenshot `PHASE1-OPS2-preview.png`):

```
badgeTexts=["Review 1"]
reviewButtons=1
reviewSections visible
URL_AFTER=...&section=sec-vars-ix-course-assessment-measures
acceptButtons=["Accept all (1)"]
DOM: badges ['Review 1'], accept ['Accept all (1)'], panelCount 0,
     tableCount 4 (saved cell only), objectObject 0, console errors []
```

What the user saw: the top-bar badge says **"Review 1"**, the SAM panel says **"1 section suggestion ready"** with **"Review sections"** and **"Accept all (1)"**, navigation lands on the target section — but **no review card, no Current/Suggested diff, no Accept/Reject field buttons** appear. The proposal is countable and globally acceptable yet individually unreviewable. (Screenshot: saved rubric tables with a focused field card, zero diff panels.)

### Exact shape mismatch (file:line)

1. `frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts:69-70` (pre-fix): `else if (group.changes && typeof group.changes === "object") preview[section] = group.changes as SyllabusContents[string];` — assigns the raw `{values:[...]}` object as the section preview.
2. `frontend/src/modules/syllabus/utils/mappers/ai-suggestion-merge.ts:...` `filterSuggestionToAiCopilotEligibleSections` → `hasAiContentChanges` (`ai-field-content.ts`): `if (!Array.isArray(suggested)) return true` — so the object survives the filter and the badge counts it (per section).
3. `frontend/src/modules/syllabus/components/draft/draft-section-helpers.ts:65-105` builds `SectionAiBindings.pendingForSection` from that object; `operations` comes from `groups[0].metadata.operations`.
4. `frontend/src/modules/syllabus/components/editor/variable-section-editor.tsx:36` gates the review card on `typeof sectionAi.pendingForSection === "string"` — an object fails, so the editor renders the ordinary `ClickToEditField` instead of `SectionAiDiff`. This is why the diff/card vanished.
5. Backend verbatim snippet (from `pending-after-OPS1.json`): group `changes = {"values":[{"operationId":"op_3fe387a5-...","value":"Computes all subnets, masks, and host ranges correctly and applies them to every interface."}, ... 72 total]}`. Standard proposals (`STD1`, §63 R1b) instead carry `changes: "<p>…</p>"` (string) or loop-row arrays.

### ALL frontend consumers enumerated (grep)

- `use-draft-syllabus-ai.ts` — `deriveSuggestionPreviewFromProposal` (:48-74), poll-success fallback (:519), reload hydration (:678), `pendingAiByKey`/`pendingSectionCount` (:190-216, :1088), accept-all group selection (:979-991), per-field accept (:769-795).
- `ai-suggestion-pick.ts` `pickEditableSuggestionKeys` / `filterSuggestionToAiCopilotEligibleSections` (:24-52).
- `ai-suggestion-merge.ts` `mergeAiSuggestion` / `hasAiAuthoredContent` (fallback apply paths).
- `draft-section-helpers.ts:57-106` `buildSectionAiBindings` (`pendingForSection`, `operations`, `reviewWholeField`, `authorizedNodeIds`).
- `variable-section-editor.tsx:36-72` and `loop-section-editor.tsx:142` (`SectionAiDiff` mounting).
- `section-ai-diff.tsx`, `rich-text-ai-diff.tsx`, `rich-text-structure-diff.tsx`, `section-ai-diff-grid.tsx`, `section-ai-diff-parts.tsx` (diff/card rendering).
- Badge/count: `workspace-header-ai-toggle.tsx:30` (`Review N`), `copilot-ready-banner.tsx:31` (`N section suggestion(s) ready`, `Accept all (N)`), `draft-syllabus-layout.tsx:326,380-387`.
- `fetch-pending-proposals.ts` (pending endpoint data layer).
- `draft-section-helpers.ts:100` reads `groups[0].changes.edits` (legacy per-node shape) — unaffected by ops shape.
- Apply action `apply-ai-update.action.ts` calls the backend by `proposalId`/`groupIds` only — it never sends browser `changes` — so apply is structurally independent of this fix.

## PHASE 2 — ONE SHARED ADAPTER (Option B)

Chosen boundary: **frontend adapter at the single preview-derivation wrapper**, `deriveSuggestionPreviewFromProposal` in `use-draft-syllabus-ai.ts`, delegating to one new pure utility `toReviewChanges()` in `frontend/src/modules/syllabus/utils/mappers/ai-proposal-review.ts`. Rationale: (a) apply reads the DB row by proposalId/groupIds (`apply-ai-update.action.ts`), so a presentational transform cannot affect it — stored row untouched by construction; (b) the SAME wrapper is used by both the reload-hydration path and the in-session poll fallback — a backend pending-endpoint adapter (Option A) would fix only reload and leave the second consumer broken, and would need current draft contents plus duplicated operation application inside the backend; (c) conversion is lossless and offline-proven against the backend's own output.

- `applyOpsToSectionHtml(currentHtml, values, operations)` — for each `{operationId, value}`: resolve `metadata.operations[].location.before.path` (or after/direct path) and write the new text into the parse5 tree, then `serialize`. Whole-cell `{text}` values are used verbatim. Unresolvable values are skipped (never render a raw object). Multi-group same-section edits accumulate over ONE parse in group order.
- `toReviewChanges(proposal, currentContents)` — ops-shaped groups → section string; all standard/legacy shapes passed through byte-identically (APPEND/newRows, string, row arrays, legacy object).
- Offline proof (`proto-apply.cjs`): applying OPS1's 72 values at their saved paths produced a **9333-char string byte-identical to the backend job result's `result.suggestion.course_assessment_measures`** (`applied 72 missed 0, equal true`). V1 whole-cell `{text}` case verified separately (`proto-v1.cjs`): `{text}` is the canonical cell; rich `marks` remain apply-only.
- Count rule (documented, unchanged): "Review N" counts **reviewable sections** (`Object.keys(pendingAiByKey).length`), exactly as for standard proposals. A 72-cell ops proposal is ONE card containing up to 72 before→after cell diffs (no per-cell count inflation, no UI blowup). Standard proposals keep identical counts.
- Files changed: new `frontend/src/modules/syllabus/utils/mappers/ai-proposal-review.ts`; `use-draft-syllabus-ai.ts` (wrapper delegation + 2 call sites now pass `form.getValues("contents")`); new `frontend/test/ai-proposal-review.test.ts` (8 tests); `frontend/test/ai-operation-review.test.tsx` (+1 component test). No backend, schema, config, ai_config or migration changes.

## GATES (verbatim)

- Focused backend (`ai-update-generation-pipeline`, `ai-citation-selection-refusals`, `ai-rubric-wrapper-fixes`, `ai-reference-html-shape`): `tests 125 / pass 123 / fail 2 / skipped 0`; the 2 failures are the known baseline pair (`Real Learning Plan fields append three distinct rows…`, `RF01/RF02: reference generation grounds three additions…`) — **zero new** (`focused-failnames.txt`).
- Full backend: `tests 1730 / pass 1685 / fail 38 / skipped 7`; failure-name diff vs `test-records/retest-r12/final2-failures.txt` = **0 NEW / 0 MISSING** (`full-failnames.txt`).
- Frontend tsc: `TSC_EXIT=0`.
- Focused vitest: `Test Files 2 passed (2) / Tests 21 passed (21)`.
- Frontend eslint (4 changed files): `0 errors, 2 warnings`; both warnings are pre-existing `syllabi.standardsRevision` exhaustive-deps warnings verified byte-identical at HEAD (line numbers shifted only).
- Full frontend vitest: `253 tests / 252 pass / 1 fail` — the single known pre-existing `topic-sdgs.test.tsx > Selections preselects SDGs…` failure.
- Backend eslint: no backend files changed → zero new.

## PHASE 3 — LIVE PROOF

1. Ops proposal renders: `PHASE3-OPS-preview.json` / `.png` — badge `Review 1`; buttons `["Accept","Accept all (1)"]`; `panelCount 130`; `objectObject 0`; console errors `[]`. Screenshot shows grouped rubric cells with red CURRENT / green SUGGESTED per cell (72 edits), centered titles preserved.
2. Accept end-to-end: `PHASE3-ACCEPT-accept.json` — after clicking the field "Accept": badge back to `SAM`, `diffPanels 0`, editor shows applied content, console errors `[]`. DB: proposal `APPLIED`, `appliedGroupIds ["group_1"]`, `updatedAt 2026-11-20T14:00:07.777`; draft `updatedAt 2026-11-20T14:00:07.715`, `course_assessment_measures` 9333 chars (= backend suggestion). Direct replay POST of the same apply returned **HTTP 200** `{"message":"AI update already applied.",…}` (`replay-apply-body.json`).
3. Standard regression: STD1 `prop_de86dada6d8f6b00012f408c` (contractVersion 2, REGENERATE, `changes` string 2859 chars) — `PHASE3-STD-preview.json` / `.png` and `PHASE3-STD-shapes.json`: badge `Review 1`, buttons `["Accept","Accept field","Accept all (1)"]`, `reviewPanels 4`, `strongBooksCount 1`, `listEnvelopes 2`, `objectObject 0`, console errors `[]` — matches §63 R1b baseline counts exactly (`R1b-preview.json`: reviewPanels 4, strongBooksCount 1, listEnvelopes 2).
4. User drafts untouched — see `db-final.txt`.

## FINAL STATE

TEST fixture restored `archived=true`; its only mutation is the authorized Phase 3 apply (expected). No config/ai_config/migration change. No pushes or deploy performed in this record; code/records/docs commits and deploy are the parent's step.
