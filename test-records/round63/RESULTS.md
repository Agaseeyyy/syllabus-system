# §63 — REFORMAT VERIFICATION (#1) + ALREADY-SATISFIED OUTCOME (#2)

Date: 2026-11-20 · Repo HEAD at start `727654f0a1660a74c23431b4b3a407ef77f037a2`
(worktree `feature/user-book-selection` = local `main` = `Agaseeyyy/main` = VPS `main`).
DB `syllabus_catalog_prod_clone_20261103` (verified `backend/.env:16`).
Backend :5000 / frontend :3000 (both healthy, no restart needed). Cookies refreshed via
`/tmp/opencode/round63/refresh-login.mjs` before EVERY run; all HTTP used the
`Cookie:` header, never `-b`. Raw artifacts: `/tmp/opencode/round63/` (copied here,
cookies/node_modules excluded).

---

## PHASE 1 — VERIFY (user challenges the F1a claim; no source change)

User's verbatim challenge: *"i think we should test the 1 first becuause if i remember
correctly refomartting books works and not rejected at all"*.

### Reconstructed F1a instruction (from `test-records/fmt-final/F1-job.json` + `payload-F1.json`)

- Job `2b32794a897907a94dc9ab68` (fixture `cmwhd5bsz0000nysekudhr3ec`, refs cell canonical 4127 B)
- `mode=segment`, `includeKeys=["suggested_additional_references"]`
- `instruction` (verbatim): **"Suggest additional references using the selected books for this networking course."**
- `selectedBookIds`: `cmu1j4dr301c59g8kulxy52vj`, `cmtsgcsci0099cz8kcarsfxx9`, `cmu1n9c9007dof18kerh8ef83`; `withBookLookup=true`, `exclusiveBooks=true`
- Terminal: `operation_ready` "1 operation(s) validated in Suggested Additional References." → `validation_failed` → `failed` / `GENERATION_FAILED`; verbatim: "Generated update failed integrity validation: Group \"group_1\" could not be applied to the saved content: Formatting must select a unique phrase in the supplied text.."

Note: F1a is an **add-style** instruction ("Suggest additional references…"), not a reformat instruction.

### Phase 1 run ledger (4 runs, proposal-only; no applies)

| Run | Path | Instruction (verbatim) | Job | Terminal / reasonCode | Proposal groups | Verdict |
|---|---|---|---|---|---|---|
| R1a | segment refs, same fixture state, exact F1a verbatim | "Suggest additional references using the selected books for this networking course." (exclusive=true, 3 books) | `ef04d463940a93373845d5bd` | `failed` / `GENERATION_FAILED` — "Generated update failed integrity validation: Group \"group_1\" could not be applied to the saved content: Formatting must select a unique phrase in the supplied text.." | 0 | **CONFIRMED-REFUSAL** (exact F1a reproduction) |
| R1b | segment refs, natural-language reformat, canonical cell | "Restyle the references in proper format." (3 books, exclusive=false) | `9a17ef9cb810d37c3088d0fb` | `done` — repaired "Restored 2 verified library books…", "Normalized references to verified library records.", "Draft completed." | 1 (`prop_33c2aa6e9e93ceb260e89caf`, REGENERATE, canonical books `ul1/li9/Books1/ds1`) | **WORKS** (no refusal) |
| R1c | full mode (no section selection), natural-language reformat | "Restyle the references in proper format." (3 books, exclusive=false) | `ab55cd0dfc22d89bd01f9410` | `failed` / `GENERATION_FAILED`, `clarificationKind=full_mode_conflict`, `requiresClarification=true` — "The instruction reads as a suggested_additional_references-only change, but you chose a full-syllabus regeneration. Choose either the suggested_additional_references-only change or a full regeneration." | 0 | **PATH-DEPENDENT** (designed mode-conflict guard, not the formatting-integrity refusal) |
| R1d | segment refs, bounded ops/REFINE reformat | "Refine the wording of the references list so it reads more concisely, without changing the structure." (3 books, exclusive=false) | `457cc532417c6e18ba23e422` | `failed` / `INVALID_GENERATION` — "The requested selected books … could not all be added to Suggested Additional References. Already present: the existing lines. Still not added after repair: … Keep the present lines verbatim and add the missing selected books using the supplied verifiedCitations. Your saved content has not changed." | 0 | **PATH-DEPENDENT** (designed already-present/partial-fulfillment gate) |

R1d note: its "Already present: the existing lines" failure is the same product scenario Phase 2 converts to `ALREADY_SATISFIED`.

### OVERALL PHASE 1 VERDICT: **PATH-DEPENDENT / INSTRUCTION-DEPENDENT**

- The user's memory is **CONFIRMED for genuine reformat requests**: R1b ("Restyle the references in proper format.", references section in scope) produced a canonical proposal with **no refusal**.
- F1a's refusal **does reproduce verbatim** (R1a) — but only for its exact **add-style** instruction ("Suggest additional references using the selected books…") on an **already-canonical** cell, which generated a formatting anchor operation that failed the integrity guard. It is an artifact of that specific instruction/phrasing + already-canonical cell, **not** a product defect in reformatting books.
- **Direct answer to "does reformatting books work?"** — YES: a genuine reformat instruction works. The refusal is confined to (a) add-style "suggest additional references" instructions on an already-canonical cell (R1a/F1a), (b) full-mode with a references-only instruction (R1c — mode-conflict guard), and (c) bounded REFINE ops when the selected books are already present (R1d — partial-fulfillment gate).
- **Safe phrasing:** "Restyle the references in proper format." / "Format the books list properly." with the **references section in scope (segment mode)**. **Avoid** "Suggest additional references using the selected books…" on an already-canonical cell.

### UI surface enumeration (R1d candidate check)
- AI Copilot **Assist** tab: free-text instruction + scope selector + Books source toggle (the only reformat entry point; R1b path).
- AI Copilot **Books** tab (`SuggestedBooksPanel`): library search + "Add selected books to the syllabus as sources" only — **no reformat action**.
- Quick prompts: "OBE alignment", "Academic tone", "Map outcomes", "Balance assessments" — none reformat references.
- No additional user-facing reformat surface exists; no extra surface run warranted.

### Fixture safety
`cmwhd5bsz0000nysekudhr3ec` (TEST) temporarily unarchived, restored to `archived=true`
immediately after. `updatedAt` `2026-11-19T18:09:50.49`, refs 4127 B, cam 9349 B unchanged;
APPLIED 3 / REJECTED 3 unchanged; PROPOSED 4→5 (R1b's un-applied proposal, no apply made).
User draft `cmwox7n08000hlasezq433nj4` (created 2026-11-20, <24 h) untouched; all user-created
drafts off-limits. Screenshots `R1a…R1d-preview.png` (non-mutating; no Accept/Reject/Apply/dismiss clicks).

---

## PHASE 2 — ALREADY_SATISFIED (implemented, all gates green, live-verified)

### Design
- New `backend/src/modules/ai/generation/already-satisfied.js`: `detectAlreadySatisfied()`
  reuses `resolveCitationRegistry()` (which internally calls
  `citationLinesFromReferenceText()` for both canonical HTML-list and legacy
  plain-line cells, plus `matchesFormattedCitation`/`canonicalCitation`) to
  decide whether EVERY requested book is already cited in EVERY target section.
  Identity logic is NOT duplicated. On partial / not-cited / unresolvable it
  returns `null`, so the existing propose-the-remainder and refusal paths stay
  byte-identical. Any resolver error is swallowed (best-effort, never a new
  failure mode). `alreadySatisfiedError()` builds an `AppError` with
  `reasonCode = "ALREADY_SATISFIED"` and the count/section message.
- `backend/src/modules/ai/ai.service.js:1233` (after `selectionIntent` is built,
  before either engine runs): throws the above when the add request is already
  satisfied. Terminal plumbing is the existing `reasonCode` field — the
  controller catch (`ai.controller.js:93-101`) and `jobStore.publicView` already
  carry it; no new status/message channel is introduced.
- Frontend: `reasonCode` parsed by `getSyllabusGenerationJob` and threaded
  `hook → layout-assistant → AICopilotPanel → GenerationStatus`. `GenerationStatus`
  renders `ALREADY_SATISFIED` as a neutral `role="status"` card (CheckCircle2,
  `border-border bg-background/70`), **no** destructive `role="alert"` and no
  action buttons; the hook emits a neutral `toast.message` instead of
  `toast.error`. All other reason codes are unchanged.
- Message: "Already satisfied: 3 requested books are already cited in
  suggested_additional_references. No changes were needed." (colon used instead
  of the example's em dash to comply with the frontend anti-em-dash UI policy).

### Backend unit tests (`tests/ai-already-satisfied.test.js`, 7/7 pass)
all-already-cited canonical HTML → `{count,section}` + reasonCode/message;
legacy plain-line dual-format → same; partial (2/3) → `null`; not-cited → `null`;
no ids/sections → `null`; registry failure swallowed → `null`; no-proposal
invariant (`publicView` exposes no `proposal`/`result`, `requiresClarification=false`).

### Gates (verbatim)
- Focused suites (`ai-update-generation-pipeline`, `ai-citation-selection-refusals`,
  `ai-rubric-wrapper-fixes`, `ai-reference-html-shape`, `ai-already-satisfied`):
  **132 tests / 130 pass / 2 fail**; failing names = "Real Learning Plan fields
  append three distinct rows and reject unchanged regeneration without
  persistence", "RF01/RF02: reference generation grounds three additions and
  preserves adjacent lists; missing catalog evidence rejects" — both already in
  `test-records/retest-r12/final2-failures.txt`. `comm -23` NEW = **empty**.
- FULL backend suite (`npm test`): **1730 tests / 1685 pass / 38 fail / 7 skipped**.
  Failure-name diff vs baseline: `comm -23` NEW = **empty**; `comm -13` MISSING =
  **empty** (38/38 match).
- Backend eslint (3 changed backend files): exit 0, no warnings.
- Frontend `tsc --noEmit`: exit 0. Frontend focused vitest
  (`generation-status-selection.test.tsx`): **6/6 pass**. Frontend eslint (7
  changed files): 0 errors, 2 pre-existing `exhaustive-deps` warnings (verified
  against `git show HEAD` of the same file → same 2 warnings). Zero new.

### Live verify (1 run, TEST fixture, proposal-free) — `R2a`
- Fixture `cmwhd5bsz0000nysekudhr3ec` temporarily unarchived (restored after).
- Selected the 3 books already cited in the cell (`cmtsgcram001ccz8kdoq5xhao`,
  `cmu1n1xuj070pf18kt51p61mf`, `cmtsgcrse004mcz8k0iwfx8xc`); instruction
  "Add the selected books to Suggested Additional References.",
  `mode=segment`, key `suggested_additional_references`, exclusive=false.
- Job `d051d03cf71e60a6fc951e0a` → `failed` / **`reasonCode=ALREADY_SATISFIED`**,
  verbatim error: "Already satisfied: 3 requested books are already cited in
  suggested_additional_references. No changes were needed." 0 groups, no proposalId.
- Proposal count unchanged: APPLIED 3 / **PROPOSED 5 (before = after)** / REJECTED 3.
- Playwright (`R2a-live-card.png` / `.json`): resumed the terminal job in the real
  UI, opened SAM; `role="status"` neutral card with the verbatim message visible;
  `role="alert"` count **0**; Accept/Reject/Apply buttons **0**. No clicks on
  Accept/Reject/Apply/dismiss.
- Normal add still works: code-level — `detectAlreadySatisfied` returns `null`
  for not-cited/partial (unit tests), so the unchanged engines still produce a
  proposal; no extra live run used.
- Fixture restored to `archived=true`, `updatedAt` `2026-11-19T18:09:50.49`,
  refs 4127 B / cam 9349 B unchanged. User drafts untouched.
