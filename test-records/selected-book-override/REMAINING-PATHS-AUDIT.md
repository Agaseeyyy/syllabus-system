# §154 remaining selected-book override paths — live audit

Date: 2026-11-28. Repo HEAD: `14c9cee5` (runtime code `c23ccffb`). Audit only:
no runtime, test, migration, env, or user-data change in this commit.

Source draft: `cmwyup06w0002x9senft5wi4n` (read-only baseline). Every run used a
disposable `qa-audit-*` clone. No proposal was applied. QA account:
`qa-instructor@cspc.edu.ph`. Live backend: `http://127.0.0.1:5000` (parent
checkout also at `14c9cee5`).

## 1. Answer first

The blanket suspicion ("populated LP + non-empty instruction goes through
`runAuthorizedUpdatePath` and shows only the generic card") is **partly false
and partly true, but not a defect**:

- It is **false** that every instructed LP run takes that path. An explicit
  add-to-references instruction was classified as a section regeneration and
  went through the targeted fresh path: **7 targets**, per-week card `1 / 7`.
  Coordinated (LP + outline) and full/auto regenerations also produced the
  per-week card (`10` and `7` targets).
- It is **true** for a bounded reference append. A named-week append ("add all
  selected books as references to the Week 9 row only") went through
  `runAuthorizedUpdatePath`, produced a **set-level** `unsupported_selection`
  question with **0 targets**, and the UI rendered the generic "Partial
  citation question" card. `getPendingClarificationForSyllabus` returned the
  same question with `targets: []`. That is the correct card for an explicitly
  bounded request: the instruction carries the week and **Include anyway**
  re-runs it with the book-level override. A per-week card would be optional
  hardening, not a correction.
- The earlier "topic update" instruction also went through
  `runAuthorizedUpdatePath`, but it produced **no card at all**: the request
  was executed as bounded DLO cell edits, no reference review was created, so
  there was nothing to override. That is not the suspected card gap; it is a
  non-citation edit.

The bounded append path therefore uses the existing generic
`unsupported_selection` card. That is the correct contract for an explicitly
bounded request: the instruction already names the week, and **Include anyway**
re-runs that same instruction with the book-level override. It is not a missing
force-add capability. A per-week card there would be consistency/safety
hardening, not a correctness fix: the bounded zero-match question has no
`referenceReview` rows and no structured week/book target, so
`buildSelectedBookOverrideQuestion` would return `null` even if it were called.

## 2. Live matrix

`Route` is inferred from job events plus the persisted group shape. `Targets`
is `proposal.clarification.targets.length` from the live job response; the
`pending` column is the same count from
`getPendingClarificationForSyllabus`.

| # | Path / live scenario | Job | Proposal | Route (evidence) | Targets / pending | Actual result |
|---|---|---|---|---|---|---|
| A | Targeted LP, populated, topic instruction | `e9a866d06e9a184c1499135a` | `prop_97416b47d90a6ed38c4d6668` | `runAuthorizedUpdatePath` (`authorized` + `operation_ready`; group `REFINE`, `authorization.mode=document_operations`, no `freshGeneration`) | **0 / 0** | `done`; 9 DLO operations in one REFINE group; 0 `referenceReview`; no clarification. UI: **neither card**, only "1 section suggestion ready". |
| B | Targeted LP, populated, "add selected books to the learning plan references" | `2df1e57fa5cbdf73f3e04751` | `prop_0240acf05affd9bc2f069c99` | Targeted fresh REGENERATE (no `authorized`; `freshGeneration:true`; group `REGENERATE`, `authorization.mode=section_rows`; `route=segment`). Inferred `regenerate_sections`: LP was populated and the instruction non-empty, so only `regeneratePopulated` reaches that no-authorization fresh branch. | **7 / 7** | `done`; 12 rows, 10 review/mapping rows, 7 targets at `[0,1,2,5,7,9,10]`. UI: **per-week card `1 / 7`**, `View week`, three target actions. |
| B3 | Targeted LP, populated, bounded Week 9 append with `preserveExplicit` | `7e728ec30b92d470db4833db` | `prop_59705b3b0504a454575c9996` | `runAuthorizedUpdatePath` (`authorized` + `operation_ready`; group `REFINE`, `authorization.mode=document_operations`, no `freshGeneration`) | **0 / 0** | `done`; 1 operation; **0 `referenceReview`**; generic `unsupported_selection` question on the group and at proposal level, `requiresClarification:true`, all 6 book IDs, **no `targets`**. UI: **generic card**, no pager, no `View week`. |
| C1 | LP + outline, populated, bounded update of both | `546e143747e67c8626706c97` | none | `runAuthorizedUpdatePath` (`authorized` event; no section generated) | 0 / 0 | `failed`, reason `INVALID_PLAN`: "The requested edits could not be validated for course_outline and learning_plan. No content changed. Try one section at a time, or rephrase the instruction." |
| C2 | LP + outline, populated, mixed "add LP references + rewrite outline" | `95cc8289ecec3ab4c934b987` | none | Pre-generation ownership conflict (clarification event; no `authorized`) | 0 / 0 | `failed`, clarification: "This request both rebuilds and adds to learning_plan, which cannot both hold. Should the existing content be rebuilt or kept?" |
| C3 | LP + outline selected, "create the learning plan..." | `fe5f59db93718ca74e045ba7` | `prop_6b6a24e22a9e69a950df9b94` | Targeted fresh REGENERATE (`freshGeneration:true`; only LP group; `route=segment`). Inferred classifier narrowing to LP; not coordinated. | **6 / 6** | `done`; 8 review/mapping rows, targets `[0,1,2,5,9,10]`. |
| C4 | LP + outline, explicit regenerate both with selected sources | `cd7f00592df86dd1144fc530` | `prop_bb1315216b57159377ae346c` | Coordinated fresh: `route=full`, `freshGeneration:true`, two groups (`course_outline` + `learning_plan`), attach at `ai.service.js:1950`. | **10 / 10** | `done`; 11 review/mapping rows, targets `[0,1,2,3,4,5,7,8,10,11]`. UI: **per-week card `1 / 10`**, `View week`. |
| D | References-only (`suggested_additional_references`), empty baseline, add instruction | `71b639f6ef8f11f7f54c0780` | none | Targeted fresh REGENERATE (empty section ⇒ `isEmptySection`, no strategy; `route=segment`) | 0 / 0 | `failed` 422: `The new reference "LeOnS Learning Management System" in "suggested_additional_references" was refused because its identity could not be resolved to an instructor-selected catalog record. ... No content was changed.` Named guard `EXCLUSIVE_BOOKS_NEW_REFERENCE` (job `reasonCode` surfaced as `GENERATION_FAILED`). |
| E1 | Outline-only, first instruction named "course outcomes" | `02bcbfaa1d1531c71f58b6b5` | none | Pre-generation scope conflict (`clarificationKind:"scope_conflict"`, no `authorized`) | 0 / 0 | `failed`: "The request targets course_outcomes, but the current selection is course_outline. Select the requested section or widen the selection." |
| E2 | Outline-only, populated, topics instruction | `e8a3f2c98b8158240920ad46` | `prop_1d15bb92a85a089dc3ffa7ba` | `runAuthorizedUpdatePath` (`authorized` + `operation_ready`; group `REFINE`, `document_operations`) | **0 / 0** | `done`; 10 operations; 0 review; exclusive OFF because outline has no citation section. No card. |
| F1 | Full/Auto, populated, topic instruction | `d62fce8f609bb290b867a27a` | none | Pre-generation `section_choice` (`clarificationKind:"section_choice"`, no `authorized`) | 0 / 0 | `failed`, reason `SECTION_CHOICE`: "This request reads as a change to learning_plan, course_outcomes. Which section should SAM update?" |
| F2 | Full/Auto, populated, whole-syllabus regenerate | `1d4d0ed0770e2293fdec0f1c` | `prop_66b689453560be263c1e3a56` | Whole-full chunked: `route=full`, `freshGeneration:true`, 9 fresh groups including LP; attach at `ai.service.js:1950`. | **7 / 7** | `done`; LP 10 review/mapping rows, targets `[0,1,2,5,7,9,10]`. |

Persisted proposals were all `PROPOSED`; none was applied. A, E2 and B3 have
no per-week targets; B, C3, C4 and F2 do.

### Verbatim clarification evidence

B3 proposal-level question (no `targets` key; stored copy is identical):

```
kind: unsupported_selection
reason: requested_addition_count_unmet
bookIds: [cmtyr3m…, cmu7buf…, cmuvx29…, cmuxcnp…, cmv475i8…, cmv475id…]
supportedBookIds: []
options: [exclude, move_to_additional, include_anyway]
clarificationPrompt: "Week 9 (row 6): 6 citations were requested but only 0 could be
matched to supported catalog or verified non-book evidence or an explicitly
designated course-suitable general reading. No requested citation could be matched
to supported evidence. The evidence review recorded: no supported evidence.
Regenerate the citation edit or update the bibliography together. Your saved
content has not changed. Choose whether to exclude these books, move them to
Suggested Additional References, or include them anyway under an explicit
instructor override."
```

The generic UI card reads "Partial citation question", "Not all selected books
could be included", and offers only `Don't include`, `Move to Suggested
Additional References`, `Include anyway (no evidence)`. There is no week row,
pager, `Add as reference`, or `View week`.

## 3. Code trace for the paths not exercised live (G)

| Path | Exact code | Persistence / attach | Can a per-week question exist? |
|---|---|---|---|
| Schedule fit | `ai.service.js:930-986` (proposal at `:950-964`, persist `:973`) | `createProposal` with deterministic `fit.groups`; no citation finalizer, no attach | **No.** No `referenceReview`; no builder call. Intentionally unsupported. |
| Explicit no-change / update-engine no-op | `ai.service.js:1173-1176`, `:530-533`; fresh no-change `fresh-generation-proposal.js:431-437` | No proposal; returns `noChanges` | **No.** Nothing is persisted, so no card. |
| Cache hit | `ai.service.js:2598-2610` | Only when `!syllabusId` and no update intent; returns a cached suggestion, no durable proposal | **No.** Draft runs always have `syllabusId`, so they are not cacheable. A cached preview cannot carry a durable question. |
| Linked update | `ai.service.js:991-1015` (nested run `:1010-1015`); `withLinkedUpdate` `:1109-1171` | No persistence of its own; nested `runSyllabusSuggestion` selects the route | **Only via the nested route.** `withLinkedUpdate` returns `linkedUpdates` beside the existing proposal and does not alter `proposal.clarification`. |
| Revision run | `ai.service.js:1746-1747` (`revisionBaseContents`, `shouldUseRevision`) | Same downstream route selected by mode/intent; no revision-specific persistence | **Same as the selected route.** Fresh/coordinated/intent can attach; `runAuthorizedUpdatePath` cannot. |
| `document_operations` | Authorization created `operation-run.js:232`; called from `ai.service.js:504-528`; finalize `:600`; createProposal `:613-627`; persist `:716` | No attach call anywhere in `runAuthorizedUpdatePath` (`:434-728`) | **No, today.** The finalizer attaches only a set-level question (`reference-postprocess.js:2197-2204`); the path has no target builder. B3 is the live proof for the zero-match shape. |
| `opsRouteBlocked` | `request-strategy.js:438`; gate skipped at `ai.service.js:1683`; route recomputed `:1853-1877`; targeted fresh `:2313-2318`; intent attach `:2443-2445` | Reroutes to whole-full/coordinated fresh or the intent branch | **Yes, when rerouted.** B, C3, C4 and F2 are live examples of the rerouted paths. `opsRouteBlocked` itself is not a card blocker. |
| Prior groups + `withLinkedUpdate` merging | Ops groups `ai.service.js:1666`; fresh merge `fresh-generation-proposal.js:400`; owner scan `:424-461`; intent compose `ai.service.js:284-288`, `:2440-2445`; hydration `proposal-service.js:870-927` | Prior review-bearing groups are visible to the builder on fresh and intent paths | **Yes, and target-first hydration is fixed.** `clarificationFromGroups` now returns a `targets` question before a set-level fallback (`:870-927`), so a prior generic question does not shadow it. `withLinkedUpdate` does not rewrite the proposal. |
| Bounded `runAuthorizedUpdatePath` reference edit | `ai.service.js:1683-1717`, finalize `:600`, proposal `:613-627`, persist `:716`; zero-match question `reference-postprocess.js:2149-2161`, attach `:2197-2204` | B3: 0 `referenceReview`, generic question only | **Generic card by design.** A per-week card would need a contract change: `attachSelectedBookOverrideQuestion` would return `null`, because the builder requires `referenceReview.suitableReadings` and the bounded zero-match branch writes none. |
| Targeted fresh (LP only) | `ai.service.js:2313-2318` | `persistWithBlankCellRepair` → `persistFreshGenerationProposal` attach at `:1950` equivalent; fresh builder `fresh-generation-proposal.js:456-461` | **Yes.** B and C3 prove it (7 and 6 targets). |
| Coordinated fresh (LP + outline/rubric/references) | `ai.service.js:1858-1862`, branch `:1877`, attach `:1950` | Fresh builder on merged groups | **Yes.** C4 proves it (10 targets, `route=full`, two groups). |
| Intent branch | `ai.service.js:2328-2465`; finalize `:2433-2435`; compose `:2440`; attach `:2443-2445`; create `:2447-2465` | `createProposal` with explicit target question; durable in group metadata | **Yes.** The prior §153 empty-instruction run shows it; C4 shows the coordinated variant. P3 precedence keeps targets over a set-level fallback. |
| No-intent fresh | `ai.service.js:2491-2497` | `persistWithBlankCellRepair` with targeted attach | **Yes**, if the generated LP rows carry review metadata; otherwise the builder returns null. |

### Why a per-week card there would not be a one-line change

- `runAuthorizedUpdatePath` calls `finalizeScopedCitationGroups` (`:600`) and
  then `createProposal` (`:613`). There is no
  `attachSelectedBookOverrideQuestion` call between them.
- The B3 group has `referenceReview: 0` and `referenceMapping: 0`. The
  zero-match branch builds `buildUnsupportedSelectionQuestion` with
  `requestedLines` and `gateDiagnostics` (`reference-postprocess.js:2149-2156`)
  but no row/week target, then `mergeUnsupportedSelectionQuestions` attaches
  the merged set-level question (`:2197-2204`). `buildSelectedBookOverrideQuestion`
  only reads `metadata.referenceReview` (`reference-postprocess.js:423-446`),
  so it would return `null` against this group.
- The row index is known inside the loop (`rowIndex`) and the week can be read
  from `columns.weekField`, but that information is currently flattened away.
  A per-week card would be a contract addition: persist structured `targets` on
  the bounded zero-match question (or write a synthetic `referenceReview` row)
  and then attach/prefer it, with a PATCH target test and a reload test.

## 4. Verdicts and recommendations

| Path | Verdict | Recommendation |
|---|---|---|
| A: targeted LP, topic-only instruction | **Already works as designed / no card expected** | Do not add a per-week card here. The request did not authorize reference work, so there is no unsupported citation. If product wants to tell the instructor the selected books were not used, add a separate non-card notice, not the §152 card. |
| B: targeted LP, explicit "add books to references" | **Already works** | Keep. This path lands on the targeted fresh REGENERATE branch when the classifier calls it a section regeneration. Add it to regression coverage. |
| B3: targeted LP, bounded named-week append | **Correct by design (generic card)** | Keep the generic card for explicitly bounded appends: the instruction names the week, and **Include anyway** re-runs that same instruction with the book-level override. A per-week card would be optional hardening, not a fix. |
| C1: two-section bounded update | **Needs contract change / intentionally bounded away** | This is an operation-planner validation limit, separate from the card. Keep the one-section-at-a-time clarification unless multi-section bounded validation is in scope. |
| C2: mixed rebuild + append | **Intentionally unsupported** | Keep the rebuild-vs-keep question. It correctly refuses mutually destructive ownership. |
| C3: LP + outline but classifier narrowed to LP | **Already works (targeted LP)** | Not evidence for coordinated generation; it is evidence that a classifier can narrow a multi-section selection to LP and still attach the card. |
| C4: coordinated LP + outline | **Already works** | Keep `freshSelectedBookOverride` at `ai.service.js:1950`; add/keep a coordinated composition test. |
| D: references-only add | **Intentionally unsupported** | Keep the named 422. There is no LP review row; the exclusive guard refuses unselected additions before any proposal. |
| E1/E2: non-LP only | **Already works (no card expected)** | Keep the scope guard and the exclusive-off behavior for non-citation scopes. No LP review is possible, so no per-week target. |
| F1/F2: Full/Auto populated + instruction | **F1 intentionally asks for scope; F2 already works when classified whole** | Keep the `section_choice` guard. F2 confirms the whole-full chunked path attaches the card. |
| Schedule fit, no-change/cache, linked update, revision, document operations | **Intentionally unsupported / route-inherited** | Document that the per-week card is a fresh-generation contract. `withLinkedUpdate` and revision runs inherit the selected route. `document_operations` remains set-level. |

### The suspected gap, stated precisely

- **Not real:** "all populated-LP non-empty instructions show only the generic
  card." B disproves it (7 targets, per-week card); C4 (10) and F2 (7) confirm
  the fresh/coordinated/full paths.
- **Not a defect:** a populated-LP **bounded reference append** via
  `runAuthorizedUpdatePath` shows the generic set-level card, with 0 targets,
  even when every selected book is unsupported on the named week. B3 is the
  live receipt. The request is already week-scoped and **Include anyway**
  re-runs that same instruction with the book-level override; no force-add
  capability is missing. A per-week card would add row binding/navigation,
  not correctness.

## 5. Product decision (2026-11-28)

The bounded append path stays on the generic card. That matches the existing
bounded-edit contract and the instruction already carries the week. No runtime
change is planned for B3. The per-week card remains the contract for fresh,
coordinated, targeted-fresh, and intent-path Learning Plan proposals.

## 6. Cleanup receipt

| Item | Result |
|---|---|
| Source draft | `cmwyup06w0002x9senft5wi4n`, never written |
| Source contents hash before/after | `857b905f2e684fcd177441e55ed74bce2a46cfc6d1fc8be873b82558e168a0f1` (same) |
| Source row hash before/after (contents + `updatedAt`) | `111ccae385e3f0e73b3c9b2fc602df8c0b775c17cc7670b0c00127d5b4ff18ae` (same) |
| Source `updatedAt` before/after | `2026-11-27T10:40:49.976Z` (same) |
| Source proposals created | 0 (latest source proposal is `prop_7c33…`, created before this audit; it was read-only baseline data) |
| Clones created | 9: `qa-audit-a-1795871941359`, `qa-audit-b-1795871941359`, `qa-audit-c-1795871941359`, `qa-audit-d-1795871941359`, `qa-audit-e-1795871941359`, `qa-audit-f-1795871941359`, `qa-audit-c3-1795872270451`, `qa-audit-b2-1795872444139`, `qa-audit-c4-1795872493291` |
| Clones deleted | 9/9; 0 `qa-audit-*` rows remain |
| Clone proposals deleted | 7: `prop_97416b47d90a6ed38c4d6668`, `prop_0240acf05affd9bc2f069c99`, `prop_1d15bb92a85a089dc3ffa7ba`, `prop_66b689453560be263c1e3a56`, `prop_6b6a24e22a9e69a950df9b94`, `prop_59705b3b0504a454575c9996`, `prop_bb1315216b57159377ae346c` |
| Clone proposals remaining | 0 |
| Proposals applied | 0 |
| Runtime / test / migration / env changes | 0 |
| Off-limits drafts | Not queried or written |
| Playwright | QA instructor session; A clone: neither card; B clone: per-week `1 / 7`; B3 clone: generic card; C4 clone: per-week `1 / 10`. No card action clicked. |
| Screenshots | `/tmp/opencode/remaining/A-ui-neither-card.png`, `/tmp/opencode/remaining/B3-ui-generic-card.png` (not committed) |

The only committed artifact is this document.
