# §94 — False-positive apply guard on `grading_system` (diagnosis)

Recorded by the subagent session at repo HEAD `90865129`, DB
`syllabus_catalog_prod_clone_20261103`. All DB reads were read-only; the only
apply was on a throwaway template clone of the DB. User draft
`cmwryejfv000190sew6arcwh3` was never written.

## 1. The reported error and the exact path

- Message: `Target section or dependent content (grading_system) was modified
  after this suggestion was generated. Please refresh and review.`
- Source: `backend/src/modules/syllabus/services/ai-update-apply.service.js`
  `verifyBaselines` (`:31-53`), invoked from the apply transaction at `:321`,
  throwing at `:326-331`.
- Fingerprint helper: `proposalService.hashSectionContent(value,
  proposalService.loopEntryFor(structure, key))` for `hashVersion === 2`.

## 2. The user's current review (latest PROPOSED proposal)

- Draft `cmwryejfv000190sew6arcwh3`, status DRAFT,
  `updatedAt = 2026-11-22T14:50:30.638Z`, `standardsRevision =
  09e8055dbd51a5b8…`.
- 13 `PROPOSED` `syllabus_ai_update` rows for this draft, all targeting
  `learning_plan`, all created 2026-11-22 → 2026-11-23. Latest:
  - `id = prop_ed4dbea890388cf4ca1652bc`
  - `createdAt = 2026-11-23T12:45:39.282Z`, `expiresAt = 13:15:39Z`
  - `baseUpdatedAt = 2026-11-22T14:50:30.638Z` (equals draft `updatedAt`:
    **no user save/autosave after generation**)
  - `targetSection = learning_plan`, `operation = REFINE`,
    `authorization.mode = document_operations`
  - `baseline.targetHash = 8febed623afa13a1`
  - `baseline.dependencyHashes.grading_system = 914cef47d8ec2dbc`
  - `metadata.operations`: two `insert_text` ops on the
    `desired_learning_outcomes` column of row `_rowId
    ca98ea90-a397-4124-8181-2503110bbbcc` ("Identify the major deliverables…"
    and "Explain the grading system…"). Neither touches `grading_system`.

## 3. Hash comparison (exact production functions)

| fingerprint of `grading_system` | value | equals baseline? |
|---|---|---|
| raw stored `syllabus.contents.grading_system` | `119a5d5b12b282b9` | no |
| once-resolved (`resolveSyllabusStandards` as apply does) | `e98b068235acaf25` | no |
| generation-time resolved content | `e98b068235acaf25` | no |
| **resolver applied 3× to stored content** | **`914cef47d8ec2dbc`** | **yes** |

The target hash is symmetric: raw and once-resolved both give
`8febed623afa13a1` (match). Only the dependency diverges. Every one of the
19 other dependency hashes matched. `ActivityLogs` for this draft is empty.

## 4. Why the hashes diverge: non-idempotent criteria normalization

`settings.resolveStandardFields` calls
`formatGradingCriteria(value, binding)` (from `@syllabus-system/shared`,
`shared/course-grading-rules.ts`) on each unlocked grading criteria field.

The stored "Project" criterion contains a **cosmetic, unbalanced parenthesis
run** from an earlier draft PATCH/sdg-pipeline edit:

```
stored:  <strong>Project</strong> (((<span></span><span>(</span><span>Project Rubric Rating (</span><span>System Capstone Project Output for Midterm and Finals)</span>)))
resolve: <strong>Project</strong> ((((<span></span><span>(</span>...))))
```

`isWrappedInParentheses()` returns false for `(((…)))`, so each resolution
pass appends one more `(` / `)` pair:

```
pass 1: ((((…))))   -> e98b068235acaf25
pass 2: (((((…))))) -> 58f72a767e62e2ed
pass 3: ((((((…))))) -> 914cef47d8ec2dbc  <-- the stored baseline
pass 4: …            -> dd23f142c6d04818
```

Generation hashed a content snapshot that had passed through the resolver
three times (the draft was loaded via `getSyllabusContext` and saved through
standards resolution more than once during the earlier sdg-pipeline work).
Apply re-reads the draft and resolves once. The baseline hash therefore
encodes a **normalization pass count**, not the instructor's content. Nothing
was actually edited after generation.

## 5. Why `grading_system` is a dependency of a `learning_plan` proposal

`decorateGroup` (proposal-service `:384`) builds dependencies as the union of:
- `metadata.contextReadKeys` — for these groups,
  `document-context.js` records **every** AI-editable section as a read key
  (the whole document was the LLM's context), including `grading_system`; and
- `dependencySectionsFor(targetSection, structure)` — role graph
  `learning_plan → [course_outcomes, grading_system]` (`:177-184`).

So `grading_system` is included as read-only context even though this
particular instruction only touches learning-outcomes text. The graph is
role-based and deliberately broad; `sharesStateWith` and
`SECTION_DEPENDENCY_ROLES` make any grading edit conflict with plan proposals.
It is a legitimate declared dependency — the fix must keep real drift
detection, not remove it from the set.

## 6. Precise false-positive mechanism

Generation hashed raw/resolved-after-N content; apply hashes
resolved-after-M content; the resolver adds a cosmetic parenthesis pair per
pass, so N=3 vs M=1 yields different bytes for identical logical content. A
no-op accept is reported as drift. Not an autosave write (timestamps and
`baseUpdatedAt` agree). Not a `loopEntryFor`/projection difference (the target
and all 18 other dependencies verified symmetric). Not an uncorrelated
dependency in the strict sense — it is declared, but the drift is cosmetic.

## 7. Fix

`proposalService.hashSectionContentVariants(value, entry, maxExtraPasses=4)`
replays the same pure `formatGradingCriteria` transformation used by the
resolver and returns the fingerprint set for all reachable normalization
passes. `verifyBaselines` compares each dependency against that set; the
**target hash stays strict** (unchanged). A real content edit (e.g. changing a
percentage) is present in every variant and still conflicts.

This is intentionally narrower than disabling the guard: dependencies are
read-only context, so accepting any equivalent normalization pass is safe;
the edited target is never relaxed.
