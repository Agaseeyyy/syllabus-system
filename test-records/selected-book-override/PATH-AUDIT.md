# §151/§152 unsupported-selected-books card — path audit

Date: 2026-11-28. Repo HEAD: `9fdebaab` (runtime code `dc412ebf`). Audit only:
no runtime, test, migration, env, or user-data change in this commit.

Scope: every generation/persistence branch reachable from
`generateSyllabusSuggestion` / `runSyllabusSuggestion`, and whether the
per-week `unsupported_selection` question (the card with `targets`) can and
should be attached. The separate set-level `ClarificationCard` is called out
where it exists; it is not the §152 card.

Legend:

- **fresh** = `persistWithBlankCellRepair` → `persistFreshGenerationProposal`
  → `proposalService.createProposal` / `persistProposal`.
- **proposal** = `proposalService.createProposal` directly (operations/intent
  branches), no fresh-proposal builder.
- **per-week card** = `SelectedBookOverrideCard`; it requires
  `proposal.clarification.targets` (`frontend/.../selected-book-override-card.tsx:43`).
- **generic card** = `ClarificationCard`; it renders an `unsupported_selection`
  question without `targets` and has no per-week actions/`View week`.

## 1. Current contract in one page

- Builder: `buildSelectedBookOverrideQuestion`
  (`backend/src/modules/ai/generation/reference-postprocess.js:413-463`).
  It requires `exclusiveBooks`, a non-empty selected set, and
  `referenceReview.suitableReadings` entries for **selected** books with
  `not_suitable`/`unavailable`; otherwise it returns `null`.
- It scans **every group** with `metadata.referenceReview`; it does not filter
  `targetSection` by `learning_plan` (`reference-postprocess.js:423-449`).
  Each target is `{ rowIndex, week, bookIds, titles }` (`:441-446`); `week`
  comes only from `changes[rowIndex].time_frame` or `mapping.time_frame`
  (`:443-444`, `:392-399`).
- Attach site: `persistFreshGenerationProposal` at
  `backend/src/modules/ai/generation/fresh-generation-proposal.js:456-461`,
  only when `attachSelectedBookOverride && exclusiveBooks`. It attaches to the
  first group with `referenceReview` and no existing `clarification`.
- Hydration: `proposalService.createProposal`
  (`backend/src/modules/ai/generation/proposal-service.js:574`) and
  `fromRecord` (`:948`) derive the proposal-level `clarification` from group
  metadata; `normalizeOverrideTargets` (`:842-868`) keeps `rowIndex`, `week`,
  `bookIds`, `titles`, capped at 12. A question that exists only as the
  proposal-level field is **not** persisted: `toRecord` stores only groups
  (`:798-815`). Group metadata is the durable form.
- Frontend render: `draft-syllabus-layout-assistant.tsx:88` passes the
  question only when `clarification.targets.length`; the panel renders
  `SelectedBookOverrideCard` first, otherwise `ClarificationCard`
  (`ai-copilot-panel.tsx:356-369`). The per-week card does **not** require
  `proposal.requiresClarification`; it keys off `clarification.targets`.
- `View week` is hardcoded to the learning-plan loop
  (`draft-syllabus-layout.tsx:166-194`), using the target week label and
  falling back to `rowIndex` (`frontend/.../utils/loop-row-focus.ts:51-72`).
- The `include_anyway` follow-up always forces `includeKeys:["learning_plan"]`
  and a learning-plan instruction (`use-draft-syllabus-ai.ts:705-727`).

## 2. Path matrix

`E/P` = does `exclusiveBooks` + resolved `priorityBooks` reach persistence?
`LP rev.` = do generated LP rows carry `referenceReview` / `referenceMapping`?
`Attach` = is `attachSelectedBookOverride` set today?

| # | Path (entry condition) | Persistence | E/P | LP rev. | Attach | Card / View week | Recommendation |
|---|---|---|---|---|---|---|---|
| 1 | **Whole full / Auto with LP**: `wholeFullGeneration` true, `ai.service.js:1819-1821`, branch `:1833` | fresh via `persistWithBlankCellRepair` `:1907-1908` → `blank-cell-repair.js:275-320` → `fresh-generation-proposal.js:279`; `persistProposal` `:471` | yes `:1904`; planner `:1874`, `:1889-1894` | yes, chunked planner; lifted at `fresh-generation-proposal.js:352-382` | **yes** `:1906` (`wholeFullGeneration && exclusiveBooks && !overrideTarget`) | per-week card when builder has targets; View week LP correct | keep |
| 2 | **Coordinated chunked (segment/full multi-section)**: `coordinatedGeneration` true, `:1814-1818`, branch `:1833`; `wholeFullGeneration` may be false | same fresh path `:1907-1908` | yes `:1904` | yes, same planner | **no** unless `wholeFullGeneration`; `:1906` is false for coordinated-only | no per-week card; generic/no card | **gap — attach** (`wholeFullGeneration or coordinatedGeneration`) |
| 3 | **Explicit Full** (`auto===false`, mode full): full-mode guard `:829-835`; LP present with no populated-update condition ⇒ whole-full | fresh `:1907-1908` | yes | yes | yes for whole-full `:1906` | per-week card; View LP correct | keep |
| 3b | **Explicit Full small template without LP and without an instruction**: `wholeFullGeneration` false `:1819-1821` | single-call no-intent fresh `:2436-2449` | yes if selected books | no LP review | **yes** `:2441` | builder returns null; no card | correct (no LP target) |
| 4 | **Segment LP fresh regenerate**: `mode:"segment"`, `includeKeys:["learning_plan"]`, `intent.operation==="REGENERATE"`, no authorization, `isEmptySection or regeneratePopulated or no instruction` `:2269` | fresh `:2271-2275` | yes `:2273` | yes, planner `:2263`; lifted in fresh `:352-356` | **yes** `:2274` (`targetedSelectedBookOverride`) | per-week card; View LP correct | keep |
| 5 | **Segment LP populated, empty instruction**: `resolveIntent` returns `operation:"REFINE"`, no authorization (`intent-resolver.js:64-85`) | intent branch `:2281` → `finalizeScopedCitationGroups` `:2388-2392` (only when selected books) → `createProposal` `:2394-2410` → `persistProposal` `:2432` | yes `:2388`; `priorityBooks` | yes, planner `:2263` then `liftReferenceMetadata` `:2340`, finalizer `:2195` | **no** (no fresh builder on this branch) | no per-week card; generic `ClarificationCard` only if finalizer produced a set-level question `:2409` | **gap — attach per-week here** |
| 6 | **Segment LP instructed authorized update**: `!multiEngine && !opsRouteBlocked && instruction && intent.authorization && !regeneratePopulated` `:1639` | `runAuthorizedUpdatePath` → `finalizeScopedCitationGroups` `:556` → `createProposal` `:569-583` → `persistProposal` `:672`; multi-engine ops phase returns groups only `:1574-1624` | yes `:1644-1645`; finalize `:554` | yes, finalizer group metadata `:2195` | **no** | no per-week card; generic card via finalizer question `:562`, `:582` | intentionally out of the minimal §152 scope; per-week would be a larger contract |
| 7 | **Segment multi-section including LP, coordinated**: selected entries include LP + outline/rubric/references, no instruction authorization/preserve/fill ⇒ `coordinatedGeneration` `:1814-1818` | fresh `:1907-1908` (chunked branch) | yes `:1904` | yes | **no** (`wholeFullGeneration` false `:1906`) | no per-week card | **gap — same as #2** |
| 8 | **Multi-engine split (LP + ops-owned section)**: `multiEngine` `:1400-1418`; ops phase `:1574-1624` (`groupsOnly`), then bulk | ops phase returns groups; bulk may use fresh #4/#5/#7 or proposal #5/#6 | yes to both phases `:1587-1590`, `:1644-1645` | ops groups yes `:2195`; bulk LP rows yes | only if bulk path sets it (`:2274` or `:1906`) | inconsistent: possible per-week targets from merged `priorGroups`; often generic only | **needs deliberate contract**; at minimum #2 + #5 fixes |
| 9 | **Segment/section non-LP only** (outline, assessment, references, etc.) | fresh #4/#5/#3b or proposal #6 | yes | no LP review | targeted helper may return true, but builder returns null | no per-week card; correct | leave out |
| 10 | **References-only / bibliography** | fresh #4/#3b or proposal #6; free-text exclusive guard | yes | no LP review (`planSectionReferenceCitations` returns null when no LP, `reference-postprocess.js:1082`) | helper may be true; builder null | no per-week card; exclusive additions can 422 `EXCLUSIVE_BOOKS_NEW_REFERENCE` `reference-postprocess.js:1455-1460` | intentionally unsupported |
| 11 | **REGENERATE empty LP**: `intent.isEmptySection` true, no authorization `:2269` | fresh `:2271-2275` | yes | yes | **yes** `:2274` | per-week card; View LP correct | keep |
| 12 | **REGENERATE populated LP with explicit instruction**: request strategy `regenerate_sections` overwrites intent to `REGENERATE`/no auth `:1331-1345` | fresh `:2271-2275` | yes | yes | **yes** `:2274` | per-week card | keep |
| 13 | **APPEND / REPLACE / DELETE**: row-scoped intent `:2288`; authorized update path `:1639`, or multi-engine ops `:1574` | proposal / groups only → `createProposal` `:569` / `:2394` | yes | finalizer group metadata `:2195` | **no** | generic card only if finalizer question; no per-week | intentionally out of minimal scope |
| 14 | **fill-missing / preserve / scoped-row / fill-field**: `preservesGeneratedContent` `:1813`; planner scope `:2173`, `:2218-2226` | disables whole-full/coordinated; usually intent branch #5 or ops #6; `scopedRowIndices`/`fillFieldKeys` only narrow planning | yes when selected books | yes when LP planner runs | only if path is #4; **not** in #5/#6 | mixed: empty LP regenerate can show card; populated fill does not | **gap for populated fill** (same fix as #5) |
| 15 | **`opsRouteBlocked` / `document_operations`**: `opsRouteBlocked` from `planEngineSplit` `request-strategy.js:438`; skips ops at `:1639`; document operations set in `operation-run.js:232` | `runAuthorizedUpdatePath` `:569-672` for document operations; bulk path #5 for `opsRouteBlocked` | yes | yes (finalizer/planner) | **no** | generic card only; no per-week | document operations intentionally out; `opsRouteBlocked` bulk gap = #5 |
| 16 | **No-intent fresh**: `!proposal && syllabusId && !intent` `:2436` | fresh `:2438-2442` | yes | only if LP rows came from a prior planner; full mode with LP normally whole-full instead | **yes** `:2441` | per-week if targets; usually no LP here | keep |
| 17 | **Prior/linked groups + `withLinkedUpdate`**: `withLinkedUpdate` `:1065-1127`; `priorGroups` merged at fresh `fresh-generation-proposal.js:400-401` | no persistence in `withLinkedUpdate`; prior groups persist with #1/#2/#4/#5/#7 | yes | prior ops LP groups can carry review | inherited from bulk path; builder scans merged groups | possible per-week targets from ops groups; `View week` LP-only; first generic question can shadow (see §4) | keep, but fix precedence; document ops targets |
| 18 | **Targeted override follow-up** (`overrideTarget` set): helper `:268-270`; sites `:2274`, `:2441`; full/auto `:1906` | any path the follow-up routes to (usually ops #6 or regenerate #4) | yes (override ids) | yes per planner/finalizer | **no by design** | no re-ask; if other selected books remain unsupported, generic finalizer question may appear | keep; do not re-ask |
| 19 | **Linked-update structured request**: `structuredRequest.kind==="linked_update"` `:947-1024`; recurses `:995-1003` | nested run's route; no separate builder | inherited | inherited | inherited from nested route | likely no per-week (usually instructed ops); could attach in nested #4 | leave out |
| 20 | **Schedule fit**: `structuredRequest.kind==="schedule_fit"` `:886-941` | `createProposal` `:906-920` → `persistProposal` `:929` | no (no citation pass) | no | no | no card; View n/a | intentionally unsupported |
| 21 | **Early no-change / clarification / rejected / cache hit**: `:1129-1132`, `:1147-1158`, `:1203-1217`, `:1250-1279`, `:1297-1327`, `:2536-2567` | none | n/a | n/a | n/a | no card | correct |
| 22 | **Revision run** (`isRevision` / `oldSyllabusContents`): `:1702-1703` | same route selected by mode/intent; no special persistence | same as route | same as route | same as route | same as route | no special change |
| 23 | **Section-split single-call** (`useSectionSplit`, `:1957-2011`): generation-only split by key | result merges into `result`; persistence is then decided by #3b/#4/#5/#6 on the same request | same as result route | same as result route | same as result route | same as result route | no separate attach site; fix the downstream branch |
| 24 | **Legacy `mode:"section"` single section**: internal narrowing at `:1348`, `:1413`; UI sends `segment` + one `includeKey` | no separate persistence; exactly the #4/#5/#6 branch selected by intent/authorization | same as branch | same as branch | same as branch | same as branch | no separate attach site |

Note on UI scope: the client sends selected sections as `mode:"segment"` with
`includeKeys` (even one section), and empty selection as `mode:"full"` with
`auto:true` (`frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts:300-330`).
`mode:"section"` is mostly an internal narrowing (`ai.service.js:1348`,
`:1413`), so “one section” and “multiple sections” differ only in whether
`coordinatedGeneration` or `multiEngine` fires.

## 3. Actual gaps

### G1. Coordinated chunked generation never opts in (path #2, #7)

`attachSelectedBookOverride` is `Boolean(wholeFullGeneration && exclusiveBooks && !overrideTarget)`
(`ai.service.js:1906`). `coordinatedGeneration` uses the same chunked branch
and the same fresh persistence, but `wholeFullGeneration` is false. A selected
scope containing Learning Plan + Course Outline/Rubric/References therefore
persists a fresh LP proposal with **no** per-week question, even when the same
selected books are judged unsupported. This is the clearest remaining card gap
and is a one-line condition change.

### G2. Targeted LP populated, empty instruction uses the intent branch (path #5)

The UI allows scope-only generation (the §151 full/auto live receipt used an
empty instruction). With a populated draft, `resolveIntent` returns
`operation:"REFINE"`, no authorization (`intent-resolver.js:64-85`), so the
targeted fresh site at `:2269` is skipped and the run lands in the intent
branch `:2281`. That branch persists through `createProposal`/`persistProposal`
(`:2394-2432`) and never calls `persistWithBlankCellRepair` or
`buildSelectedBookOverrideQuestion`. The finalizer may attach a **set-level**
question (`:2388-2392`, `:2409`), which renders `ClarificationCard` but has no
`targets` and no `View week`.

The two `persistWithBlankCellRepair` call sites cover targeted LP only when
intent is `REGENERATE`/no authorization (#4) or when there is no intent at all
(#16, mostly full/auto without selection). They do not cover:

- populated LP + empty instruction (this gap);
- targeted LP whose instruction is a row-scoped/authorized edit (path #6);
- `opsRouteBlocked` bulk rewrites (path #15);
- coordinated multi-section runs (G1);
- multi-engine bulk splits (path #8) when the bulk half lands in #5/#6.

Only path #6 is reasonably intentional (bounded edits have different
override semantics). #5/G1 are fresh-generation paths where the same
per-week contract should hold.

### G3. Multi-engine / prior-group question precedence (path #17)

Fresh persistence merges `priorGroups` before fresh groups
(`fresh-generation-proposal.js:400-401`). The builder picks the first group
with `referenceReview` **and no existing clarification** (`:459`). If an ops
group already carries the finalizer's set-level question, the per-week
question can be attached to a later fresh group, but
`clarificationFromGroups` returns the **first** valid question in group order
(`proposal-service.js:870-923`), so the set-level question can shadow the
per-week card at proposal level. This needs a deterministic precedence rule
(target question wins) before extending coverage.

### G4. Non-LP targets are not produced today, but the contract is LP-shaped

`buildSelectedBookOverrideQuestion` scans all groups (`:423`) and does not
verify the target section. Today the only writers of `referenceReview` are
LP-scoped: `planSectionReferenceCitations` restricts `planLoops` to
`semantic.role === "learning_plan"` (`reference-postprocess.js:1067-1073`),
and `finalizeScopedCitationGroups` skips non-LP entries (`:1530`). Free-text
reference sections use the separate exclusive-line guard
(`:1411-1460`) and produce no review targets. So a non-LP target is not
reachable in current flows, but the builder contract and frontend navigation
are not section-aware. If any future path attaches review metadata to another
section (e.g., a reference loop), `View week` would jump to LP and the
`include_anyway` follow-up would still force `includeKeys:["learning_plan"]`
(`use-draft-syllabus-ai.ts:724`), silently operating on the wrong section.
Recommend adding `sectionId` to the target contract before that happens, or
asserting LP in the builder.

### G5. Week label is derived only from `time_frame` (path #4 etc.)

The builder's target `week` is
`changes[rowIndex]?.time_frame ?? mapping?.time_frame ?? "Row N"`
(`reference-postprocess.js:443-444`). `reviewFromMapping` does not include a
`time_frame` field (`topic-citation-bindings.js:227-246`), so in practice only
a row whose LP week column is literally named `time_frame` produces a real
week label; other LP templates fall back to `Row N`. The frontend uses the
label first and
falls back to `rowIndex` for **navigation** (`loop-row-focus.ts:51-72`), so
`View week` still opens the right row on templates whose LP week column is
`week`/`week_no`. But the override follow-up sends that same `week` string
back as `overrideTarget.week` (`use-draft-syllabus-ai.ts:726`), and
`scopedRowsFromOverrideWeek` parses only a `Week N`/`Weeks N-M` token
(`reference-postprocess.js:402-411`). A `"Row 4"` label therefore yields no
scoped rows, so the answered override row is not re-gated/force-composed in
`finalizeScopedCitationGroups` (`:1535-1538`, `:1575-1583`). The controller
still accepts the target because it matches `rowIndex` + `bookIds`
(`ai.controller.js:20-75`), so this is a silent follow-up scoping gap on
non-`time_frame` templates, not a card-rendering bug.

### G6. Stale returned suggestion after repair (branch #4)

`persistWithBlankCellRepair` repairs a clone and returns only the persisted
proposal (`ai.service.js:275-320`). In branch #4 the caller assigns
`proposal = persisted` (`:2280`) but never rebinds `result`; the final return
passes the pre-repair `result` as `suggestion` (`:2457-2460`). The full/auto
branch merges proposal groups back into its suggestion (`:1916-1917`) and the
no-intent branch does the same (`:2448`), but branch #4 does not. The job
payload can therefore show the repaired cell blank in `result.suggestion`
while the durable proposal has the repaired value. The frontend prefers a
non-empty `data.suggestion` over deriving from the proposal
(`use-draft-syllabus-ai.ts:545-548`). This does not overwrite the persisted
repair (the §151 `week1` fix addressed that), but it is the same class of
stale pre-repair object and should be closed by merging proposal groups into
`result` (or returning the repaired suggestion from the helper).

No other pre-persist object with the `week1` precedence was found:

- `persistWithBlankCellRepair` now rebinds `week1.suggestion` only
  (`ai.service.js:299-315`), preserving the report; full/auto passes no
  `week1` and recomputes from the repaired suggestion
  (`fresh-generation-proposal.js:288-289`).
- `chunkedResult` is overlaid with proposal groups before return
  (`:1916-1917`).
- Branch #16 updates `result` from proposal groups (`:2448`).
- `priorGroups` are separate groups, not a suggestion override.

## 4. Question persistence audit

| Surface | Durable? | Result |
|---|---|---|
| Fresh builder (`fresh-generation-proposal.js:456-461`) | attaches to owner group metadata; `createProposal` derives `clarification` (`proposal-service.js:574`); `fromRecord` re-derives (`:948`) | survives reload |
| Operations path (`ai.service.js:556-583`) | finalizer attaches to group metadata (`reference-postprocess.js:2204`); explicit proposal field `:582`; `createProposal` / `fromRecord` | survives reload |
| Intent branch #5 (`:2388-2432`) | finalizer attaches to `reviewable` metadata; explicit proposal field `:2409` | **caveat**: `proposalGroups` is snapshotted at `:2377` before finalize at `:2391` when `semanticPlan` is true; its shallow copies can retain the old metadata object, so a finalizer question attached only to `reviewable.metadata` may not be in the stored groups. The live response still carries the explicit proposal field, but a reload can lose it. A new per-week builder must attach after finalize to the objects actually passed to `createProposal` (or rebuild `proposalGroups`). |
| Schedule fit | no question built | n/a |
| Proposal-level-only question | `toRecord` stores groups only (`proposal-service.js:798-815`) | would not survive reload; always mirror into one group's metadata |
| Multiple questions | `clarificationFromGroups` returns the first valid question in group order (`proposal-service.js:870-923`) | first-wins; target-question precedence must be explicit before multi-source extension |
| Answered/resolved | `resolved:true` filtered on hydration; per-target answers retained, question stays open for other targets | works as designed |

## 5. Intentionally unsupported vs actual gaps

**Intentionally outside the per-week card (keep):**

- Bounded operations / authorized updates (APPEND/REPLACE/DELETE,
  document_operations): set-level `ClarificationCard` remains the contract
  (`ai.service.js:1639`, `runAuthorizedUpdatePath:556-583`).
- References-only/bibliography: no LP review rows; exclusive additions are a
  hard named 422, not a per-week override (`reference-postprocess.js:1411-1460`).
- Schedule fit (`:886-941`): deterministic term alignment, no citation pass.
- No-change/early clarification/rejected/cache: no proposal.
- Targeted override follow-up: must not re-ask (`:268-270`, `:1906`,
  `:2274`, `:2441`).
- Linked-update follow-up: bounded edit, no fresh LP generation contract.

**Actual gaps to close:**

1. Coordinated chunked generation (G1, one-line condition).
2. Targeted populated-LP empty-instruction / fill-missing path (G2, needs the
   per-week builder on the intent branch).
3. Question precedence when ops groups and fresh groups are merged (G3).
4. Stale `result.suggestion` after repair in branch #4 (G6).
5. Latent non-LP target contract (G4) and `time_frame`-only week scoping (G5);
   only needed if the card is extended beyond LP or beyond `time_frame`
   templates, but the `sectionId` addition is cheap insurance.

## 6. Recommended minimal patch order and tests

1. **Coordinated chunked opt-in (P0, simplest).**
   Change `ai.service.js:1906` to
   `Boolean((wholeFullGeneration || coordinatedGeneration) && exclusiveBooks && !overrideTarget)`.
   Extract that expression into a small pure helper next to
   `targetedSelectedBookOverride` so both can be tested without a live run.
   Tests: helper true for coordinated+exclusive, false for overrideTarget /
   non-exclusive; existing `ai-selected-book-override` builder tests remain
   green; add a composition test that `persistFreshGenerationProposal` with a
   review-bearing LP group and the flag attaches `clarification.targets`.

2. **Intent-branch per-week builder (P1, closes G2).**
   After `finalizeScopedCitationGroups` at `:2391` and before
   `createProposal` at `:2394`, when
   `targetedSelectedBookOverride({ exclusiveBooks, overrideTarget })` is true,
   call `buildSelectedBookOverrideQuestion({ groups: proposalGroups (after
   finalize), selectedBooks: priorityBooks, exclusiveBooks })`; if it returns
   a question, attach it to the same owner group metadata the fresh builder
   uses and prefer it over a set-level finalizer question. Rebuild
   `proposalGroups` after finalize (or use the finalized `groups`) so the
   shallow-copy caveat in §4 does not drop it. Do not fabricate: keep the
   builder's exclusive/selection/review guards.
   Tests: populated LP + empty instruction + exclusive + one unsupported
   selected book ⇒ `proposal.clarification.targets.length > 0` and the row
   value survives a `fromRecord` round-trip; `overrideTarget` follow-up ⇒ no
   re-ask; no unsupported review ⇒ null.

3. **Stale suggestion (P2, closes G6).**
   After `proposal = persisted` in branch #4 (`:2280`), merge proposal groups
   into `result` exactly as branch #16 does (`:2448`), or have
   `persistWithBlankCellRepair` return the repaired suggestion and assign it.
   Tests: `persistWithBlankCellRepair` composition with a fake repair at row
   index 3, then assert the caller-visible suggestion row is filled (the
   existing stale-Week-1 test can be extended; the current returned suggestion
   is the missing assertion).

4. **Question precedence (P3, closes G3).**
   Define target-question precedence in `clarificationFromGroups` / the merge
   owner selection: a question with `targets` wins over one without; if two
   target questions exist, merge targets deterministically (dedupe by
   rowIndex/book set, cap 12) or keep the first owner. Tests: prior generic
   question + fresh target question ⇒ target card survives reload; two target
   groups ⇒ no duplicate rows.

5. **Frontend/contract hardening (P4, only when extending beyond LP).**
   Add `sectionId` (or `targetSection`) to each target in
   `buildSelectedBookOverrideQuestion` (`reference-postprocess.js:441-446`),
   preserve/validate it in `normalizeOverrideTargets`
   (`proposal-service.js:842-868`), add it to the frontend type, make
   `handleViewSelectedBookTarget` (`draft-syllabus-layout.tsx:166-194`) use it,
   and make the `include_anyway` follow-up
   (`use-draft-syllabus-ai.ts:705-727`) use the target's section instead of
   hardcoded `learning_plan`. Default `"learning_plan"` for old proposals.
   Also fall back to `overrideTarget.rowIndex` when the week label does not
   parse (`scopedRowsFromOverrideWeek` / `finalizeScopedCitationGroups`) so
   non-`time_frame` templates still scope the answered row. Tests: non-LP
   target navigates to its own section; `"Row 4"` target still re-gates row 4;
   old target without `sectionId` keeps LP behavior.

## 7. Exact call-site summary

- Full/auto fresh flag: `ai.service.js:1906`
  `Boolean(wholeFullGeneration && exclusiveBooks && !overrideTarget)`.
- Targeted fresh flags: `ai.service.js:2274`, `:2441`
  `targetedSelectedBookOverride({ exclusiveBooks, overrideTarget })`;
  helper `:268-270` = `Boolean(exclusiveBooks && !overrideTarget)`.
- Fresh attach: `fresh-generation-proposal.js:456-461`; builder
  `reference-postprocess.js:413-463`.
- Proposal persistence/reload: `proposal-service.js:574`, `:948`,
  `:842-868`, `:798-815`.
- Operations/intent persistence: `ai.service.js:556-583`, `:569-583`,
  `:672`, `:2388-2432`.
- Frontend: `draft-syllabus-layout-assistant.tsx:88`,
  `ai-copilot-panel.tsx:356-369`, `selected-book-override-card.tsx:43`,
  `draft-syllabus-layout.tsx:166-194`,
  `use-draft-syllabus-ai.ts:705-727`.

## 8. Verification performed

Read-only inspection of the listed files at HEAD `9fdebaab`; no tests were
run for this audit commit because no runtime code changed. The runtime
behaviour referenced above is the current `dc412ebf` code. The §151 live
receipt (`REPORT.md` §14) confirms the targeted LP + instruction path already
produces 9 targets and the existing card/`View week` surface.
