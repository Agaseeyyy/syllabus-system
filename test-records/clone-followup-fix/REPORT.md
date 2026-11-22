# Clone follow-up fix — 2026-11-22 (ITA 315 user syllabus shape)

Repo HEAD at start `b30ea865`; clone `cmwr92abv00017useulr8rafz`; source draft
`cmwpebpk50002llsenicbemes` remains READ-ONLY (no applies, all proposals PROPOSED).
Backend `:5000`, frontend `:3000`, DB `syllabus_catalog_prod_clone_20261103`.

Findings reproduced in `test-records/clone-verify-2026-11-22/REPORT.md`; not re-derived.

## Per-fix diff

### 1. C1/M3 — model-attached candidate evidence

`backend/src/modules/ai/references/topic-citation-planner.js`
- Added `mergeVerifiedCatalogFields(candidate, verified)` (fills ONLY missing
  fields from a verified catalog record: description, subtitle, rawData/ToC,
  authors, URLs, tags, year/publisher/ISBN) and `loadCatalogRecordsById()`.
- Week-gap replay pool is resolved by id before the shared §76 selector, so
  every replayed candidate carries the same full evidence set as the selected
  phase.
- §78 selected-phase enrichment now resolves the verified record by id from
  the catalog DB when the request-local evidence snapshot does not contain it.
  No policy/grading change; no fabricated content.

`backend/tests/ai-week-gap-discovery.test.js` — new C1 payload regression: Case
Studies id `cmu1poagp0c6lf18kcsys135p`, citation-shaped proposal, empty retained
store, verified DB record with description; asserts the judge receives a
`catalog_description` window and that the evidence gate still refuses it.

### 2. C3/M8 — Week 17 references

`backend/src/modules/ai/generation/fresh-generation-proposal.js`
- The §78 blank-overwrite guard now covers a POPULATED baseline references cell
  in both `mergeRegeneratedRow` and `verifyCoreCellOccupancy`. Blank baseline
  references (empty/care weeks) and new rows stay blank; explicit removal
  (remove/delete/clear/blank/empty) still wins.

`backend/tests/ai-m8-regenerate-preservation.test.js` — new tests with the exact
live 224-char Week 17 Sułkowski reference: preserved byte-for-byte by the merge
and the guard, explicit removal still blanks, new rows keep blank references.

### 3. Clarification card copy

`shared/schemas/topic-citation.schema.ts` — optional `selectionSource:
"candidate" | "instructor"` + `noInstructorSelection` on `ClarificationSchema`.
`backend/.../reference-postprocess.js` — both partial and zero-match questions
carry the flag; `mergeUnsupportedSelectionQuestions` preserves it (the live C1
flag was dropped here); genuine instructor selections stay `"instructor"`.
`backend/.../proposal-service.js` — flag survives reload via group hydration.
`frontend/.../clarification-card.tsx` — candidate source renders
"Not all candidate books could be included" and "No verified citation could be
proposed" instead of the false "selected books" copy.
`frontend/test/clarification-card.test.tsx` + `backend/tests/ai-m3-zero-match-question.test.js`
cover both copy paths and flag propagation.

## C1 evidence proof

Before (`C1-before-job.json`): `gateDiagnostics` had 9 entries, none for Case
Studies; `clarification.bookIds = [cmu1poagp0c6lf18kcsys135p]`; event said
"1 selected book could not be supported".

Offline regression (new test): judge receives
`evidenceBasis: "catalog_description"` with the description resolved by book id
from the verified catalog record; 0 assignments (gate unchanged).

## C3 Week 17 references

- Before (`C3-before-rowdiff.json`): `refsPopulatedToBlank` = Week 17, 224 chars.
- After live L2 (`L2-C3-rowdiff.json`): `refsPopulatedToBlank: []`,
  `blankedAnyField: []`, 13/13 rows, 0 rowId changes, Week 17 references
  byte-identical at 224 chars with content/outcomes/SDG preserved.

## Card copy

Before: "Not all selected books could be included" with `selectedBookIds: []`.
After: "Not all candidate books could be included" for
`selectionSource: "candidate"`; genuine instructor selections keep the original
wording. Live L1 clarification now carries `selectionSource: "candidate"`.

## Tests / gates

- Focused backend: `ai-week-gap-discovery` 29/29 (new C1 test),
  `ai-m8-regenerate-preservation` 8/8 (new C3 tests),
  `ai-m3-zero-match-question` 4/4 (new flag test),
  plus `ai-citation-selection-refusals`, `ai-topic-citation-contract`,
  `ai-update-endpoints-and-versioning`, `ai-update-generation-pipeline`,
  `ai-operation-references`: 268/270 pass; the 2 failures
  ("Real Learning Plan fields append three distinct rows…", "RF01/RF02:
  reference generation grounds three additions…") are both in the R12 baseline
  `final2-failures.txt`.
- FULL backend (`pnpm test`): 1830 tests, 1785 pass, 38 fail, 7 skipped.
  Failure-name diff vs `test-records/retest-r12/final2-failures.txt`:
  **zero new / zero missing** (38 = 38). Verbatim: `backend-full.log`,
  `backend-failures.txt`.
- Backend eslint on changed files: 7 errors before the final cleanup, 6 after —
  all pre-existing on HEAD, proven by linting HEAD blobs via
  `eslint --stdin --stdin-filename` (`exampleContent` ×4 + `no-useless-assignment`
  in `reference-postprocess.js`, `no-unsafe-finally` in `topic-citation-planner.js`).
  **Zero new.**
- Frontend: `pnpm type-check` clean; focused `vitest run test/clarification-card.test.tsx`
  7/7; `eslint` on the two changed frontend files clean. Full vitest 264/265: the
  single failure (`topic-sdgs.test.tsx` "Selections preselects SDGs…") is in
  untouched code and reproduces in isolation — pre-existing/flaky, not from this
  change. Full-repo eslint errors are all in untouched files (login form,
  placement fields, deadline badge).

## Live verify (clone, no applies)

5 runs used (≤6 budget). One submit-time 401 and one mid-poll cookie expiry (L3)
occurred before/after job creation; auth was refreshed, L3 job state recovered by
direct poll, no extra generation was submitted for it. All proposals PROPOSED;
source draft never edited.

| Run | Job / Proposal | Result |
|---|---|---|
| L1 attempt 1 | `279b63f5efb0b0999caa5e1c` / — | `INVALID_PLAN`, `requiresClarification: true` (model/plan variance); no proposal |
| L1 attempt 2 | `911de7903d256b480bffa533` / `prop_81ad7f962cea674da6cfcec0` | done; exact instruction; 5 evidence pairs; 0 supported; `clarification` now carries `selectionSource: "candidate"`, `noInstructorSelection: true`; event says "1 candidate book could not be supported". No fabricated citation. |
| L2 | `0bdfd40b0830ca41a8cd879a` / `prop_ebe1a094f6eaf93e18169213` | done; `REGENERATE`; 13/13 rows, 0 rowId changes, `refsPopulatedToBlank: []`, **Week 17 refs 224 chars byte-identical** (`L2-C3-rowdiff.json`) |
| L3 | `7037585e801732b523a4c2d3` / — | `INVALID_PLAN`, `requiresClarification: true`, prompt verbatim unchanged from prior verification; no proposal |
| L4 | `9fcb6363a953e367513df08d` / `prop_550dd245a43b9ff77132ceb1` | done; `citation_plan: 1 complete`; Case Studies cited at rowIndex 3; no clarification (one TTFB repair, unchanged outcome) |

Artifacts: `L*-payload.json`, `L*-submit.json`, `L*-job.json`, `L*-proposal.json`,
`L*-meta.json`, `L2-C3-rowdiff.cjs`, `L2-C3-rowdiff.json`, `live-run.cjs`,
`refresh-login.mjs`, `cookies.txt`, `fixture-clone-draft.json`.

### Browser UI (after deploy, clone `?mode=edit`)

A UI-triggered C1 request (scope `V. LEARNING PLAN`, exact instruction, 6th and
final run) produced the new card verbatim:

- "Not all candidate books could be included"
- "No verified citation could be proposed. Case studies in needs assessment was
  not supported by evidence for the requested week, so it was left out."

Screenshots: `browser-c1-card.png` (card + panel), `browser-c1-grid.png`,
`browser-probe2.png`, `browser-sam-open.png`; DOM text `browser-c1-body.txt`,
console `browser-c1-console.json`. 0 application errors; Lit dev warnings only.
This UI run also produced 0 supported citations (same judge variance), so the
Week 6-7 References cell still shows "Click to enter References..." in the saved
draft; the verified Case Studies citation exists only in the L4 API proposal
(`rowIndex 3`), and this app has no side-by-side diff view for API proposals.
No apply was performed; source draft md5/updatedAt identical before/after
(`source-after.json` vs prior `source-before.json`).

## Deploy + git invariant

- Code/tests commit `3a374796` (`fix(ai): deliver full evidence …`).
- Records/handoff §79 commit `4a65bfd7`
  (`docs: record clone follow-up fixes, gates and live verification (§79)`).
- Parent local `main` fast-forwarded to `4a65bfd7`; pushes:
  `b30ea865..4a65bfd7 main -> main` and
  `b30ea865..4a65bfd7 feature/user-book-selection -> feature/user-book-selection`.
- Verified equality at deploy: feature worktree HEAD = parent local `main` =
  `Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD =
  `4a65bfd71db80bbc48c2daa87bc19326e0c551a4` (this docs-only artifact commit is
  a strict fast-forward on the same line).
- VPS (`my-oracle-vps`): pm2 `syllabus-system` id 3 ONLINE,
  `/api/v1/book-lookup/healthz` 200, frontend 200.
- No `ai_config`, no migrations, no history rewrite, no force push. Verbatim: `DEPLOY-VERIFY.md`.

## Caveats

- **Judge variance:** L1 still produced 0 supported citations on this run (the
  earlier §78 fixture scored `1 complete` with the same Case Studies book), and
  L1 attempt 1 was an `INVALID_PLAN`. Assertions target structure/honesty and
  evidence delivery, not a specific verdict. The offline C1 test is the
  deterministic proof that `catalog_description` now reaches the judge.
- **Gate diagnostics:** a refusal via `semantic_judgment` carries no deterministic
  gate reason; Case Studies therefore need not appear in `gateDiagnostics`. The
  proof of assessment is the new offline test (description basis delivered to
  the judge), and the live honest candidate flag/event.
- **M5 is prompt-only:** L3 carries the actionable clarification prompt but no
  new card kind; unchanged by this work.
- **UI card:** the copilot's clarification is UI-local to a browser-triggered
  job; the API-generated L1 clarification is persisted on the proposal but not
  automatically rendered by the panel. Browser proof uses a UI-triggered run or
  the component test (see browser artifacts).
