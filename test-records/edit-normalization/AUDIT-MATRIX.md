# Fresh-generation-only rules on edit implementations — audit matrix

Scope: HEAD `fe45b1c7`/`96544275`. The "edit implementations" column is the
authorization mode set in `proposal-service.js` (`AUTHORIZED_OPERATIONS`) plus
the apply-time partial field-review path. The single apply/validation merge
choke point is `deltaMerger.applyGroupToContents` (`delta-merger.js`), which
`validateProposal`, `runAuthorizedUpdatePath`, `operation-run` and
`ai-update-apply.service` all call.

## Edit implementations covered

| # | Implementation | Group operation / authorization mode |
|---|---|---|
| E1 | document operations (REFINE/REPLACE/etc.) | `document_operations` |
| E2 | cell patches (field review, outline reprojection) | `cells` |
| E3 | plain text range | `text_range` |
| E4 | rich-text HTML ranges | `html_text_ranges` |
| E5 | content ranges (node/findText) | `content_ranges` |
| E6 | content table rows/columns | `content_table_rows`, `content_table_columns` |
| E7 | append rows (incl. new week) / append text / rubric / references | `append_rows`, `append_text`, `append_rubric_*`, `append_references` |
| E8 | HTML append criteria/levels, list append | `html_append_criteria`, `html_append_levels`, `insertionNodeId` APPEND |
| E9 | row replace / delete | `replace_row`, `delete_row` |
| E10 | regenerate (loop / scalar) | `section_rows`, `section_text` |
| E11 | partial field-review accepts at apply | `reviewGroupFields` → filtered group re-applied |

## Rule matrix

Legend: **G** = deterministic guard, **P** = prompt-only, **—** = none.
"Gap" means an edit can violate the rule without a deterministic check.

| Rule | Fresh-gen behavior | Edit behavior | Gap? | Fix in this commit |
|---|---|---|---|---|
| **Week 1 orientation** | G: `enforceWeek1Orientation` repairs Week‑1 LP row + re-projects outline inside `persistFreshGenerationProposal` before validation | P only: `operation-planner.js` preservation clause; `delta-validator.js` has no orientation check | **Yes** — an edit targeting Week 1 can remove all orientation signals with no deterministic guard | **Not fixed** (needs product decision: reject vs repair; false-positive risk on reword). Options below. |
| **CO-free topic-outcome cells** | P only: `buildTopicOutcomeRoleRule` + `prompts.js:1093`; no deterministic sanitizer (recorded Option 2 not implemented) | P only: planner `:174` + value `:344`; no deterministic check | **Yes** (symmetric with fresh gen) — a model can emit `CO\d+` into a changed DLO cell | **Not fixed** (product contract ambiguity §4.5 of the CO record). Options below. |
| **SDG footer / scoping (P0‑4)** | G: `mapDocumentSdgs`/`resolveTopicSdgs`, `sdgMappings` in group metadata | G: `isTopicSdgTarget` requires explicit SDG request **and** op instruction; stray `sdgIds` stripped; executor writes `_sdgIds` only to topic field; apply maps/validates SDGs (422 on issues) | No | Verified; no change (E1/E7/E10 audited). |
| **LP→outline reprojection (P1)** | G: `buildScheduledBlocks`/`projectScheduledOutline` | G: `reprojectOutlineWeeks` in `runAuthorizedUpdatePath` adds one labeled atomic outline group; duplicate offers suppressed; follow-ups disable it | No for bounded paths (E1–E10). E11 inherits the existing group | Verified; no change. Missing/complex/excluded outline is an intentional no-op. |
| **References / citations formatting** | G: canonical reference cell + citation mapping/review | G: `normalizeOperationGroupsFormatting` canonicalizes whole reference cell; apply runs `validateCitationCatalog` + `validateBibliographyPolicy` + `reconcileReferenceMappings` | No | Verified; no change. |
| **Grading criteria normalization (idempotent)** | G: `formatGradingCriteria` in `operation-document.finish()`; idempotent | G: same `finish()` path; `reformatGradingCriteria` variants in `proposal-service` make dependency fingerprints pass-count-independent | No | Verified; no change. |
| **HTML preservation / comparable text** | G: generated strings serialized through zod | G: `visibleText`/`normalizedVisibleText` skip cosmetic re-emissions; `operation-executor` shape+text guard for `format_text`; `content-edit` rejects markup in plain ranges; `verifyPreservationInvariants` at apply | No | Verified; no change. |
| **DLO `<ol>` (§98)** | G: `normalizeGeneratedValue` before baseline merge (`fresh-generation-proposal.js:143`) | **None before this commit** — bounded edits wrote DLO text without rebuilding `<ol>` | **Yes — the reproduced defect** | **FIXED**: `normalizeEditedValue` at `applyGroupToContents` runs after the operation on changed cells only; E1–E11 all route through it. |

## Per-implementation coverage of the DLO fix

| Implementation | Path to the choke point | Covered |
|---|---|---|
| E1 document_operations | `applyGroupToContents` → `applyOperationGroup` → normalize | yes (test) |
| E2 cells | `applyGroupToContents` REFINE patch → normalize | yes (test) |
| E3 text_range | REFINE `refineHtmlText` → normalize | yes (shared branch) |
| E4 html_text_ranges | REFINE `applyRichtextEdits` → normalize | yes (shared branch) |
| E5 content_ranges | `applyContentEdits` → normalize | yes (test) |
| E6 content_table_rows/columns | `applyContentTableEdit` → normalize | yes (rubric fields; no LO role → no-op) |
| E7 append_rows (new week) | `mergeLearningPlanRows` → normalize (new row has no baseline → normalized in full) | yes (test) |
| E8 html append / list append | `applyContentListAppend`/rubric adapter → normalize | yes (no LO role → no-op) |
| E9 replace_row / delete_row | REFINE/DELETE branch → normalize | yes (test for REPLACE) |
| E10 section_rows / section_text (REGENERATE) | `current[targetKey] = changes` → normalize | yes (test) |
| E11 partial field-review accepts | apply re-runs `applyGroupToContents` on filtered `storedGroup` → normalize | yes (test) |

## Remaining gaps and options

### G1 — Week 1 orientation on edits
- **Option A (recommended if a hard invariant is wanted):** deterministic rejection in
  `validateProposal`. If a candidate Week‑1 learning_content cell loses every
  `isOrientationText` marker present in the baseline and the instruction has no
  removal/rewriting intent, reject with a targeted message. Narrow blast radius;
  risk: a legitimate reword using none of the markers would be refused.
- **Option B:** extend `enforceWeek1Orientation` to run on the edit candidate as a
  repair step, limited to cells already in the authorized set, with a labeled
  group/metadata event. Stronger invariant; higher blast radius and a second
  content rewrite the instructor did not request.
- **Option C (status quo):** keep the prompt clause and assert orientation in the
  live/acceptance checks. Zero code risk; no deterministic guarantee.

### G2 — CO-free DLO on edits
- **Option A:** deterministic rejection on changed DLO cells that newly introduce
  `CO\d+` not present in the baseline cell. Catches reintroduction; could refuse an
  instructor who explicitly asks for a CO reference (product decision §4.5).
- **Option B:** strip only `CO<n>:`-prefixed paragraphs from changed DLO cells.
  Deterministic but destroys requested text; requires explicit consent.
- **Option C (status quo):** prompt-only, matching fresh generation; assert
  `withCoCode: 0` in live verification.
