# §150 — Unified book-exclusivity contract + generated-cell repair (implementation + live proof)

Date 2026-11-27. Base `23cf2171` (§149 docs); HEAD after two revertible commits `aa710596`. **No new env flag / kill switch** (the §148 switch stays removed). Clones only; source draft `cmwyup06w0002x9senft5wi4n` hash `857b905f…6a0f1` unchanged; no proposal applied; keys masked.

## 1. Headline numbers

| Metric | Result |
|---|---|
| Exclusive full/auto non-selected citations (LP + suggested) | **0** (baseline §149: 6–8) |
| Exclusive LP-only non-selected | **0** (LP-only was already clean; regression held) |
| Control `exclusiveBooks:false` non-selected | **7** in 15 LP lines — breadth unchanged |
| Full/auto citation coverage, exclusive | 2/13 LP rows (15.4%), 6 LP lines + 3 suggested lines, all on selected books |
| Control coverage | 11/15 LP rows (73.3%) |
| Empty-cell repair re-asks | 1 live (R3), failed JSON shape → field-specific 422; 5/5 offline repair tests pass |
| Focused backend tests | **101/101 pass** (§150 suites + neighbouring citation suites) |
| Clones / live runs | 4 clones created, 4 + 1 repeat runs, 4 deleted, `:5001` stopped |

## 2. Commits and code changes

**Commit 1 `2bea8adf` — unified exclusivity contract**

- `backend/src/modules/ai/references/topic-citation-planner.js:513-518` — one `bookAllowedBySelection` predicate built from `priorityBookIds` + the newly passed instructor records, reused at `:585`, `:785`, **`:1389` week-gap pool**, **`:1625` relaxed pool**, `:1827-1828`, `:1944`.
- `:1264` — `weekGapApplicable = !exclusiveBooks && (...)`: rescue is off for every exclusive run; an uncovered week is an honest refusal.
- `backend/src/modules/ai/generation/reference-postprocess.js:978` — accepts instructor `selectedBooks`; `:1150` forwards them as `exclusiveSelectedBooks` (NOT the existing `selectedBooks` key, which is the week-add model-proposal pool and would disable priority/catalog-assisted rounds).
- `:1324-1378` — `assertExclusiveReferenceSections`: extracted canonical guard shared by the operations finalizer (`:1403`) and the fresh boundary. Uses `formatCatalogBooks`/`parseCatalogEntries`/`matchesFormattedCitation`, `resolveCitationRegistry`, `quoteRefusalLine`, `selectedTitleFor`, `formatPermittedTitles` — no new identity logic.
- `backend/src/modules/ai/generation/fresh-generation-proposal.js:210-262` — `assertExclusiveFreshGenerationOutput`: covers every reference-bearing string section (incl. `suggested_additional_references`) and every weekly LP cell; prior lines and identity-preserving restyles are retained, only NEW non-selected identities rejected with a named-line 422 (`reasonCode: EXCLUSIVE_BOOKS_NEW_REFERENCE`, `data.section/rowIndex/field/citation/bookId`). Called at `:451`, before proposal creation.
- `backend/src/modules/ai/ai.service.js:1497-1500` — one `citation_selection` job event echoing effective `exclusiveBooks` + selected ids; `:1870`, `:2229`, `:2394` pass exclusivity to all fresh-persistence call sites.

**Commit 2 `aa710596` — empty-row repair**

- `backend/src/modules/ai/generation/blank-cell-repair.js:24-121` — `findBlankGeneratedCells` (generated rows at index ≥ baseline length only), `buildRepairRequest`, `applyRepairValues`, `repairBlankGeneratedCells`: **one** bounded re-ask for only the missing cells; off-target/extra/blank values ignored; always logs request/success/unresolved.
- `backend/src/modules/ai/ai.service.js:266-294` — `persistWithBlankCellRepair` wraps all three persistence calls (`:1870`, `:2229`, `:2394`) with the existing `aiQueue` + `generateOnce` + zod validation path (4k token cap, temperature 0).
- `backend/src/modules/ai/generation/fresh-generation-proposal.js:169-180` — generated-row blanks now return a field-specific 422 (`EMPTY_GENERATED_CELL`, `data.section/rowIndex/field`) and are **always logged**. Populated-baseline repair (`:164-168`) unchanged.

## 3. Enforced contract

1. **No non-selected identity may be introduced** into any citation pool — main, week-gap, relaxed, oracle — when `exclusiveBooks` is true; `weekGapApplicable` is false for those runs.
2. **No non-selected identity may be persisted** — at the fresh-generation choke point, for both free-text reference sections and LP citation cells; prior/restyled lines are exempt, new lines must match a selected catalog record by canonical formatting or registry identity.
3. **No blank required cell on a generated row** may reach the draft: one bounded re-ask fills only that cell; otherwise a logged field-specific 422 names section/index/field. Populated saved cells still repair from the baseline, never from the model.

## 4. Focused tests

| Suite | Result | What it pins |
|---|---|---|
| `ai-exclusivity-output-guard.test.js` (new) | 5/5 | LP + suggested_new_line 422; prior/restyle retention; exclusive-false unchanged; named-line data |
| `ai-week-gap-discovery.test.js` | 31/31 (29 old + 2 new) | rescue OFF for exclusive (0 non-selected, 0 searches); control still discovers/installs |
| `ai-citation-unified-chain.test.js` | 10/10 | instructor records forwarded as `exclusiveSelectedBooks`, `selectedBooks` contract untouched |
| `ai-empty-generated-cell-repair.test.js` (new) | 5/5 | blank `assessment_tasks` at index 1; single re-ask; persistent-blank 422 + log; baseline repair; off-target repairs ignored |
| `ai-book-selection-priority`, `ai-no-reviewable-changes-fix`, `ai-m8-regenerate-preservation`, `ai-reference-count` | 60/60 | no LP-path or merge regression |
| All of the above together | **101/101** | — |
| Broader citation sweep (5 suites) | 189/191 | 2 failures (`missing reviewer checks…`, `full generation starts references…`) are byte-identical on base `23cf2171` — pre-existing, not introduced |

Offline suites need `EVIDENCE_ORACLE_ENABLED=false` because `backend/.env` sets it true while the fixtures block network; this is a pre-existing harness condition, also present at base.

## 5. Live receipts (clones, oracle off, ≤5 runs, no applies)

| Run | Flags | Job / proposal | Cited ids | Non-selected | Coverage |
|---|---|---|---|---|---|
| R1 full/auto | `mode:full, auto:true, withBookLookup:true, exclusiveBooks:true`, 4 ids, `instruction:""` | `d0fbc2cae129068980d5e441` / `prop_11099397bf47784a6f4005a3` | HTML `cmuvx29…`, Git `cmv475i8…`, JavaScript for Web Dev `cmtt1clb…`; JavaScript 2021 unsupported → refusal | **0** in 6 LP lines + 3 suggested lines | 2/13 LP rows (15.4%) |
| R2 LP-only excl | `mode:segment, includeKeys:[learning_plan], exclusiveBooks:true` | `7926168ab60a4db145997878` / `prop_44d26a937cb3b751207b3783` | HTML, Git | **0** in 4 LP lines | 4/13 (30.8%) |
| R3 control (first) | same but `exclusiveBooks:false` | `5b312afe6c070617b3cd6601` / none | — | — | **Failed** `EMPTY_GENERATED_CELL`: row 9, `desired_learning_outcomes` |
| R4 empty-draft LP-only | `mode:segment`, empty instruction, exclusive true | `04a5e8752e9e3fb7f0a8c4bf` / `prop_2ef7aef4039250328a6a1c29` | selected only | **0** in 5 LP lines | 3/12 (25.0%) |
| R3b control repeat | clone reset, exclusive false | `1e0ca2e73e9f633ffe11d0a4` / `prop_ff7f22722ea1b5a92d0c1bf6` | 8 selected + 7 non-selected in 15 LP lines | **7** | 11/15 (73.3%) |

**Empty-cell receipt (R3):** clone log lines 209–214 — `empty-row repair requested for learning_plan[8].desired_learning_outcomes` → one re-ask → `AI output failed validation: repairs — Invalid input: expected array, received undefined` → `repair left unresolved` → job failed with `reasonCode EMPTY_GENERATED_CELL`, message naming `Learning Plan row 9`, field `desired_learning_outcomes`. No arbitrary blank was accepted. R4 produced no blank cell, so its repair path was not triggered live (offline tests cover it).

**Observability:** all 5 jobs carried the new `citation_selection` event with `effective exclusiveBooks` and the 4 selected ids.

## 6. Deploy state

- `git push Agaseeyyy HEAD:refs/heads/fix/concept-match-judge-tier` and `HEAD:refs/heads/main`: FF `23cf2171 → aa710596` for both; remote verified at `aa710596`.
- Parent repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system`: `git fetch Agaseeyyy main && git merge --ff-only Agaseeyyy/main` → `aa710596`.
- Parent `:5000` runs under a `node --watch server.js` supervisor (PID 8918); the merge triggered an automatic restart at 20:46:59 (new child PID 714212). `GET /api/v1/book-lookup/healthz` → **200** `{"ok":true,"status":"healthy"}`. A second plain `node server.js` would collide with the supervisor, so the supervisor restart was kept.
- Push to `main` triggers prod auto-deploy; no manual prod action taken. Flags unchanged.
- Cleanup: `:5001` stopped; 4 clones (`cmwyysnmj…`, `cmwyysnnq…`, `cmwyysnoi…`, `cmwyysnp9…`) deleted; source draft hash/`updatedAt` unchanged; off-limits ids never written; no proposal applied.

## 7. Exact undo

```
git revert aa710596   # commit 2: empty-row repair + field-specific 422
git revert 2bea8adf   # commit 1: unified exclusivity contract
```
Revert in that order; each is a single revertible commit.

## 8. Caveats / unproven

- Coverage drop is real and intentional in exclusive runs: R1 cited 2/13 weeks vs 11/15 in the control. Selected books with no supporting evidence yield honest empty cells, not substitute books.
- `options.selectedBooks` could not be overloaded in the planner (it is the scoped week-add proposal pool and would skip priority assessment and catalog-assisted rounds); instructor records are passed as `exclusiveSelectedBooks` instead.
- The user's original failing row/field remains unrecoverable (the failed row is not persisted); R3 supplies a concrete live failing row/field for the same mechanism.
- The shipped repair re-ask is only as good as the model's JSON-shape compliance; on failure it falls through to the always-logged field-specific 422 rather than accepting a blank.
- Two broader-suite failures are pre-existing (verified on base); offline fixtures need the oracle env override.
