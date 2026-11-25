# Handoff - AI request planning, execution, and references

> Future AI architecture work follows [SAM_TOOL_DRIVEN_AI_PLAN.md](SAM_TOOL_DRIVEN_AI_PLAN.md). It supersedes the roadmap and next-step lists below. Start with its Phase 0; no rollback has been performed by saving the new plan. The checkpoints below describe the previous implementation and remain historical evidence.

Updated: 2026-10-23
Branch: `main`
Implementation checkpoint: `b4c38bde`
Detailed chronological evidence: `handoff-history.md`

## Status

- Latest capability: reviewed `taskRange` numeric rewrites for embedded requirement-task week windows. Both old- and new-format schedule pilots pass their four expected outcomes in preview, and the old-format browser joint review now passes. Normal execution remains off. Request-plan version is 5; existing full-document field and reviewed schedule policies remain available.
- Deliverable 1 has background shadow planning and an opt-in field executor.
- `AI_REQUEST_PLANNER_MODE` and `AI_REQUEST_PLANNER_EXECUTION` are **off** by default. Production execution is disabled.
- The reference path now has live contract, generation, review, apply, and reload evidence on a disposable new template in both HTTP and the browser UI.
- Latest separate commits: `451b2740` mixed completion/calendar planning, `4f14dd8b` authoritative standards snapshots, and `b4c38bde` linked schedule review. Earlier checkpoints remain in history. The export proxy timeout and harness option in `run-reference-dependencies.cjs` (`input.instruction`) remain separate, unstaged work; do not stage unrelated files.

## Task-range contract checkpoint (2026-10-23)

- Added optional `taskRange: { fieldId, policy: "rewrite" }` to schedule dependencies (version 1 additive; old contracts remain valid). It authorizes rewriting only the numeric week range inside an existing requirement-task cell; all other task text/formatting must remain unchanged.
- Compiler resolves a confirmed, user-owned, unlocked `requirement_tasks` field in the same requirement section, marks it schedule-owned, and requires the section's selection. Missing, locked, calendar-owned, or unavailable task fields fail closed with `schedule_task_range_unavailable`.
- Generator accepts exactly one week range per linked task cell, rewrites only its numeric start/end, validates ordered/non-overlapping ranges, and fails closed when the range is missing, ambiguous, spans markup, or the output is invalid. The independent verifier now receives requirement period/timeframe labels and server-verified facts; the 0.85 threshold is unchanged.
- Old-format live: **4/4 expected outcomes passed**. The three generation cases pass at confidence **0.9**; the final task window rewrites 10-18 to 10-19; calendar bytes, source, and template hashes remain unchanged; no proposal is persisted. Calendar overwrite still clarifies.
- New-format regression: **4/4 pass at 0.9** after the verifier-input change.
- Old-format browser joint review passed on disposable clone `cmvkovwet000108sex5dbirga` / template `cmvkovwb8000008sekoleohia` with the reviewed contract. A 17-week request produced joint **Teaching-Learning Matrix + Course Requirements** suggestions. "Reject linked sections" left the draft byte-identical. Regeneration + "Accept linked sections" applied both groups (`prop_097b6e6343f9111d3f8a19be`): eight schedule rows ending Week 17, task windows 2-9 unchanged and 10-18 -> 10-17, calendar months/topics/other sections unchanged, no pending controls. Original source/template hashes still match the live report.
- Fixed a linked-bundle inclusion bug: taskRange rewrites beside a calendar-owned timeframe were not added to `scheduled.sections`, so the requirements group was omitted. A regression now covers this path.
- Validation: 37 schedule tests, 212 focused planner/reference tests, 28 PLANNED/SHADOW service tests, shared package build, and whitespace checks passed. Evidence: ignored `test-results/routing-eval/mixed-calendar/live-task-range-final-20261023/` (old), `live-task-range-newformat-20261023/` (new), and `old-browser-taskrange-20261023/` (browser). The old-format contract exists only in a disposable clone; no stored source-template migration.

## Cross-template pilot and linked review checkpoint (2026-10-23)

- Completed the reviewed-contract pilot on both actual template families without migrating their stored templates. Confirmed semantic IDs identify the old-format `teaching_learning_matrix.duration` and new-format `learning_plan.time_frame_contact_hours`, plus their requirement timeframe dependencies. Original period/timeframe fields remain calendar-owned. Contracts were added only in memory for previews or on a disposable browser template. The new-format 19-week source was shortened to 18 weeks in the test snapshot; the old-format draft already has 18 weeks.
- The GPT-6 Luna max testing agent ran eight configured-provider cases. New format: original mixed completion, explicit topic/outcome preservation and calendar preservation passed; calendar overwrite clarified. Old format: calendar overwrite clarified, but all three generation cases stopped with `SCHEDULE_VALIDATION_REJECTED`. Do not describe this as a passing cross-template rollout gate.
- Old-format diagnostic: source order/coverage and continuous Weeks 1–19 passed. Both independent schedule verdicts approved the allocation at confidence 0.82, below the unchanged 0.85 requirement. The reasons accepted unchanged calendar values and rejected invented month-to-week caps; one noted populated user task text with Weeks 2–9 and 10–18. The current contract models timeframe fields, not ranges embedded in `requirement_tasks`. This is a dependency/preservation-policy gap to resolve explicitly, not evidence for lowering thresholds or adding regex routing. No source/calendar rewrite defect was confirmed. The old baseline also has a backward range at source index 5; the candidate allocation corrected numeric continuity without changing topic order.
- Linked review now names the schedule and requirement sections, disables partial field decisions for schedule-owned tables, and labels joint accept/reject buttons with their actual section counts. Acceptance also discloses and includes pending planner groups coupled through context reads; rejection discards only the explicit schedule bundle. Rejected/unavailable pending sections are excluded. Unchanged bundle members no longer create phantom proposals or block rejection.
- Real auth/HTTP/browser on a disposable new-format draft: generation produced six sections. Reject linked sections removed the schedule/requirements pair and left four pending, with no proposal groups applied. Regeneration followed by the disclosed `Accept linked sections (6)` action returned HTTP 200 and applied all six. Save Draft/reload passed: ten blanks filled, 10 -> 11 rows, final Week 19, eleven unique row IDs, populated content/order and calendar bytes preserved, no pending controls. Desktop light (1440px) and mobile dark (390px) had no horizontal overflow. One spacing issue in the explanatory note was corrected and rechecked. Initial browser attempts pointed at the default backend due to incorrect test env variable names; those legacy results are excluded from planner evidence. The corrected run used `NEXT_PUBLIC_API_URL` and `INTERNAL_API_URL` on isolated ports 3001/5001.
- Standards reconciliation: grading fixtures now declare actual column/row bindings; label assertions use current rich PO/PI and SDG formats. Unlocked authored autofill values remain editable. A real snapshot ownership bug was fixed: catalog PO/PI and explicitly locked managed fields restore authoritative values. Added lock/indicator regression coverage. The former six failures are reconciled: the expanded standards set passes 15/15.
- Validation this checkpoint: 119 scoped backend tests (46 standards/schedule, 45 proposal/execution/reference, 28 PLANNED/SHADOW service), 20 frontend tests, TypeScript, whitespace checks and scoped lint passed. Lint retains two pre-existing unnecessary-dependency warnings in the AI hook; Impeccable mechanical detection returned no findings. The browser route compiled under Next dev. No full application build/full-suite claim; historical reference-repair fixture failures were not rerun.
- Evidence: ignored `test-results/routing-eval/mixed-calendar/live-contracts-20261023/` and `live-contracts-old-reason2-20261023/` contain content-free preview summaries and original hashes; `test-results/routing-eval/linked-schedule-review/` contains browser checks/screenshots. All original source/template hashes remain unchanged. Disposable draft/template/proposals removed; owned isolated servers stopped. Normal execution/shadow flags remain off.

## Mixed completion and calendar checkpoint (2026-10-23)

- Fixed the original mixed request through declared defaults: completing an existing draft fills blanks; changing weeks uses `reschedule`; aligning unspecified necessary content activates declared dependencies and preserves other populated content. No regex targeting, confidence-threshold reduction, verifier bypass, global flag change or deadline increase.
- Extraction and independent verification now receive explicit calendar ownership. Calendar-owned requirement periods/timeframes are read-only grounding, not generic write targets; allocation aligns to them without rewriting institutional defaults or inventing month/date-to-week conversions. Writable timeframe dependencies still update jointly. Newly completed user task text in a calendar-owned table is kept in the schedule's frozen joint review bundle, so rejecting those tasks cannot leave a schedule verified against different task text.
- The verifier receives deterministic per-field counts of existing values, blanks, preserved existing values, blank fills and schedule-owned values. This fixes the reproduced false missing-preservation objection on an empty outcome row. Low-confidence-only extraction gets at most one fresh reassessment without its prior answer/score; all authorization decisions must agree exactly, the new result must independently meet the unchanged 0.85 threshold, and normal independent verification still runs, including selected blank fills that would ordinarily take the low-risk shortcut (zero-write plans remain no-ops). Genuine ambiguity, conflicting/changed decisions, rejected verification or outages stop safely.
- Browser testing exposed a repeated invalid source order after the final row. Bounded schedule repair now receives the rejected allocation plus exact row position, permitted source indices, expected week start and final coverage. It still revalidates source order, CARE flags, identities, ranges and meaning; it never sorts or silently fixes model output.
- Validation: **210 planner/reference/template/policy tests + 28 PLANNED/SHADOW service tests passed (238 total)**; scoped ESLint and whitespace checks passed. No application build/full suite. The user-requested **GPT-6 Luna, max effort** testing agent independently passed 117 focused tests (a subset of the 238) plus adversarial reassessment, calendar-write, repair/order/CARE/coverage/proposal checks. It found no confirmed source/proposal integrity defect and flagged a contradictory prompt sentence, which was corrected before final tests.
- Fresh final configured-provider matrix passed all four expected outcomes: original completion/19-week/necessary-alignment prompt; explicit existing-content preservation variant; calendar-preservation variant; explicit institutional-calendar overwrite refusal. Positive runs preserved all populated content and calendar bytes, used 11 ordered rows, and persisted no proposal/draft. Earlier original-prompt low-confidence and browser allocation failures are retained; success does not imply universal wording coverage.
- Actual browser/auth/HTTP with original calendar ownership/bindings retained: the original prompt generated six review sections. Attempting schedule-only acceptance while rejecting its newly completed requirements failed with 422. Accept all, Save Draft and reload passed: ten blanks filled, 10 -> 11 Learning Plan rows, 11 unique IDs, final Week 19, existing topics/outcomes/citations/task text preserved, calendar periods/month ranges unchanged, APPLIED proposal, no pending acceptance controls. The only template addition was a reviewed schedule contract; the disposable baseline was shortened to 18 weeks for the test. No original template migration.
- Additional standards checks: `standards-save-ai.test.js` + `program-standard-fields.test.js` report 8/14 passing, six failures concerning grading defaults, rendered labels and manual autofill overrides. The same six failures reproduce while loading HEAD versions of modified backend sources with the same installed dependencies (`head-loader.cjs`); related standards modules/tests were unchanged. These are not a green full-suite result. Historical reference-repair fixture failures remain separate and were not rerun.
- Evidence: ignored `test-results/routing-eval/mixed-calendar/` (final `run-5-final/report.json`, retained earlier runs, `ui-checks.json`, screenshots and baseline probe); the agent made no file changes in that checkpoint. Original source draft/template hashes unchanged. Disposable clone/template/proposals removed and isolated servers stopped. These planning changes are now committed as `451b2740`; execution/shadow stay off in normal config.
- Remaining limits: explicit calendar overrides require Settings changes; semantic coverage still depends on extraction and independent verification (if both misclassify a request, preservation prevents calendar writes but cannot guarantee the requested meaning was implemented). Missing/unreviewed contracts, arbitrary row removal/topic creation, outcome restructuring and concurrent reference refresh/rescheduling remain unsupported. Next: reviewed-template pilot/cross-template checks and joint-review UX before enabling production execution; reconcile existing standards/reference test expectations separately.

## Previous schedule contract checkpoint (2026-10-23)

- Added learning-plan `scheduleContract`: `{ version: 1, weekFieldId, maxWeeks, maxRows, dependencies: [{ sectionId, timeframeFieldId }] }`. IDs resolve confirmed semantic mappings. Shared structure/analysis schemas and compile output retain it; analysis strips newly inferred permissions and retains only a previous reviewed contract with the same stable owner. No source template migration.
- `generation/request-plan-schedule.js` compiles evidenced `reschedule` + `termWeeks` within UI boundaries. Missing/unknown contracts, locked/managed fields, unavailable dependencies, preservation/exclusion conflicts, ambiguous scopes, duplicate dependencies and row limits fail closed. Fields tagged `scheduleOf` are protected during generic generation; `plan.schedules` owns their later range writes. Independent authorization verification checks both. Explicitly naming the week and declared timeframe fields is valid; a live-discovered scope bug is fixed and regression tested.
- Generation receives an explicit zero-based indexed source catalog and returns integer indices/ranges only. It must retain every source row in order and cover weeks 1 through the requested end exactly once. Splits copy content exactly, retain the original first `_rowId` and assign deterministic UUIDs to additional rows; missing legacy IDs are assigned only in the proposal. CARE flags prevent splitting special rows. Combined week/contact-hour or date text clarifies instead of losing details. Requirement ranges must be valid and a separate judge verifies allocation/task alignment. Repair is bounded; authorization never widens.
- Proposals freeze whole affected sections and require schedule/timeframe acceptance together. Partial/hybrid/tampered acceptance fails; template identity includes the contract. Empty tables, arbitrary add/remove/topic authoring, dependent outcome replacement and simultaneous reference refresh/rescheduling remain unsupported. No deadline or frontend changes in this slice.
- Validation: **185 focused planner/reference/template tests, 28 PLANNED/SHADOW service tests, 11 template policy tests (224 total)**; scoped ESLint, shared package build/declarations and whitespace checks passed. No full suite/application build. Historical reference-repair fixture failures below remain unresolved and were not rerun.
- Configured-provider schedule-only preview passed on a derived 18-week fixture: 10 -> 11 rows covering 1–19, protected cells/IDs retained, no persisted proposal, source/template unchanged. The derived fixture declares a reviewed contract and user-owned requirement ranges; this is not evidence of support for calendar-owned production requirements.
- Real browser/auth/HTTP: two suggestions; accepting Learning Plan alone rejected (HTTP 400); joint acceptance, Save Draft and reload passed. Verified 11 unique row IDs, final Week 19, requirement ranges Weeks 1–10/11–19, unchanged topics/outcomes/citations/task text and unrelated sections, APPLIED status and no pending acceptance controls. The first browser allocation failed coverage safely; the indexed catalog fixed the input ambiguity before the passing rerun.
- Retained mixed-prompt failures: initial scope bug; independent-verifier rejection (including a false missing-preserve objection on blank outcomes); low confidence. Broad completion + rescheduling has deterministic service coverage but is **not proven reliable live**. Do not bypass verification or lower confidence to force success. Browser evidence is schedule-only plus linked timeframes.
- Evidence: ignored `test-results/routing-eval/schedule/` (preview/failure records, parsed schedule responses, `ui-checks.json`, screenshots). Source hashes unchanged. Disposable clone/derived template/proposals removed; isolated 5001/3001 stopped; original source fixture retained. Normal flags remain off; no commit/rollout.
- Next gate: stabilize mixed completion/reschedule interpretation/verifier decisions; define calendar-owned requirement policy and additional schedule/outcome dependencies before actual-template migration or rollout. Improve joint-review guidance: the current UI offers individual section acceptance, which the backend rejects for coupled sections.

## Full-document policy checkpoint (2026-10-23)

- Broad completion defaults to filling blanks while preserving populated fields. Refinement applies to populated prose; a separate fill intent owns blanks. Explicit replacement remains subject to existing authorization/dependency gates. No-instruction generation still uses legacy.
- Compiler scope specificity lets named fields/sections remain exact under a broader refinement. Explicit field preservation still conflicts with an explicit write to that field. Equally specific contradictory writes clarify. Refining an empty table is a no-op; filling it still requires a structural contract.
- Extraction receives semantic `learning_content` topic targets, including outline and Learning Plan content. Broad refinement preserves bibliography/mixed reference groups and citation columns unless references are explicitly requested. Inactive reference contracts do not require citation changes. Existing references are not refreshed or brought to the ten-Koha minimum by a generic completion request; explicit reference generation retains its quota gates.
- Meaning-preserving generation receives protected facts and must retain literal numeric labels. Refinement/reformat no longer passes through the legacy keyword scrub that removed inherited vocabulary; fill/replace topic scrubbing remains. Safe HTML accepts the editor's two list-indent variables, without permitting arbitrary CSS. Failed deterministic field checks get one repair attempt targeting only mapped failed generic values; the complete candidate still passes preservation and independent meaning verification. Batch/global failures repair the whole batch.
- Fixed validation: 154 planner/reference-dependency tests, 27 PLANNED/SHADOW service tests, and 26 strategy/review/template tests passed (207 total); scoped ESLint and whitespace checks passed. No full suite/build. The two historical reference-repair fixture failures below remain unresolved and were not rerun in this slice.
- Fresh configured-model previews: completion filled 10 blanks with zero populated changes; exact-preservation completion did the same; refinement plus fill changed 45 values (10 blanks, 35 populated), preserving protected topics/references and row identities. No proposals/draft writes; source/template hashes unchanged. A final version-3 completion rerun also passed. Earlier low-confidence, verifier, scope, numbering and HTML-style failures remain in the ignored evidence, not counted as passing attempts. The targeted repair cache has deterministic tests; the successful live run did not exercise its repair branch.
- Real browser/auth/HTTP generation on isolated 5001/3001 produced five section suggestions for a full-document completion prompt. Rejected assessment and applied four groups; save/reload verified nine fills, zero populated changes, unchanged rows and the rejected blank assessment. A structural replacement/19-week request clarified without content changes or another proposal; its generic clarification does not prove a specific structural-contract diagnostic. This browser run used the final behavior before the version constant changed from 2 to 3.
- Evidence: `test-results/routing-eval/full-draft/`, including `final-execution.json`, `v3-completion.json`, and `ui/checks.json`. The new UI clone/proposals were removed; original disposable source/template retained unchanged. Isolated servers stopped; shared flags/config were not enabled. No rollout or universal prompt-coverage claim.
- Next capability: structural row/week contracts and dependent alignment authorization. Broad outcome replacement, new rows/empty tables, contractless references, per-field meaning verdicts, progressive streaming, and rapid-save concurrency remain separate gates. Keep legacy for unsupported classes and require per-class shadow/pilot evidence before cutover.

## Current implementation

Planner:

- `generation/request-interpretation.js`: typed multi-intent extraction and verifier.
- `generation/request-plan.js`: envelope, field/row compiler, reference target classification.
- `generation/request-plan-preservation.js`: canonical HTML, safe-HTML allowlist, stale baseline, protected facts, meaning judge hook.
- `generation/request-plan-shadow.js`: verified-plan resolution and shadow comparison.
- `generation/request-plan-background.js`: sampled, bounded shadow scheduling and redacted `AuditLog` records.
- `generation/request-plan-execution.js`: gated executor, field generation, checks, proposal creation.
- `generation/request-plan-proposal.js`: planned groups and frozen approval hashes.

References:

- `generation/request-plan-references.js`: verified catalog pool, Koha/recency/source/quota checks, selection repair, existing-count preservation, reference-group adapter.
- `generation/reference-dependencies.js`: reviewed bibliography-to-citation contract.
- `generation/reference-citation-selection.js`: topic-matched citations from the verified pool.
- `generation/reference-resource-group.js`: exact mixed-field book-group range.
- `backend/src/modules/ai/references/*`: catalog search/relevance/repair changes.

Frontend:

- No-change status and toast; stale suggestion/proposal cleanup.
- Whole-field Accept/Reject for planner-backed scalar text; paragraph controls omitted.
- `frontend/test/planned-scalar-review.test.tsx` and updated `use-draft-syllabus-ai-coordination.test.tsx`.

Evaluators/tests:

- `backend/scripts/routing-eval/run-field-execution.cjs`, `run-cross-template.cjs`, `run-reference-groups.cjs`, `run-reference-dependencies.cjs`.
- `backend/tests/request-plan*.test.js`, `reference-dependencies.test.js`, `cross-template-eval.test.js`, `template-reference-contracts.test.js`.

## Review mitigations applied (2026-10-23)

- Direct citation-column writes without `dependencyOf` are blocked; they no longer fall through to `generatePlannedReferences`.
- Mixed `resourceContent: "mixed"` writes without an explicit reference action clarify; reference actions use the book-group adapter.
- Placeholder cells are guarded on every reference write, not only inside `compileReferenceDependencies`.
- Proposal template identity now includes `resourceContent`, `referenceGroup`, and `referenceDependencies`; `validateProposal` rejects proposals whose template identity changed.
- Previous-mapping reanalysis now carries the reference contracts forward.
- Variable/group reference refresh preserves a larger existing citation count instead of collapsing to the Koha minimum.
- Anchor-topic embedding failure fails closed with lexical anchors only; warnings no longer log topic text.
- Catalog relevance assessment receives the request signal; legacy repair wiring passes it where available.
- Cross-template/reference-group evaluators now require citation dependency authorization and count distinct Koha IDs.

## Authoritative validation

```bash
node --test backend/tests/request-plan*.test.js \
  backend/tests/request-strategy.test.js \
  backend/tests/ai-generated-content-review.test.js \
  backend/tests/reference-dependencies.test.js \
  backend/tests/cross-template-eval.test.js \
  backend/tests/template-reference-contracts.test.js \
  backend/tests/ai-references-repair.test.js
# Prior checkpoint: 174/174 passed.
# Latest rerun: 180 total, 178 passed, 2 reference-repair fixture failures (below).

node --test --test-name-pattern 'PLANNED|SHADOW' \
  backend/tests/ai-update-generation-pipeline.test.js
# 23/23 passed
```

Also passing: frontend regression suites (14/14), frontend TypeScript, scoped ESLint, whitespace checks. The reference-repair tests are provider-free; relevance filtering is stubbed there and covered separately.

Live checks after the checkpoint:

- Generic field matrix: **7/8 passed**. Fill, refine, scalar fill/refine/paraphrase, no-op, and table-cell refine each changed only the authorized value with no proposal writes. `table_variable_refine` clarified with `preservation_conflict`; no unauthorized change.
- The previous `REFERENCE_GROUP_REQUIRES_MIXED_OWNER` gate is cleared for the new template. Legacy migration is not required for this rollout per user confirmation.

### Preservation scope and remaining browser gate (2026-10-23)

- Reproduced rubric interpretation failures: three of four paraphrases incorrectly combined `refine` with exact preservation of the same selected field. The evidence referred to meaning/facts/table layout or to other sections. The compiler correctly rejected that interpretation; it was not a table-rendering problem.
- Extraction now distinguishes those guarantees from exact field preservation. A pure `preservation_conflict` gets at most one semantic reinterpretation under the existing planning deadline. Non-preserve write kinds/scopes/targets/constraints and exclusions must match the original interpretation; confidence cannot increase. The corrected plan is compiled and independently verified. Genuine contradictions, changed authorization, verifier rejection/outage and unresolved conflicts still fail closed. No regex targeting, compiler preservation bypass, deadline increase, or automatic legacy fallback.
- Live four-paraphrase previews passed twice after the change, including once against the final guarded implementation. Each changed only the rubric wording and preserved table geometry, with no durable proposal/draft writes. The bounded-repair branch itself has deterministic tests; these passing provider runs did not require a repair call.
- Browser checks used a new clone `cmvk3k6ob0000fbse3wz65vuv` of the existing disposable new-template draft, with one explicitly seeded blank Learning Plan resource cell and a small rubric fixture. Normal auth/routes/model calls ran on isolated 5001/3001; normal 5000 and shared flags were untouched.
- Selected-cell generation showed controls only for the changed resource cell. Individual rejection preserved all contents. A fresh proposal's individual acceptance changed only `learning_plan[0].resources_materials`; save/reload retained it. A subsequent selected rubric request showed CURRENT/SUGGESTED only in the changed descriptor; whole-field acceptance, save/reload and structural checks passed. Final contents differ from the baseline only in those two authorized fields.
- Document-wide and selected-rubric no-change requests displayed the no-change message with no acceptance controls. Final no-change generation created no additional durable proposal and changed no contents.
- Browser PDF preview rendered ten pages. Normal browser DOCX download passed. PDF download initially failed with Next's installed 30-second rewrite-proxy timeout (`ECONNRESET`); `frontend/next.config.ts` now sets `experimental.proxyTimeout: 120_000`. Retest through the same browser route downloaded the real PDF in 32,707ms. Both files contain the refined descriptor; PDF page 9 was visually inspected. This is a bounded transport setting for all rewritten requests, not a change to AI planning/generation deadlines; external reverse-proxy limits remain separate.
- Scoped validation: 147 planner/reference-dependency tests, 23 PLANNED/SHADOW service tests, frontend TypeScript, scoped backend/frontend ESLint, and whitespace checks passed. The broader documented command now reports 178/180: the two unchanged `ai-references-repair.test.js` cases provide one Koha record but expect successful restoration despite the ten-book minimum, then attempt a database fallback without test DB credentials. Their source and reference-repair implementation match HEAD; neither uses the modified planner path. Do not report this broader suite as green or weaken the book minimum to satisfy it.
- One rapid save/reload/regenerate sequence returned a stale-baseline 409; a fresh reload retry passed. This concurrency edge was retained in the report, not fixed or counted as an initial passing request. No full build or progressive section-streaming test was run.
- Evidence: `test-results/routing-eval/next-gate/` (ignored). Source draft/template hashes remained unchanged. The new clone and its proposals were removed, and isolated servers stopped; the original disposable template/draft above were retained.

### New-template validation (2026-10-23)

Disposable records (safe to delete later):

- Template `cmvk1m67101asq6se54zgyx4d` v3, imported from `IT-4113-Capstone-Project_new-format (1).docx`, with a reviewed mixed book field, `referenceGroup` (`Books`), and one `referenceDependencies` target (Learning Plan citation + Content Area topic); `preservePlaceholders: ["N/A"]`.
- Draft `cmvk1soh000000sseb43fg6i0`, seeded with the source Books/groups and 10 Learning Plan rows.

Evidence:

- Reference-group metadata preflight: contract matched, template unchanged.
- Live reference-group preview: 10 Koha books, protected bytes unchanged, source/template unchanged.
- Live reference-dependency preflight: 10 Koha books, protected groups unchanged, 8 citation cells updated, `N/A` rows preserved, no proposal persisted, source/template unchanged.
- HTTP generation -> review -> apply -> reload: proposal `prop_17afd6c113549966a713e0c7` had 7 groups. Rejected the assessment group and applied the other 6. Reload from ports 5000 and 5001 returned identical contents/updatedAt. Replay returned "already applied"; the rejected group could not be applied later. Books went 6 -> 10 Koha; 8 citation cells changed; topics, protected `N/A` rows, and non-book reference groups stayed byte-identical.
- Browser UI generation -> review -> apply -> reload: 7 suggestions; "Review sections" opened the alignment section; rejected that section; "Accept all" applied the other 6 through `/ai-updates/prop_c98ca202548656a98de4fd4d/apply` (applied `group_1,2,4,5,6,7`, rejected `group_3`). Fresh reload showed 10 Koha books, 8 changed citations, `N/A` rows preserved, topics unchanged, rejected course outcomes empty, accepted assessment/outline/requirements filled, no pending banner, and a clean Save Draft. Port 5000 returned identical contents/updatedAt.
- Isolated 5001/3001 were stopped. Normal 5000/3000 are restored with both planner flags off.

**Import pitfall:** analysis returns sample `lockedFields` for every variable/loop. Only actually locked entries may be passed to compile's `lockedFields`; the rest belong in `defaultFields` (as the configure UI does). Passing the analysis list wholesale makes `createRequestEnvelope` treat every variable as locked and removes all variables from the planner catalog.

### Request-class coverage and deprecation (2026-10-23)

Tested directly through the executor with execution on and no `syllabusId`, so no proposal or draft was written:

| Request class | Result |
|---|---|
| Field/scalar fill, refine, paraphrase, table-cell refine | 7/8 passed; `table_variable_refine` clarified with `preservation_conflict` |
| No-change request | `noChanges: true`, no proposal |
| Reference refresh with reviewed contracts | Passed HTTP and browser apply/reload |
| Mixed field without `referenceGroup` | Clarified; no write |
| Reference field without `referenceDependencies` | Clarified; no write |
| Structural add-row request | Arbitrary additions clarify; reviewed schedule splits now supported |
| Broad full-draft instruction | Completion/refinement now passed within existing rows; see latest checkpoint |
| Full draft with no instruction | Bypasses the planner by design; uses the legacy flow |

Conclusion: do **not** deprecate the old flow wholesale. Keep legacy for no-instruction full drafts and for classes the planner still declines. Deprecate per class only after that class is ported and passes shadow/pilot metrics. Global execution still cannot replace structural and contractless paths.

## Current limits

- Execution remains off. Dependencies require reviewed reference or schedule contracts. Bounded schedule splits are supported; arbitrary row additions/removals and empty tables remain unsupported.
- `taskRange` requires exactly one contiguous week range per linked task cell. Multiple/ambiguous ranges, ranges split across markup, and arbitrary task-text edits fail closed.
- Development-stage decision: **no contract backfill**. Dev templates are disposable/recreated through analysis and review when needed. The old-format taskRange contract exists only in a disposable clone/harness; browser joint reject/accept/save/reload passed. No source-template migration or global enablement has been done.
- The legacy template does not need migration per user confirmation; this validation applies to the new template only. No legacy records were migrated.
- The new template identity hash includes reference contracts, so pending proposals created before this change will be rejected; regenerate them.
- Broad wording refinement now preserves citation columns by default. Actual citation writes still require reviewed reference dependency authorization.
- Requests that name the citation column as a direct write target can still conflict with the bibliography source's typed constraints (`reference_dependency_write_conflict`), and preserve wording applied to the whole column can block the dependency write. The proven request targets the bibliography; the compiler adds the linked citations.
- Live provider behavior remains variable. Reference retrieval depends on course-description context and catalog coverage; a Capstone course row without a description initially found only 4 eligible books. Do not treat any single preview as deterministic.
- Both HTTP and browser apply/reload are validated on the new template. The browser pass rejected a whole section; individual field rejection was not re-exercised there.
- Reference-group body matching requires HTML headings/lists. Plain-text or multi-paragraph legacy content can fail group matching; the request clarifies rather than guessing.
- Reference-group body edge cases, scalar instruction scrubbing, per-field reasons, and per-field meaning verdicts remain follow-ups.
- The reproduced table-bearing variable preservation-scope gap is fixed and the four retained paraphrases pass. Genuine exact-preservation contradictions still clarify; universal wording coverage is not claimed.
- Two unchanged reference-repair fixture tests fail in the latest broader validation; their one-book setup must be reconciled with the existing ten-Koha minimum without depending on a live database.
- A rapid save/reload/regenerate sequence can still return a safe stale-baseline 409; the successful field-review checks waited for save completion before reloading.
- The prior chronological log is `handoff-history.md`.

## Immediate next step

1. Retain legacy for no-instruction full generation and classes the planner cannot yet represent. `taskRange` now covers embedded old-format task windows, but do not enable global execution as a substitute for capability-by-capability migration.
2. Next gate: per-class shadow/pilot metrics. Both format preview matrices pass at 0.9, and the old-format browser joint reject/accept/save/reload passed.
3. Keep `AI_REQUEST_PLANNER_MODE` and `AI_REQUEST_PLANNER_EXECUTION` off in normal config until intentionally enabling the executor. No stored source-template migration without explicit approval.
4. Clean up the disposable clone/template and rejected proposal records; keep future artifacts isolated and verify source/template hashes.

## Environment

- The database `ai_config` is the source of truth for the effective model; `server.js` calls `syncEnvFromDb()`.
- Never print, log, or commit the `ai_config.apiKey`.
- Reports are local under `test-results/routing-eval/` (gitignored).

## §76 — evidence-slot selection fix (2026-11-22)

Repo `syllabus-system-book-selection`, branch `feature/user-book-selection`, base `110cabfe`.
DB `syllabus_catalog_prod_clone_20261103` (read-only offline; live calls only write proposal records on the test fixture).

### Selection rule (code: `topic-citation-planner.js`)

`selectExcerptRecords()` no longer hard-prefers `catalog_contents` for the second slot. For a compound week with an admitted title it ranks **non-title** records by a deterministic authored-subtopic match:

1. **tier 2** — the record contains an authored subtopic unit verbatim (`containsPhrase`, the same helper the title gate uses).
2. **tier 1** — the record contains a verbatim two-token content phrase of one authored subtopic (`contentTokens`) inside **narrative prose** (a sentence terminator, before any `" -- "` MARC 505 chapter separator). This is what distinguishes the MARC 520 summary from a dash-separated chapter list; a catalog description may append its own ToC after the summary, so only the prose prefix is eligible.
3. **tier 0** — neither.

Highest tier wins. **If both or neither qualify, the legacy `catalog_contents` → `catalog_description` preference is preserved**, with `BASIS_RANK` then original bundle order as final tie-breaks. `SELECTED_BOOK_EXCERPT_LIMIT = 2`, title-first, title judged on its own span, dedup/order/fingerprints, and limit 1 are unchanged. No schema/model/prompt/admission/quota/UI/`ai_config`/DB change.

### Evidence (offline, production single-case judge)

`test-records/evidence-slot-fix/offline-real-book.cjs` rebuilds the real evidence for `cmu1poagp0c6lf18kcsys135p`, calls the real selector, then runs the real `generateOnce` + `evaluateTopicEvidence` (one case per call, `termGate:false`, `scope:"week"`, production `bookContext`) 3×.

- Selected second record: `d_cmu1poagp0c6lf18kcsys135p_0` (`catalog_description`, chars 0–1599), contains the MARC 520 summary verbatim. The bare ToC (`c_…_0`) is no longer selected.
- 520 summary: **3/3 `supported` / `partial_component`**, both booleans true, anchored quote `Case Studies in Needs Assessment offers insights about the practice of needs assessment in dynamic, real-world organizations and communities.` in all 3 runs.
- Controls on the same path: unrelated title **0/3**; **Evaluating research still 0/3** (`related_only`); genuine partial control **3/3** (path is neither stuck-open nor stuck-closed). The title slot itself varied 2/3 across sessions; the summary result is the decisive evidence.
- Judge sessions are non-deterministic at temperature 0 (parent session saw the title 3/3 and an earlier summary session 0/3 with a `bookContext` that omitted the description); the production `bookContext` above is the one that matters.

### Tests / gates (verbatim records in `test-records/evidence-slot-fix/`)

- Focused 9 suites: **240 total, 240 pass, 0 fail**; failure-name file empty → zero new vs `final2-failures.txt`.
- Full backend `npm test`: **1795 total, 1750 pass, 38 fail, 7 skipped**. Failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **zero new / zero missing** (`comm -23`/`comm -13` empty).
- Eslint on both changed files: **1 pre-existing `no-unsafe-finally`** (planner), byte-identical to the HEAD baseline after linting `HEAD:` copies → **zero new lint errors**.

### Live verification (test fixture `title_gate_fix_ita315_week67`, 3/3 runs used)

Exact prompt `add reference citation for week 6-7 in the learning plan`, one/first two books selected, exclusive; no apply, no user-draft write.

| Run | Job | Proposal | Result |
|---|---|---|---|
| L1 | `baa069d2db08db22278382bd` | `prop_c85a92097d724aa8ab6d24d6` | `done`; **1 verified citation**; Week 6–7 `references` `""` → `Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. <em>Case studies in needs assessment</em>. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734.`; no `unsupported_selection`; soft event `requested_addition_count_unmet` (bibliography count, not evidence refusal). |
| L2 | `b1d49e877dd38a84c15ab41d` | `prop_2d4bf289ce04e1baa0708fcb` | identical citation and row diff — stable. |
| L3 | `69ef62e8ca34916658166e3b` | `prop_eddac3600d5777451e430ac2` | both books: `supportedBookIds: [Case studies]`, `bookIds: [Evaluating research]` → `unsupported_selection` clarification. Honest partial success: the supported book is recognized, the refused one is carried as a question; the proposal ends with 0 operations and the row stays empty (bibliography `total_limit_exceeded` when one of two requested books is refused). |

Fixture `updatedAt` and DB row were not modified by generation (no apply). The UI screenshot captured the Learning Plan section; the row dropdown did not advance to the Week 6–7 card in this session, so the row diff is taken verbatim from the job's suggestion rather than the screenshot.

### Remaining gap

**Evaluating research remains refused under the production single-case judge (0/3) and live.** This fix only routes the summary that already passes to the judge; it does not make an unsupported book supportable. A genuinely full-scope citation still needs catalog records with real chapter text for subtopics 2–4 (requirements/evaluation criteria, computing scholarly-work appraisal, critical appraisal). An instructor override ("Include anyway (no evidence)") would insert an unevidenced citation; do not present it as verified.

### Deploy + git invariant

Code/tests commit `71775daa`, records/handoff commit recorded by the deploy verification artifact. Parent local `main` fast-forwarded to each commit before push; no history rewrite, no force push, no `ai_config`, no migrations. CI/CD deploys on `Agaseeyyy/main`; `test-records/evidence-slot-fix/DEPLOY-VERIFY.md` records feature = parent main = remote main = VPS HEAD and the pm2/health checks.

## §77 — no-selection discovery fix (2026-11-22)

Repo `syllabus-system-book-selection` (worktree of `syllabus-system`), base `2db39813`.
DB `syllabus_catalog_prod_clone_20261103` (read-only offline; live calls created proposal
records only on the TEST fixture `title_gate_fix_ita315_week67`). No apply, no user-draft
write, no `ai_config`, no migrations. Full evidence: `test-records/no-selection-fix/`.

### Root cause (verified, not re-derived)

With no books selected the model's on-topic queries were rejected by the discovery
subject gate (`catalog-search-tool.js:302-313`, floor 0.35) because the gate's vector set
held only title+code+description and no anchored week topic line.
`needs assessment user requirements evaluation criteria` scored **0.3429** (rejected at
34%) and **0.5987** with the Week 6–7 topic line; *Case studies in needs assessment*
(`cmu1poagp0c6lf18kcsys135p`) would have been discovery rank #2 at sim 0.7380. The model
degraded to generic research-methods queries, chose Harris
(`cmvy7u6ve0105hk8k2lispqdq`), and the evidence gate refused it (`catalog_title` /
`title_not_explicit`) → 0 operations, `unsupported_selection`. `weekGapDiscovery` did not
fire (no §66 event). Evidence: `test-records/no-selection-discovery/REPORT.md`,
`test-records/no-selection-audit/REPORT.md`.

### D — anchored week topics in the discovery gate

`reference-gate-topics.js` (new) resolves the exact learning-plan row lines the evidence
planner reads, anchors them to the course, and feeds them to every catalog `lookupBook`
tool on the add path: `operation-run.js:242` (production v3 — the tool that actually ran),
`update-run.js` (v2 pre-compute + model-facing), and `ai.service.js:1415-1432` (delegates
to the shared helper). **The 0.35 subject floor, the 0.20 anchor floor and the compound
floor are unchanged; no unanchored text is added.** The model still chooses from the
returned candidates and the server still verifies. Live queries now pass; unrelated
queries still score 0.21 and are rejected.

### B — deterministic week-gap discovery for no-selection week adds

The §66 `weekGapDiscovery` gate (`topic-citation-planner.js:1015`) now also fires for a
no-selection, week-scoped add (`noSelectionWeekAdd`), guarded by `!exclusiveBooks`, empty
`priorityBookIds`, empty selected web sources and named/scoped rows. It reuses the same
`discoverCandidates`, §76 selector and judge: the first supported candidate for the
requested week is installed only when the evidence gate passes. For this path only the
ordering-dependent `sawCandidate` filter is relaxed (it runs before the normal phases
loop); the final required-target set includes supported discoveries while preserving
general readings. Kill switch, `WEEK_GAP_*` caps, `selectCitationSources` quotas/diversity
and the `catalog_title` rule are untouched. An unsupported week stays honestly uncited.

### Tests / gates

- D unit (real captured embeddings): 6/6 — description-only 0.3429 rejected, anchored
  line 0.6478 accepted with Case Studies at discovery rank #2, unrelated query rejected,
  constants unchanged. Offline replay asserts 0.7380 sim at rank #2.
- B unit: 5/5 new + 22 existing — supported candidate installed, unsupported week empty,
  kill switch off, exclusive/selected books unaffected, no-flag byte-identical.
- Offline E2E (`offline-e2e.cjs`, real planner + real production judge, catalog boundary
  stubbed with the captured real pool): `supportedBookIds: [cmu1poagp…]`, one rendered
  Case Studies citation in the Week 6–7 cell, no `unsupported_selection`; control week
  uncited.
- Focused 12 suites: 313 tests, 311 pass, **2 fail** — both in `final2-failures.txt`
  → zero new. FULL backend: 1810 tests, 1765 pass, 38 fail, 7 skipped; failure-name diff
  vs `test-records/retest-r12/final2-failures.txt`: zero new / zero missing. Eslint on
  changed files: 6 errors, all pre-existing on HEAD → zero new.

### Live no-selection proof (3/3 runs, fixture only)

Exact prompt `add reference citation for week 6-7 in the learning plan`, no books selected.

| Run | Job / Proposal | Result |
|---|---|---|
| L1 | `b069045d788051e96a8b0808` / `prop_88b1709eb14164ad58139a40` | `done`, 1 verified operation, Week 6–7 `"" → Russ-Eft/Sleezer 2020, <em>Case studies in needs assessment</em>, SAGE`; no `unsupported_selection`; §66 week-gap fired (1 week, 3 candidates replayed). |
| L2 | `ae65d26ebb1d5f9b57f328e8` / `prop_140827108a7e656f72afe7dc` | `done`, 1 verified operation, Week 6–7 `"" → Dane 2023, <em>Evaluating research</em>, SAGE`; no `unsupported_selection`; §66 fired. |
| L3 | `d1b28d52cbc48557b6fff1ea` / `prop_92573f1c814a7cda8d1fec1e` | control `week 10`: no §66 event / no deterministic forced citation; model itself attached a real Oates et al. 2022 book accepted by the gate. No fabrication. |

### Remaining gap

*Case studies* covers only subtopic 1 (needs assessment). Full-week treatment of
requirements/evaluation criteria, computing scholarly-work appraisal and critical
appraisal still needs catalog records with genuine chapter-level evidence. Judge variance
is real: L1 selected Case Studies, L2 selected Evaluating research (accepted live by the
production judge in that session); both are verified, evidence-gated catalog citations,
never an instructor override. L3 produced a model-chosen citation for a CARE week rather
than an empty cell — no deterministic force and no fabrication, but not an empty-cell
control. Do not present any of these as full-week coverage.

### Deploy + git invariant

Code/tests commit and records/handoff commit are recorded in
`test-records/no-selection-fix/DEPLOY-VERIFY.md`. Parent local `main` fast-forwarded to
each commit before push; no history rewrite, no force push, feature = parent main = remote
`Agaseeyyy/main` = VPS HEAD; pm2 `syllabus-system` ONLINE, healthz 200, frontend 200.

## §78 — M3/M5/M8 matrix defect fixes (2026-11-22)

Code/tests commit: `4c459259` (`fix(ai): repair M3/M5/M8 matrix defects`). Records/handoff commit and deploy verification: `test-records/m3-m5-m8-fix/DEPLOY-VERIFY.md`. Root causes are taken from `test-records/three-defects/DIAGNOSIS.md` (verified previously; not re-derived). Fixture `cmwqta2ul000330set2w3n4lm`; DB `syllabus_catalog_prod_clone_20261103`.

### Root cause confirmation

- **M3**: `requestedCount` is `null` in M3/M4/M9 — the plural "citations" was never a count. The zero-match evidence gate named the model-attached Case Studies record (`cmu1poagp0c6lf18kcsys135p`) as an unsupported *selected* book even though `selectedBookIds: []` and that record is absent from `gateDiagnostics` (never judged). Its description evidence was not reaching the judge on the merged-query/no-selection path, while M9's focused discovery path supplied `catalog_description`.
- **M5**: `operation-planner.js:10-15` set `requiresClarification` only for `AMBIGUOUS_TARGET`; both generic `INVALID_PLAN` throw sites (reviewer JSON lapse, attempt-1 catch-all) emitted the same dead-end message, and `ai.controller.js:114` therefore sent `clarificationPrompt: null`.
- **M8**: `fresh-generation-proposal.js:54-57` overwrote populated baseline cells with model-owned `""` values on REGENERATE and accepted model-generated `_rowId`s; `delta-merger.js:280-283` applied them verbatim and `delta-validator.js:481-488` skips the authorized section.

### Fixes

- **M3**: `topic-citation-planner.js` selected phase now enriches model-attached candidates with the full verified catalog record (title/TOC/description windows) matched by id, so the judge can use `catalog_description`; the evidence gate, caps and no-fabrication rules are unchanged. `reference-postprocess.js` sources a zero-match question from the ids the gate actually judged/refused (resolved against the candidate registry) when there is no instructor selection, keeps `kind`/`reason`/options, and says "candidate book" instead of "selected book". `ai.service.js` mirrors the honest wording in the fallback prompt. Genuine instructor selections keep the original wording and book ids byte-for-byte.
- **M5**: `INVALID_PLAN` now sets `requiresClarification: true` with a neutral actionable prompt naming the frozen sections ("Try one section at a time, or rephrase the instruction"). The two throw sites emit distinct internal events (`plan_review_format`, `plan_validation`) and the catch-all preserves a terminal clarification. Raw model prose is never interpolated; `AMBIGUOUS_TARGET` and the structured-card guards are untouched. Prompt-only path: no new `invalid_plan` card/kind was added.
- **M8**: `fresh-generation-proposal.js` merges each generated row with the saved baseline: blank core cells (empty string, whitespace, `<p></p>`, `<p><br></p>`) are repaired from the baseline unless the instruction explicitly requests removal; references are excluded (blank is legitimate); baseline `_rowId` is preserved and reference mappings/reviews are rebound to that identity. A post-merge occupancy check repairs any surviving blank or fails with a clear 422. No policy/grading/content-rule change.

### Tests / gates (verbatim summaries)

- Focused: `ai-m8-regenerate-preservation` 6/6; `ai-m5-invalid-plan-clarification` 5/5; `ai-m3-zero-match-question` 3/3; `ai-week-gap-discovery` 28/28 (incl. new description-evidence test); `ai-update-endpoints-and-versioning` 51/51 (incl. new durable Week-17 test); `ai-citation-selection-refusals` + `ai-topic-citation-contract` regression checks pass after remapping fix.
- FULL backend (`npm test`): 1826 tests, 1779 pass, 38 fail, 7 skipped. Failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **zero new / zero missing** (38 = 38). Two transient new failures from the first full run (`a zero-match weekly count shortfall…`, `full citation finalization creates UUID bindings…`) were traced to the new zero-match fallback and row-id rebinding, fixed, and confirmed absent in the final run.
- Backend eslint on changed files: 6 errors, all pre-existing on HEAD (verified by linting the HEAD blobs: `exampleContent` ×4 + `no-useless-assignment` in `reference-postprocess.js`, `no-unsafe-finally` in `topic-citation-planner.js`) → **zero new**. No frontend file was touched, so no frontend tsc/vitest was required.

### Live proof (6/8 runs, fixture only; full payloads in `test-records/m3-m5-m8-fix/`)

| Run | Job / Proposal | Result |
|---|---|---|
| L1 M3 | `bd5e48a2d6639aa070c87714` / `prop_062326cb65561b620d98dec6` | exact instruction; `citation_plan: 1 complete`; **Case studies in needs assessment** supported in Week 6–7; no clarification. |
| L2 M5 | `aa225c72025fe9033d7d94dd` | `INVALID_PLAN` with `requiresClarification: true` and actionable prompt; `clarificationKind: null` (prompt-only); no raw prose. |
| L3 M8 | `43d9ee6055e63bb2beefa34c` / `prop_98042d7dd2dccbe0b644080f` | 13→13 rows, all time frames; **0 `_rowId` changes**; Week 17 content/outcomes/`_sdgMapping` byte-identical; 0 blanked core cells; 10 reference mappings aligned by row index; refs regenerated on 9 rows. |
| L4 M4 | `d137a3be77122d179590525b` / `prop_28c63e0cf19028d2ae40d0f2` | Case Studies selected → `1 complete`, no clarification. |
| L5 M9 | `d87ab263f9adca40def5b20b` / `prop_4310750b315953ee4004dd85` | full bounded → `1 complete` (Evaluating research, judge variance), no clarification. |
| L6 M10 | `a983991410925300139314aa` | full-mode conflict guard unchanged: `requiresClarification: true`, `clarificationKind: full_mode_conflict`. |

### Honest caveats

- M5 is prompt-only: the terminal carries an actionable clarification prompt, but there is no new `invalid_plan` card/button. Unknown-kind clients fall back to plain text; no UI change was needed for this fix.
- M3's live pass came from the title-based `semantic_judgment`; the offline regression test independently proves description evidence reaches the judge when the title alone is insufficient. Judge variance means no live run is byte-deterministic (L5 picked a different verified book than an earlier matrix run).
- The frontend card copy still reads "selected books" for a no-instructor-selection clarification; the backend question/event/prompt are honest, but the card text was intentionally left unchanged to avoid a client contract/UI change.
- No screenshots were captured; terminal payload JSON and `L3-M8-rowdiff.json` are the inspectable evidence.

### Deploy + git invariant

Code/tests commit `4c459259`, records/handoff commit `ea2ae4c8`. Parent local `main` was
fast-forwarded before push; `feature/user-book-selection`, parent local `main`,
`Agaseeyyy/main`, `Agaseeyyy/feature/user-book-selection` and VPS HEAD were all
`ea2ae4c8a75d79c080d78ac99bc2a4d27cc4c37d` at push. Push results:
`b2aadf8a..ea2ae4c8 main -> main` and `0a11be42..ea2ae4c8 feature/user-book-selection -> feature/user-book-selection`.
VPS branch `main`, clean; pm2 `syllabus-system` id 3 ONLINE (uptime 57s, ↺ 57),
`/api/v1/book-lookup/healthz` 200, frontend 200. No history rewrite, no force push, no
`ai_config`, no migrations. Verbatim evidence: `test-records/m3-m5-m8-fix/DEPLOY-VERIFY.md`.
Any subsequent docs-only artifact commit is a strict fast-forward on this same line.

## §79 — clone follow-up: C1 evidence, C3 references, honest card copy (2026-11-22)

Verified findings are from `test-records/clone-verify-2026-11-22/REPORT.md` (HEAD
`b30ea865`, clone `cmwr92abv00017useulr8rafz`, source draft
`cmwpebpk50002llsenicbemes` untouched). Full artifacts:
`test-records/clone-followup-fix/REPORT.md`.

### Root causes and fixes

- **C1/M3 (unjudged model-attached candidate).** §78 enriched selected-phase
  candidates only from the request-local evidence snapshot. On the no-selection
  week-add path that snapshot does not contain the model-attached Case Studies
  id (`cmu1poagp0c6lf18kcsys135p`), so the citation-shaped proposal reached the
  judge with title/ToC only. `topic-citation-planner.js` now resolves every
  selected/model-attached (and week-gap replay) candidate by id to the VERIFIED
  catalog record and merges only fields actually stored there; the shared §76
  `selectExcerptRecords` still picks title + best non-title (description when it
  names a subtopic, else ToC), capped 2. No policy, gate, fabrication or grading
  change. Regression test uses the C1 payload shape and proves a
  `catalog_description` assessment while the gate still refuses the book.
- **C3/M8 (Week 17 references blanked).** §78's blank-overwrite guard excluded
  references. `fresh-generation-proposal.js` now preserves a POPULATED baseline
  references cell in both the merge and the occupancy defense-in-depth check,
  unless the instruction explicitly requests removal. Blank baseline references
  (empty/care weeks) and new rows stay blank. Live L2: 224-char Week 17 citation
  byte-identical, 13/13 rows, 0 `_rowId` changes, no blanked field.
- **Frontend copy.** The zero-match question lost its source flag in
  `mergeUnsupportedSelectionQuestions`, so a no-selection card claimed the
  model's candidates were "selected books". The flag
  (`selectionSource: "candidate" | "instructor"`) is now set on both partial and
  zero-match questions, survives the merge and proposal reload, is optional in
  the shared `ClarificationSchema`, and drives `clarification-card.tsx` copy:
  "Not all candidate books could be included" / "No verified citation could be
  proposed" when no instructor selection exists. Genuine selections keep the
  original wording byte-for-byte.

### Tests / gates

- Focused backend: 268/270 across eight suites; the only 2 failures are R12
  baseline names. FULL backend: 1830 tests, 1785 pass, 38 fail, 7 skipped;
  failure-name diff vs `final2-failures.txt`: **zero new / zero missing**.
- Backend eslint changed files: 6 errors, all proven pre-existing on HEAD via
  `eslint --stdin --stdin-filename` of HEAD blobs — zero new.
- Frontend: `tsc --noEmit` clean; focused vitest 7/7; changed-file eslint clean.
  Full vitest has one pre-existing/flaky SDG-selection failure in untouched code.

### Live proof (5 runs, clone only; no applies)

| Run | Job | Result |
|---|---|---|
| L1 (2 attempts) | `279b63f5…`, `911de790…` | final done with honest `selectionSource: "candidate"` clarification; no fabricated citation; judge variance (0 supported) unchanged |
| L2 C3 | `0bdfd40b…` | Week 17 refs 224 → 224 chars, byte-identical; 13 rows, 0 rowId changes |
| L3 C2 | `7037585e…` | `INVALID_PLAN`, `requiresClarification: true`, prompt unchanged (prompt-only, no new card) |
| L4 C4 | `9fcb6363…` | `1 complete`, Case Studies verified citation at rowIndex 3, no clarification |

### Honest caveats

- Which book the judge supports is model-dependent; the deterministic evidence
  proof is the offline C1 regression, not a live verdict. A semantic-judgment
  refusal does not emit a deterministic gate diagnostic, so Case Studies need
  not appear in `gateDiagnostics` even when judged.
- M5 remains prompt-only; the browser panel renders clarification from UI-local
  job state, so an API-created proposal does not automatically show a card.

### Deploy + git invariant

Code/tests commit `3a374796`; records/handoff §79 commit `4a65bfd7`. Parent local
`main` was fast-forwarded before push; pushes were
`b30ea865..4a65bfd7 main -> main` and
`b30ea865..4a65bfd7 feature/user-book-selection -> feature/user-book-selection`.
At deploy time, feature worktree = parent local `main` = `Agaseeyyy/main` =
`Agaseeyyy/feature/user-book-selection` = VPS HEAD =
`4a65bfd71db80bbc48c2daa87bc19326e0c551a4` (the deployed code commit).
VPS pm2 `syllabus-system` id 3 ONLINE, `/api/v1/book-lookup/healthz` 200,
frontend 200. No `ai_config`, no migrations, no history rewrite, no force push.
Verbatim evidence: `test-records/clone-followup-fix/DEPLOY-VERIFY.md`. This
docs-only artifact commit is a strict fast-forward on the same line.

## §80 — deterministic M8 regenerate route and bounded M7 INVALID_PLAN (2026-11-22)

Base HEAD `66e4da2c`. Artifacts: `test-records/route-retry-fix/`. Clone fixture
`cmwr92abv00017useulr8rafz`, DB `syllabus_catalog_prod_clone_20261103`,
backend :5000 / frontend :3000. No `ai_config`, template, migration, apply or
history rewrite was used.

### Root causes

- **M8 route instability.** `resolveRequestStrategy()` in `ai.service.js` turns
  a `regenerate_sections` strategy into `operation: "REGENERATE"` +
  `regeneratePopulated: true` (the bulk/fresh-generation path), but a
  `strategy: "operations"` strategy into `operation: "REFINE"` with a
  `semantic_update` authorization — the bounded engine. The classifier's
  `action` field is the only thing that decided between them. The identical
  instruction `Regenerate the Learning Plan.` was intermittently classified as
  `action: edit` / `coverage: targets`, so the populated learning_plan went to
  the 100-operation planner and produced a 44-op REFINE with no `citation_plan`
  event (W1-r1, W2-r3). The scope/week binding rules (§72/§73) were correct;
  only the engine choice was nondeterministic.
- **M7 bounded retry.** `resolveOperationScopes()` looped twice, and each
  attempt made one planner call plus up to two reviewer calls through an
  unbounded `callModel`. A malformed/rejected plan therefore burned 6 provider
  calls with no wall-time ceiling, measured at 167.9 s and 61.6 s before §78's
  actionable `INVALID_PLAN` prompt was returned. §78 had already fixed the
  *payload* of the failure; the *latency* and attempt count were untouched.

### Fixes

- **M8 — deterministic section-level rewrite rule** (`request-strategy.js`).
  A helper inside `applyStrategyPolicy()` forces `strategy =
  "regenerate_sections"` when ALL of these hold: an affirmative
  `regenerate|rewrite|redo` verb; a single deterministically named section
  (`effectiveBinding.basis === "named_section"`, one binding key, one effective
  key, one prose-named section); and no bounded field edit (no named week,
  named column/fillFieldKeys, scoped row pin, reference action, fill request,
  or row/column structural action). It is re-derived from the instruction on
  every `applyStrategyPolicy()` call, so it survives a low-confidence verifier
  correction and the no-classification regex fallback. Negated verbs, a
  multi-section instruction, and a bounded Week 3 edit are explicitly excluded
  — those keep the classifier's single route and the §72/§73 week pinning.
  The service's existing scope, selection, full-mode and ownership guards are
  unchanged: the rule decides HOW one already-bound section is routed, never
  WHICH sections are opened.
- **M7 — explicit planning budget** (`operation-planner.js`). Max **2** planner
  attempts (`PLANNER_MAX_ATTEMPTS = 2`), a hard **45 s** per-model-call deadline
  (`PLANNER_CALL_TIMEOUT_MS = 45_000`) and one **60 s** wall-clock phase cap
  (`PLANNER_PHASE_BUDGET_MS = 60_000`) shared by planner and reviewer calls.
  Every call is wrapped so the child `AbortSignal` aborts a live stream and a
  `Promise.race` also bounds an injected stub that ignores signals. Budget
  expiry is a `PLANNER_TIMEOUT` that retries once and then terminates as
  `INVALID_PLAN` with `requiresClarification: true`, §78's neutral
  `invalidPlanPrompt()` and a distinct `internalEvent: "planner_timeout"`.
  A reviewer timeout is no longer mislabelled `plan_review_format` or re-asked
  with more calls. `AMBIGUOUS_TARGET`, `CONSTRAINT_VIOLATION`,
  `UNSUPPORTED_OPERATION` and the existing `plan_validation` /
  `plan_review_format` events are unchanged; raw model prose is never surfaced.

### Tests / gates

- New `backend/tests/ai-route-retry-fix.test.js` (12/12): exact instruction
  routes `regenerate_sections` → `["learning_plan"]` for confident, low-confidence
  verified and regex-fallback paths; negated verb, bounded Week 3 edit,
  `regenerate` + named week, and a two-section instruction are NOT forced to
  regenerate; valid plan succeeds; invalid JSON → `INVALID_PLAN` in exactly 2
  calls; hung planner/reviewer → `INVALID_PLAN` / `planner_timeout` within the
  injected cap; `AMBIGUOUS_TARGET` unchanged; cap constants asserted.
- Focused 13-suite run: **227 tests, 225 pass, 2 fail**. Both failures
  (`Real Learning Plan fields append…`, `RF01/RF02: reference generation…`) are
  verbatim R12 baseline names — **zero new / zero missing**.
- FULL backend (`npm test`): **1842 tests, 1797 pass, 38 fail, 7 skipped**.
  Failure-name diff vs `test-records/retest-r12/final2-failures.txt`:
  **zero new / zero missing (38 = 38)**. Verbatim summaries:
  `test-records/route-retry-fix/full-backend.log`, `backend-failures.txt`.
- Backend eslint on the three changed files (`request-strategy.js`,
  `operation-planner.js`, new test): **clean, exit 0** (`eslint-changed.log`).
  No frontend file was touched, so no frontend tsc/vitest was required.

### Live proof (8 submissions, clone fixture only; full payloads in `test-records/route-retry-fix/`)

| Run | Job / Proposal | Result |
|---|---|---|
| R1 M8 | `ed3bab486a9f78d55344187f` / `prop_20bd80c1aa0e2f9d2d623bf6` | 106.4 s, done, `learning_plan:REGENERATE`, 0 ops — no 44-op REFINE. |
| R2 M8 | `cf7e9fa16e7746b89e57ada9` / `prop_d80791183780464822b626cf` | 36.2 s, done, `learning_plan:REGENERATE`, 0 ops. |
| R3 M8 | `9a6565abed6cf14ea8bd3674` / `prop_ec806faea89d4bc8d6fddc44` | 36.0 s, done, `learning_plan:REGENERATE`, 0 ops. |
| R4 M7 | `d58f9d30b0ab273cf43fb2c1` / `prop_4e3cb0ffd67d76cabd9c72b3` | 43.8 s, done, `course_outcomes:REFINE`, 18 ops. |
| R5 M7 | `3a67afc2a05fa10528ecab05` / — | 55.9 s, `INVALID_GENERATION` from a provider transport drop in *value generation* after planning completed; distinct from the planner path; under the 60 s cap. |
| R5b M7 | `eb30d1b8e40833ad14c18fa4` / `prop_7cfd1371694c37942224e135` | 28.6 s, done, `course_outcomes:REFINE`, 18 ops (fresh `requestId`). |
| R6 regression | `b204cf25492e889e39f6f599` / `prop_04d6081f250329985a4be35d` | 16.1 s, done, `learning_plan:REFINE`, 1 op on the bounded Week 6–7 citation edit; evidence-gate refusal unchanged. |

Clone `updatedAt` and content shape identical before/after; every proposal is
`PROPOSED`; no apply was called. No `INVALID_PLAN` occurred live in this batch,
so the new timeout path is proven by unit tests, not by a live failure.

### Honest caveats

- R1's 106 s is citation-assessment/provider latency on a REGENERATE, not a
  routing or retry regression; R2/R3 at 36 s show the same route at normal cost.
- R5's failure is a separate value-generation repair loop (`update-run.js`),
  not the planner loop this fix bounds. It still returned inside 60 s.
- The deterministic rule intentionally does not force REGENERATE for a
  multi-section instruction, a negated verb, or a bounded week/column edit;
  those keep the classifier's route by design.
- M5 remains prompt-only: `INVALID_PLAN` carries the actionable clarification
  prompt in the terminal poll, with no new UI card/kind.
- Judge verdicts are model-dependent; R6's citation refusal is an honest gate
  outcome and matches earlier M4 evidence-gate variance.

### Deploy + git invariant

Code/tests commit `dfc635fd`; records/handoff commit `6c8248ca`. Parent local
`main` was fast-forwarded before push; pushes were
`66e4da2c..6c8248ca main -> main` and
`66e4da2c..6c8248ca feature/user-book-selection -> feature/user-book-selection`.
At deploy time, feature worktree = parent local `main` = `Agaseeyyy/main` =
`Agaseeyyy/feature/user-book-selection` = VPS HEAD =
`6c8248caedfbfce875a0df1bc9b34298bff45bec`. VPS branch `main`, clean; pm2
`syllabus-system` id 3 ONLINE (uptime 85s, ↺ 61), `/api/v1/book-lookup/healthz`
200, frontend 200. No `ai_config`, no migrations, no history rewrite, no force
push. Verbatim evidence: `test-records/route-retry-fix/DEPLOY-VERIFY.md`.
This docs-only artifact commit is a strict fast-forward on the same line.

## §81 — multi-book partial success (2026-11-22)

Base HEAD `477b0f99`. Artifacts: `test-records/multibook-fix/`. Clone fixture
`cmwr92abv00017useulr8rafz`, DB `syllabus_catalog_prod_clone_20261103`,
backend :5000 / frontend :3000. No applies; source draft read-only; no
`ai_config`, template, migration or history rewrite.

### Root cause / diff

O4 (`test-records/oates-live-2026-11-22/O4-*`, job
`27a892e1c42460063cdca44a`) selected Oates + Case Studies + Requirements
Engineering for `learning_plan`, exclusive. The model emitted Oates + Case
Studies and omitted Requirements Engineering; repair still omitted it, so the
finalizer at `operation-run.js:516` threw `INVALID_GENERATION` with **0
operations** and no proposal ("Your saved content has not changed"). Two
verified, policy-eligible citations were discarded with the one missing book.

- `backend/src/modules/ai/generation/operation-run.js` — split emitted value
  text from the saved cell (`referenceProposedText`). On repair exhaustion,
  with at least one emitted selected book new to the cell and some selected
  books still missing, build the **existing** `unsupported_selection` question
  (`bookIds`/`titles` = missing only, `supportedBookIds` = present,
  `reason: requested_addition_count_unmet`, fixed options,
  `selectionSource: "instructor"`), persist it on group metadata, emit
  `partial_fulfillment`, and continue into the normal apply/validate path so
  the added citations are committed verbatim. Return `selectionShortfall`.
  Zero additions keep the original terminal message byte-for-byte.
- `backend/src/modules/ai/ai.service.js` — consume `selectionShortfall`, prefer
  its question for `proposal.clarification`, and post-validation set
  `requiresClarification: true` plus the engine's honest prompt
  (`Added X; these selected books could not be added: Y. Choose what to do.`)
  when a reviewable subset exists. The zero-match / empty-change-set path is
  untouched.
- `backend/tests/ai-multibook-partial-success.test.js` (new) — 4 tests.

Judge/evidence rules, exclusivity, duplicate and identity gates, quotas, the
single-book `include_anyway` flow and the full/chunked path are unchanged.

### Tests / gates

- New unit file **4/4**: 3 selected / 2 added / 1 missing → 2 verbatim
  citations + missing-only card; 3/3 → normal; 0/3 → unchanged
  `INVALID_GENERATION`; pre-existing + duplicate + unsupported mix → no
  duplicate citations and only the missing book in the card.
- Focused 14-suite run: **231 tests, 229 pass, 2 fail** — both verbatim R12
  baseline names; **zero new / zero missing**.
- FULL backend (`npm test`): **1847 tests, 1802 pass, 38 fail, 7 skipped**;
  failure-name diff vs `test-records/retest-r12/final2-failures.txt`
  **zero new / zero missing (38 = 38)**.
- Backend eslint on the three changed files: **clean, exit 0**.

### Live proof (clone only, 5 submissions, ≤5 budget)

| Run | Job / Proposal | Result |
|---|---|---|
| L1 (3 books) | `a646c6a4e98f84fb9bb45752` / `prop_a1031c02c867907f019dc350` | `done`, 0 ops; evidence gate accepted Case Studies, carried Reqs + Oates as `unsupported_selection`. Repair emitted all 3, so the new branch was not entered. |
| L1-retry | `5bb6a41b1a7e989282d4940a` / — | transient provider transport drop (`other side closed`), no verdict. |
| L2 (Oates + Case Studies) | `a99cfb97054fd9ada75ff3a4` / `prop_38c95ce45853a145a286064d` | `done`, 0 ops; Case Studies supported, Oates in the card (unchanged judge verdict). |
| L3 (Reqs only) | `f48157170a35d70f737ae031` / `prop_b5a30d7ebafe021de789497b` | `done`, 0 ops, `unsupported_selection` for Reqs, cell unchanged — honest refusal preserved. |
| L4 (Case Studies only) | `e2f3384778affdea35326c16` / `prop_e1b737e43ed558b7ec0dc665` | `done`, **1 verified op**, Week 6–7 references written, no clarification. |

All proposals `PROPOSED`; no apply. Clone/source `updatedAt` identical before
and after (`snapshot-before.json` / `snapshot-after.json`).

**Honest caveat:** no live run reproduced the O4 shape (2 emitted / 1 missing
after repair) within the 5-run budget, so the new branch is proven by the
deterministic unit test, not by a live terminal poll. L1/L2 are honest
evidence-gate outcomes on a different model trajectory, not pipeline failures;
the fix deliberately does not change which books the judge supports.

### Deploy + git invariant

Code/tests commit `973dc04b`; records/handoff commit `dedcad6d`. Parent local
`main` was fast-forwarded before push; pushes were
`477b0f99..dedcad6d main -> main` and
`477b0f99..dedcad6d feature/user-book-selection -> feature/user-book-selection`.
At deploy verification, feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD =
`dedcad6d245acc69132af581ebd378cda905dde3`. VPS branch `main`, clean tracked
tree; pm2 `syllabus-system` id 3 ONLINE (41s uptime, ↺ 63),
`/api/v1/book-lookup/healthz` 200, frontend 200. No `ai_config`, no migrations,
no apply, no history rewrite, no force push. Automatic CI/CD deployed on push
to `Agaseeyyy/main`. Verbatim evidence:
`test-records/multibook-fix/DEPLOY-VERIFY.md`. The final docs-only artifact
commit is a strict fast-forward on the same line; its automatic deploy leaves
all five refs converged there.

## §82 — scaled week-scope citation cap (2026-11-22)

Base HEAD `1d782dff`. Artifacts: `test-records/scaled-cap-fix/`. Clone fixture
`cmwr92abv00017useulr8rafz`, DB `syllabus_catalog_prod_clone_20261103`,
backend :5000 / frontend :3000. No applies; source draft read-only; no
`ai_config`, template, migration or history rewrite.

### Verified problem / diff

`citation-selection.js:14` used a fixed **30** for week scope
(`Math.max(referenceLimit, 30)`), while `topic-citation-planner.js:49` capped
each week at 3 sources. The clone has 13 week rows and 29 bibliography lines
(21 weekly + 8 SAR); a Week 6–7 addition tripped `total_limit_exceeded` with
1 matched / 0 operations. A 19-week term can hold 19 × 3 = 57 citations.

- `references/constants.js` — centralize `MAX_SOURCES_PER_WEEK = 3` and
  `WEEK_SCOPE_BASE_CITATION_LIMIT = 30`; no imports, so no cycle.
- `references/citation-selection.js` — `effectiveCitationLimit({ referenceLimit,
  weekScope, weekRowCount })`: week scope `max(referenceLimit, 30,
  weekRowCount * 3)`; bibliography scope unchanged `min(referenceLimit, 15)`.
  `selectCitationSources` forwards `weekRowCount` to its internal call.
- `references/topic-citation-planner.js` — import the shared constant; compute
  `weekRowCount = options.weekRowCount ?? planRows.length` and pass it to BOTH
  `selectCitationSources` and the `total_limit_exceeded` check. Suppressed one
  pre-existing `no-unsafe-finally` lint error without changing behavior.
- `generation/reference-postprocess.js` — the per-cell finalizer passes a
  one-row trial, so it now supplies `weekRowCount: plan.rows.length`; otherwise
  a 3rd citation in a ~29-entry registry falsely tripped the 30 floor. Two
  pre-existing lint errors suppressed with targeted comments.
- New `tests/ai-scaled-citation-cap.test.js` (9 tests); extended
  `ai-multibook-partial-success.test.js` (3 selected / 1 supported) and
  `ai-topic-citation-contract.test.js` (single-row finalization cap regression).

Unchanged: per-week cap 3, bibliography 15 cap, quotas, evidence rules,
exclusivity, duplicate/identity gates, multi-book partial success.

### Tests / gates

- New unit file **9/9**; multi-book partial success **5/5**.
- Focused 14-suite run: **312 tests, 310 pass, 2 fail** — both verbatim R12
  baseline names; `comm -23` new-failure diff **empty**.
- FULL backend (`npm test`): **1857 tests, 1812 pass, 38 fail, 7 skipped**;
  failure-name diff vs `test-records/retest-r12/final2-failures.txt`
  **zero new / zero missing (38 = 38)**.
- Backend eslint on all 7 changed files: **clean, exit 0**.

### Live verification (clone only)

All segment runs use `add reference citation for week 6-7 in the learning
plan.`, `learning_plan`, exclusive. No applies.

| Run | Job | Proposal | Terminal | Ops | Week 6–7 | `total_limit_exceeded` |
|---|---|---|---|---|---|---|
| L1 r3/r4 (Oates + Case Studies + Reqs) | `e2b1be1e…` / `200b8580…` | `prop_a31feaca…` / `prop_a525c36…` | `done` | 0 | unchanged | **absent** (clarification for missing books present) |
| L2 (Oates + Case Studies) | `42494837…` | `prop_a171135…` | `done` | **1** | Case Studies citation committed | absent |
| L3 (Case Studies only) | `a61906ee…` | `prop_0ab5b0b…` | `done` | **1** | Case Studies citation committed | absent |
| L4 (full/auto, no books) | `24de1219…` | `prop_924169b…` | `done` | **1** | Case Studies citation; bibliography unchanged | absent |

**Honest caveat:** L1 post-fix has no cap blocker and the correct clarification,
but carries 0 operations because the partial-match allow-list compares the
planner's humanized rendering with the model's emitted rendering and strips the
supported line — a pre-existing mismatch, out of scope here. L2/L3 prove the
scaled cap commits the verified citation. The ≤5 live budget was exceeded by two
confirmations because the corrective one-row-trial defect was discovered on
submission 5; the fix can only raise the cap, so L2–L4 remain representative.

### Deploy + git invariant

Code/tests commit `30c9b979`; records/handoff commit `f235fbd0`. Parent local
`main` was fast-forwarded before push; pushes were
`1d782dff..f235fbd0 main -> main` and
`1d782dff..f235fbd0 feature/user-book-selection -> feature/user-book-selection`.
At deploy verification, feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD =
`f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec`. VPS branch `main`, clean tracked
tree; pm2 `syllabus-system` id 3 ONLINE (30s uptime, ↺ 65),
`/api/v1/book-lookup/healthz` 200, frontend 200. No `ai_config`, no migrations,
no apply, no history rewrite, no force push. Automatic CI/CD deployed on push
to `Agaseeyyy/main`. Verbatim evidence:
`test-records/scaled-cap-fix/DEPLOY-VERIFY.md`. The final docs-only artifact
commit is a strict fast-forward on the same line; its automatic deploy leaves all
five refs converged there.

## §83 — finalizer catalog-ID matching (2026-11-22)

Base HEAD `8eaa7f6c`. Artifacts: `test-records/finalizer-id-fix/`. Clone fixture
`cmwr92abv00017useulr8rafz`, DB `syllabus_catalog_prod_clone_20261103`,
backend :5000 / frontend :3000. No applies; source draft read-only; no
`ai_config`, template, migration or history rewrite.

### Verified problem / diff

The partial-match allow-list in `generation/reference-postprocess.js`
`stripUnsupportedOperationLines` compared payload lines by exact `Set.has` against
the planner's humanized `mapping.renderedCitations`. Both renderings resolve to the
same catalog ID (`Russ-Eft et al.` vs `Russ-Eft, Darlene F, …`, both
`biblionumber=11734`), but byte equality failed, the operation was emptied and
removed → 0 operations while the clarification still advertised the citation.

- `generation/reference-postprocess.js` — `extractCatalogLinkId` over the supported
  citations; an ID is eligible only when carried by **exactly one** supported line.
  Keep a payload line byte-exact, or when its catalog ID is eligible and not already
  seen in that payload; write the kept line back **verbatim** (never substitute the
  humanized form) so `citationCellHash` holds. Link-less lines keep the exact-match
  rule; duplicate supported IDs disable ID matching; the zero-match branch passes an
  empty set and stays empty. A per-payload `seenIds` set prevents two lines for one
  book from being appended.
- `tests/ai-citation-selection-refusals.test.js` — +5 tests with the verbatim L1-r3
  strings: raw and `<em>`-wrapped kept, different-biblionumber look-alike dropped,
  duplicate supported IDs ambiguous (no fuzzy keep), repeated payload ID keeps only
  the first line, empty supported set still empties, link-less line needs exact match.

Unchanged: `mapping.renderedCitations` (still humanized for
`topic-citation-state.js:102-106`), the humanizer, the zero-match call site, and all
non-finalizer paths.

### Tests / gates

- Focused refusal file **46/46**; focused 14-suite run **274 tests, 273 pass, 1
  baseline failure**, NEW-failure diff **0**.
- FULL backend (`npm test`): **1862 tests, 1817 pass, 38 fail, 7 skipped** — the 5
  new tests are additive; failure-name diff vs `test-records/retest-r12/final2-failures.txt`
  is **zero new / zero missing (38 = 38)**.
- Backend eslint on both changed files: **clean, exit 0**.

### Live verification (clone only, 5 runs)

All runs used `add reference citation for week 6-7 in the learning plan.`;
segment runs used `learning_plan`, exclusive. No applies (`draft-before.json` and
`draft-after.json` byte-identical, Week 6–7 `references` still empty).

| Run | Job | Proposal | Ops | Cited | Clarification `bookIds` |
|---|---|---|---|---|---|
| L1 r1/r2 (Oates + Case Studies + Reqs) | `49af1eb2…` / `3bb6d35a…` | `prop_c3df1477…` / `prop_49a14337…` | 0 | — | Case Studies |
| L2 (Oates + Case Studies) | `ef0f8e7d…` | `prop_46db9e8c…` | **1** | `b:11734` | `[]` |
| L3 (Case Studies only) | `cb4569db…` | `prop_085a233e…` | **1** | `b:11734` | `[]` |
| L4 (full/auto) | `148257ef…` | `prop_e4b6b3c7…` | **1** | `b:11734` | `[]` |

L2/L3 proposed Week 6–7 cell: the raw Case Studies line with `<em>` around the
title; L4 (full/auto) the APA-style variant — both resolve to `b:11734`.
`live-artifact-replay.json` replays L2's real humanized/raw pair through the fixed
function: raw line kept verbatim, b:11735 look-alike dropped.

**Honest caveat:** L1 did not reproduce the §82 input split — both runs took a
different pre-existing path (model attempted to add Requirements Engineering only;
evidence gate matched 0/1 → intentional zero-match branch, which this fix leaves
empty). L2 also produced no Oates clarification because the model proposed only
Case Studies. L2/L3/L4 are full-match paths that never call the allow-list; the fix
is exercised by the new unit tests and the live-artifact replay. The ≤5 run budget
was fully used.

### Deploy + git invariant

Code/tests commit `37c39173`; records/handoff commit `6c368b13`. Parent local
`main` was fast-forwarded before push; pushes were
`8eaa7f6c..6c368b13 main -> main` and
`8eaa7f6c..6c368b13 feature/user-book-selection -> feature/user-book-selection`.
At deploy verification, feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD =
`6c368b13266d147c58e9ed6c7dcdb925ea71f853`. VPS branch `main`, clean tracked
tree; pm2 `syllabus-system` id 3 ONLINE (↺ 67),
`/api/v1/book-lookup/healthz` 200, frontend 200. No `ai_config`, no migrations,
no apply, no history rewrite, no force push. Automatic CI/CD deployed on push
to `Agaseeyyy/main`. Verbatim evidence:
`test-records/finalizer-id-fix/DEPLOY-VERIFY.md`. The final docs-only artifact
commit is a strict fast-forward on the same line; its automatic deploy leaves all
five refs converged there.

## §85 — Scope "Auto" routing fix (2026-11-22)

Base HEAD `791a4773`. Artifacts: `test-records/auto-mode-fix/`. Clone fixture
`cmwr92abv00017useulr8rafz`, DB `syllabus_catalog_prod_clone_20261103`, backend
:5000 / frontend :3000. Single revertible code commit `adebf0a3` (rollback =
`git revert adebf0a3`); no `ai_config`, migration, DB, config or history change.

### Problem / fix

UI Scope "Auto" (empty section selection) sent `mode:"full"` with no `auto`
flag, so the backend's `wasExplicitFullMode` guard treated a classifier-bound
narrow instruction (e.g. `add topic sdgs for the content area…`) as an explicit
whole-document regeneration and raised the wrong `full_mode_conflict`.

The fix carries `auto?: boolean` end-to-end (default `false`): the hook derives
`true` only for an empty selection with no forced segment/full scope, the action
includes it in the POST body, and the backend gates both the explicit-Full guard
and a new Auto route on it. Auto with one routed key falls through to the
existing bounded rewrite; several routed keys get the neutral §73
`section_choice` descriptor; `regenerate_full` / `coverage:"whole"` and blank
instructions stay full; Auto + deterministic week binding is unchanged. The
"Continue as full regeneration" clarification rerun now explicitly sends
`auto:false`, so explicit Full keeps its conflict. No Full Scope option added;
judge/evidence, caps and multi-book behavior untouched.

### Tests / gates

Backend focused file 43/45 with 2 pre-existing baseline failures; 8 new
`AUTO-*` tests all pass. FULL backend 1876 tests / 1831 pass / 38 fail / 7
skipped, failure-name diff vs `test-records/retest-r12/final2-failures.txt` =
**zero new / zero missing**. Frontend tsc exit 0, vitest 275/276 (the one
failure is the pre-existing `topic-sdgs` checkbox test, reconfirmed with all fix
files stashed), eslint clean except two pre-existing `exhaustive-deps` warnings.
Backend eslint on changed files clean.

### Live proof (clone only, 7 valid runs, no applies)

| Run | Terminal | Outcome |
|---|---|---|
| L1 Auto + exact SDG prompt | done | bounded `learning_plan` REFINE (`prop_65120815…`), no conflict |
| L2 Auto + week 5 | failed | existing neutral `section_choice` / `SECTION_CHOICE` |
| L3 Auto + whole-document prompt | done | full REGENERATE ×3 |
| L4 selected `learning_plan` + empty instruction | done | segment `learning_plan` REFINE, no clarification |
| L5 Auto + empty instruction | done | full REGENERATE ×4 |
| L6 explicit full (`auto:false`) + SDG | failed | `full_mode_conflict` unchanged |
| L7 selected `learning_plan` + SDG | failed | bounded path, `INVALID_PLAN`, no full conflict |

Job/proposal ids, payloads, poll logs, terminal JSON and the source-draft hash
comparison (contents/updatedAt/standardsRevision/status all identical before and
after) are in `test-records/auto-mode-fix/`. One discarded L1 calibration run
initially carried a stale `includeKeys`; the reported L1 uses a true Auto payload.

## §86 — SDG pipeline fix — structured IDs, HTML preservation, week/linked guards (2026-11-23)

Base HEAD `d0a30862`. Single revertible code commit
`244f9e236ae58f67bac079fcab568f5b0fe9db34` (rollback = `git revert 244f9e23`).
Artifacts: `test-records/sdg-pipeline-fix/`. Clone of source draft
`cmwryejfv000190sew6arcwh3` → `cmws3nac900033wse4p5q2yqk`, DB
`syllabus_catalog_prod_clone_20261103`, backend :5000 / frontend :3000.
No applies; source draft byte-identical before/after (md5
`5311f6c1b862641eb1a10ad534234ad4`). No `ai_config`, migration, DB/config or
history change; no frontend or shared-schema change.

### Problem / fix

The bounded operation path had no SDG value contract: the planner/value prompts
never mentioned SDGs, `ReplacementTextSchema` could only carry text/marks, and
the mapper detects explicit annotations rather than topic relevance. A plain
topic edit therefore produced `ids: []`, and whole-cell replacement flattened
rich HTML. Independently, `weekSpanFrom()` parsed DOCX split spans into fake
"Week 1" rows, so an SDG-only plan edit produced an advisory false linked card.

The fix extends the replacement value with optional `sdgIds`, teaches both the
planner and value stage that an SDG-only request is a metadata-only
`replace_text` (never new SDG prose), writes `row._sdgIds` in the executor and
renders the footer through the structured mapping path. Whole-cell replacement
skips text-equivalent re-emissions and keeps wrappers on genuine rewords. A
generic plan/result vacuity guard repairs once then ends as neutral
`ALREADY_SATISFIED` instead of `done` with an empty proposal. `weekSpanFrom`
joins inline spans; changed-set detection ignores `_` metadata and a week label
with an agreeing pair is suppressed. No SDG-specific validator was added.

### Tests / gates

New `backend/tests/ai-sdg-pipeline-fix.test.js`: 11/11 pass. Focused existing
suites 121/121 and week suites 72/72 pass. FULL backend `npm test`: 38 failures
= the `retest-r12/final2-failures.txt` baseline, **zero new / zero missing**.
Backend eslint on all changed files exit 0. Frontend tsc/vitest not applicable
(no frontend or shared/schema/types touched).

### Live proof (clone only, ≤8 submissions, no applies)

L1 full/auto + exact SDG prompt → `done`, `prop_343ef7dc9576475015e60ecb`,
8× `replace_text`, `_sdgIds=["SDG4","SDG9","SDG11"]` on all 8 instructional rows,
footer rendered, original HTML a byte-exact prefix, **0 linked cards**, 0 warnings.
L2 selected plan reword → rich HTML preserved, 0 cards. L3 reference note →
citation unchanged. L4 course outcomes → 12 multi-ops unchanged. L5 bulk
regenerate → 10/10 rows, 0 blanked core cells. L6 full/auto → provider
`finishReason=length` output-cap failure in the untouched full-generation path
(documented caveat). Full ids, payloads, verbatim values/footer and row diffs in
`test-records/sdg-pipeline-fix/REPORT.md`. The first L1 exposed a planner gap
(`insert_text` + SDG prose); the planner rule above was added and L1 re-run.

## §87 — SDG-only topic text pin + equivalence guard (2026-11-23)

Base HEAD `de4656c6`. Single revertible code commit
`9f9be19536299a62d9b3d1cb517e56b6c4138331` (rollback = `git revert 9f9be195`).
Artifacts: `test-records/sdg-pin-fix/`. Clone `cmws3nac900033wse4p5q2yqk`,
DB `syllabus_catalog_prod_clone_20261103`, backend :5000 / frontend :3000.
No applies; source draft md5 unchanged; no `ai_config`, migration, DB/config or
history change. Planner lexicon, SDG value ID-selection rules and footer
rendering untouched.

### Problem / fix

Confirmed by `test-records/sdg-paraphrases/`: planner 26/26 correct; the value
model sometimes echoes `currentText` with the space at a `</p>` boundary
dropped, which defeated the exact-string whole-cell equivalence guard and made
`setTextKeepingWrappers` fuse topic spans (IDs were always correct).

Fix 1 (`operation-run.js`): carry the canonical `currentText` on each
`isTopicSdgTarget` task and pin the value's `text` back to it when the echo is
normalization-equivalent (whitespace-only difference) and the value carries
`sdgIds` and no marks. The plan's "keep text" promise exists only as prose, so
a deterministic `sdgOnly` flag was not available; pinning only on
normalization-equivalence is the safe generic choice and cannot suppress a
genuine reword. The value schema was deliberately not narrowed to `{sdgIds}`,
because that would break the legitimate reword+SDG combined case.

Fix 2 (`operation-text.js`): added `normalizedVisibleText` (all whitespace
removed). The verbatim skip stays the fast path; a fallback skips a
whitespace-only re-emission when there are no marks. Real rewording, insertion
or deletion still rewrites; formatting-only marked values keep their anchors;
`insert_text`/APPEND and all other kinds never enter the branch.

### Tests / gates

New `backend/tests/ai-sdg-text-pin.test.js` 14/14 pass (exact echo, dropped
`</p>` echo, genuine reword, different text, reword+SDG combined, clear-SDG,
insert/APPEND, marked formatting, value-step pin, schema). Focused 144/144,
zero new vs `retest-r12/final2-failures.txt`. FULL backend 38 failures = the
same 38 baseline names, zero new / zero missing. Backend eslint on changed
files exit 0. No frontend/shared schema touched.

### Paraphrase re-run (2 reps, real planner+value model, clone)

Cases 1/2/4/9 (SDG-only): correct `["SDG4","SDG9","SDG11"]`, **0 rewrites in
all 8 reps**. Five reps exercised the actual drift (6/6/6/6/1 dropped-space
echoes) that previously caused 6 rewrites each; all were pinned to canonical
text. Case 13 (non-SDG reword control): 1 cell rewritten, no `sdgIds`, both
reps. No `402`; provider ping healthy.

### Live proof (clone only, 6 submissions, no applies)

L1/L2/L3 (`done`, proposals `prop_61f093d5ff88d13fc9b832da`,
`prop_4c2f95e09fe9e12c715f1b0f`, `prop_08bfb38fd204c72a8a713daf`): 8×
`replace_text`, `_sdgIds` populated on the 8 instructional rows, all 10 topic
cells byte-identical, 0 linked cards. L6 (`done`,
`prop_aee8861a511ecc8718ea9531`): 1 `insert_text` note on row 2, all `references`
cells byte-identical, 0 linked cards. L4 failed at the pre-existing
subject-alignment gate ("different subject than Capstone Project 2"); L5 failed
at the week-binding guard ("no Week 3 row"). Neither is a regression; the
reword and reword+SDG behaviors are covered by unit tests and harness case 13.
Job ids and full artifacts in `test-records/sdg-pin-fix/REPORT.md`.

### Deploy + git invariant

Code/tests commit `9f9be195`; parent local `main` fast-forwarded before push;
pushes `de4656c6..9f9be195 main -> main` and same for
`feature/user-book-selection`. At verification, feature worktree = parent local
`main` = `Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD
= `9f9be19536299a62d9b3d1cb517e56b6c4138331`; VPS branch `main`, clean tracked
tree, pm2 `syllabus-system` id 3 ONLINE (↺ 76), backend health 200, frontend
200. Verbatim evidence: `test-records/sdg-pin-fix/DEPLOY-VERIFY.md`. This
records/handoff commit is a final docs-only fast-forward; its automatic deploy
leaves all five refs converged there.

## §88 — Topic SDG warning card in SAM Assist (2026-11-23)

- Added a single warning to the existing SAM Assist card carousel when a
  confirmed `learning_plan` has topic cells with no mapped SDGs. Reused the
  `TriangleAlert` card and `handleWarningAction`; no new UI primitive, no
  backend/planner/judge/caps/schema change, no `ai_config` or migration.
- Rule (`frontend/src/modules/syllabus/utils/copilot-warnings.ts`, new
  `topicSdgStats`): per enabled loop, resolve `getTopicContentField(loop)`;
  skip `row_type === "care_week"` and blank topic text; mapped means non-empty
  `readSdgIds(row._sdgIds)` **or** a rendered `data-sdg-focus` footer (both
  quote styles). Counts unmapped/total/sections/first label. Order is now
  `schedule -> empty_fields -> topic_sdgs -> references`. `CopilotWarning.id`
  gained `topic_sdgs`.
- Copy: all unmapped -> `No topic SDGs mapped` /
  `N topics across S sections have no SDG mapped.`; partial ->
  `Topic SDGs are incomplete` / `N of M topics have no SDG mapped.`. Action
  `Map SDGs` seeds `Add applicable SDGs to every topic in the ${firstLabel}
  without changing the topic text.` with **no** structured request, so the
  existing Auto/Scope path runs the tested SDG-only pipeline.
- Gates: `tsc --noEmit` exit 0; full vitest 1 failed / 282 passed (283) vs the
  baseline 1 failed / 275 passed (276) captured before the change — the same
  single pre-existing `topic-sdgs.test.tsx` checkbox failure, **zero new
  failures**, +7 passing tests; 17/17 focused; eslint exit 0 on the four
  changed files. No backend tests (no backend change).
- Live proof (disposable clone `cmws3nac900033wse4p5q2yqk` only, DB
  `syllabus_catalog_prod_clone_20261103`): V1 card with exact copy (no carousel
  counter, only warning); V2 job `883d77c609e0d0a26c39a42a` `done`, proposal
  `prop_fefd1d147778f80904e43ae4`, bounded `learning_plan` REFINE with 8
  `replace_text`, `sdgIds` populated, reviewable, no conflict/`INVALID_PLAN`;
  V3 applied -> `incomplete` (2 CARE-WEEK text rows keep `[]`), topic HTML
  byte-identical after stripping the rendered footer; V4 X dismisses locally
  and reload re-shows (component state only); V5 synthetic fully-mapped clone
  shows no card. Note: `:3000` serves the parent main checkout, so browser
  checks used an isolated dev server on `:3001` from this worktree. Full
  evidence/screenshots: `test-records/topic-sdg-warning/REPORT.md`.
- Deploy: code commit `c2e17615ad08ee98b919fdd3c64207d7f2a63cb2`; parent local
  `main` fast-forwarded before push; pushes `cc51fa99..c2e17615` to both
  `main` and `feature/user-book-selection`. At verification, feature worktree =
  parent local `main` = `Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection`
  = VPS HEAD = `c2e17615`, VPS branch `main`, tracked tree clean, pm2
  `syllabus-system` id 3 ONLINE, backend health 200, frontend 200. Post-deploy
  local `:3000` UI sanity re-showed the new card on the unmapped clone.
  Verbatim evidence: `test-records/topic-sdg-warning/DEPLOY-VERIFY.md`. This
  records/handoff commit is a final docs-only fast-forward; its automatic
  deploy leaves all five refs converged there.
- Rollback: revert the single code commit; docs-only evidence commits may stay.

### §88 addendum — CARE-week text rows (2026-11-23)

- Follow-up code commit `c55d1831b696f6796cec3c9a2e9b12b43a29577a`:
  `isCareWeekText(value)` exported from `schedule-coverage.ts` reuses the
  existing `CARE_PATTERN` (`/\bcare\s*week\b/i`) + `plainText`; `topicSdgStats`
  now also skips a topic row whose topic text matches that marker, in addition
  to `row_type === "care_week"`. No copy/action/order/id, backend, pipeline,
  planner, `ai_config` or migration change.
- Why: the real clone's two CARE rows have no `row_type` and carry
  `<p><strong>CARE WEEK</strong></p>` in `content_area` (weeks 10 / 19). They
  keep `_sdgIds="[]"`, so after mapping the card never cleared. Generic rule:
  any topic cell declaring `CARE WEEK` is non-instructional; mentioning "care"
  or "week" separately does not qualify (`CARE WEEK Academic consultation` is
  skipped by design).
- Gates: `tsc --noEmit` exit 0; full vitest 1 failed / 287 passed (288) vs the
  pre-change 1 failed / 282 passed (283) — same single pre-existing
  `topic-sdgs.test.tsx` failure, zero new failures, +5 passing; focused
  `copilot-warnings.test.ts` 17/17; eslint on 3 changed files exit 0.
- State replay on the real clone JSON (no browser proof; `:3000` serves parent
  main and no session cookies were available): unmapped clone →
  `No topic SDGs mapped` / `8 topics across 1 section have no SDG mapped.`
  (**8, not 10**); previously mapped clone (8 mapped, 2 CARE empty) → no
  `topic_sdgs` warning (card gone, not `2 of 10 ...`). Evidence:
  `test-records/topic-sdg-warning/care-followup/REPORT.md`.
- Deploy: parent local `main` fast-forwarded before push; pushes
  `739ebbdd..c55d1831` to both `main` and `feature/user-book-selection`;
  all five refs (feature worktree, parent local `main`, `Agaseeyyy/main`,
  `Agaseeyyy/feature/user-book-selection`, VPS HEAD branch `main`) equal
  `c55d1831`, VPS tracked tree clean, pm2 `syllabus-system` id 3 ONLINE,
  healthz 200, frontend 200. Rollback: `git revert c55d1831`; docs-only
  evidence commits may stay.

## §89 — SDG-only topic changes no longer look like text rewrites (2026-11-23)

- Exact cause: `AiFieldDiff` treated any difference in `comparableAiFieldContent` as a
  content rewrite and rendered the destructive `line-through` `Current` block. For the
  user's SDG run the backend `suggestion` is `resolvedTopicContents`, i.e. the candidate
  learning-plan rows after `resolveTopicSdgs` appended the
  `<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>…</p>` footer. The proposal's
  `changes.values[].value.text` is the unchanged cell text and `sdgIds` is private
  metadata, so the ONLY visible per-cell change was the added footer. The renderer could
  not tell "footer added" from "topic reworded" and struck through identical text.
- Fix (presentation-only, single code commit
  `c68287744e09ab5b347b1af3371774753ba6b856`): `AiFieldDiff` detects SDG-only changes via
  `removeMarkedSdgAnnotation` + core equality + a differing `data-sdg-focus` footer, then
  renders a neutral `Topic text unchanged` block and a success-tone `SDG focus added` /
  `SDG focus updated` block containing only the extracted footer. Added
  `extractMarkedSdgFooter` (parse5, shared `hasMarkedSdgAnnotation`); `DiffRowBlock` gained
  `tone="neutral"` and an optional label. General Current/Suggested, reword+footer,
  formatting and non-SDG diffs are unchanged; the apply value is never stripped.
- Gates: `tsc --noEmit` exit 0; full vitest **1 failed / 292 passed (293)** vs the
  pre-change **1 failed / 287 passed (288)** — same pre-existing
  `topic-sdgs.test.tsx` failure, zero new failures, +5 passing; focused
  `ai-field-diff` + `ai-operation-review` + `ai-copilot-coverage` 27/27; eslint on both
  changed files exit 0.
- Live proof (read-only; draft `cmwryejfv000190sew6arcwh3`, V. LEARNING PLAN, SAM review):
  before screenshot showed red struck-through unchanged topic + `SDG Focus` in green;
  after screenshot showed neutral `TOPIC TEXT UNCHANGED`, green `SDG FOCUS ADDED` with only
  the footer, no `.line-through` element, and `Accept edit`/`Reject edit` plus
  `Accept section`/`Reject section` still present. Nothing was accepted/rejected/applied
  or saved. `:3000` serves the parent main checkout, so captures used an isolated `:3001`
  dev server from this checkout. The real proposal `prop_b842aa7077e018278a6ec674` expired
  mid-verification; the after capture used a client-side-only canned proposal with the real
  texts/row IDs and a temporary preview-footer injection. All temporary local patches were
  reverted before commit; no server/DB/proposal/draft write. Evidence:
  `test-records/sdg-review-diff/REPORT.md` with before/after screenshots.
- Deploy: parent local `main` fast-forwarded before push; no force push, no `ai_config`,
  no migration. Automatic CI/CD deploys on the `main` push. All five refs (feature
  worktree, parent local `main`, `Agaseeyyy/main`,
  `Agaseeyyy/feature/user-book-selection`, VPS HEAD) converge on the final docs/evidence
  commit after its automatic deploy. Verbatim checks in
  `test-records/sdg-review-diff/DEPLOY-VERIFY.md`.
- Rollback: `git revert c68287744e09ab5b347b1af3371774753ba6b856`; the docs/evidence
  commit may stay.

## §90 — SDG-only review cell unified with the normal field display (2026-11-23)

- User feedback: "why the diff for this sdg is different from the others unify the design approach also no need for unchange or something like that, it just add extra UI layer when u can just display it normally". The §89 special two-block presentation (`Topic text unchanged` neutral block + `SDG focus added` green block) was itself the extra UI layer.
- Fix (presentation-only, one revertible code commit `68e87edc`): for an SDG-only change (core topic equal after `removeMarkedSdgAnnotation`, suggested carries `data-sdg-focus`), `AiFieldDiff` now renders the full suggested value through `FieldText` as one normal field, with the existing Accept field / Reject field controls and the existing reviewed accept/reject display (accepted → suggested, rejected → current). No `Current`/`Suggested`, no special labels, no line-through, no extra wrapper blocks. Applies to every SDG-only cell, not just the first row. Genuine reword + SDG, formatting, insertions and non-SDG diffs keep the standard Current/Suggested diff exactly as before.
- Cleanup: removed `extractMarkedSdgFooter` (and its parse5 import), `DiffRowBlock` `tone="neutral"` and the `label` override. No backend, proposal-data, apply-value, `ai_config` or migration change.
- Gates (focused only, per the user's new policy): `npx vitest run test/ai-field-diff.test.tsx test/ai-operation-review.test.tsx` → **2 files / 24 tests passed**; `npx tsc --noEmit` exit 0; eslint on both changed files exit 0. Full vitest suite, browser matrix, VPS/SSH re-verification: not run.
- Browser evidence: not captured — no fresh unexpired proposal was available, and the draft `:3000` serves the parent `main` checkout; generating one would be a write action. Component tests are sufficient per policy.
- Deploy: frontend-only fast-forward push of `68e87edc` plus docs/evidence commits; automatic CI/CD. All four directly readable refs (feature worktree, parent local `main`, `Agaseeyyy/main`, `Agaseeyyy/feature/user-book-selection`) converge on the same HEAD; VPS convergence is via the automatic workflow (no SSH / CI API access in this session, so VPS HEAD was not read directly). No force push, no `ai_config`, no migration. Verbatim checks in `test-records/sdg-review-diff/unify/DEPLOY-VERIFY.md`. One health check only: `/api/v1/book-lookup/healthz` 200 + frontend 200.
- Rollback: `git revert 68e87edc`; docs/evidence commits may stay.

## §91 — SDG-only review cell: standard diff restored (2026-11-23)

- User feedback on the §90 result: the cell showed only the resulting topic +
  `SDG Focus` footer plus Accept/Reject — "there is no diff now showing here
  only accept and reject button". Earlier feedback still applies (unify the
  design; no extra `unchanged` label/UI layer). So they want the normal
  two-block diff back, but no custom labels and no strikethrough on unchanged
  text.
- Fix (presentation-only, one revertible code commit
  `c9916c8a95852c18cea095b21d4ff7b071efb24b`): for an SDG-only change the
  standard `Current` / `Suggested` two-block diff renders again. `DiffRowBlock`
  gained an optional `neutral` prop, used only for the SDG-only `Current` block
  (`border-border bg-muted/25 text-foreground`, label `text-muted-foreground`,
  no `line-through` / destructive color). The §90 single-field early return was
  removed; no custom labels, no component fork, no new card. Suggested block,
  per-field Accept/Reject controls, disabled hints and reviewed accept/reject
  states are unchanged. Reword + SDG, formatting, insertions and non-SDG diffs
  keep the standard destructive `Current` block exactly as before. Applies to
  every SDG-only cell. No backend/proposal-data/apply-value/`ai_config`/migration
  change.
- Gates (focused only): `npx vitest run test/ai-field-diff.test.tsx
  test/ai-operation-review.test.tsx` → **2 files / 24 tests passed**;
  `npx tsc --noEmit` exit 0; eslint on both changed files exit 0. Full vitest,
  browser matrix and VPS/SSH re-verification: not run.
- Browser evidence: not captured — no fresh unexpired proposal, and `:3000`
  serves the parent `main` checkout; generating one would be a write action.
  One health check after CI/CD only (backend healthz 200 + frontend 200).
- Deploy: frontend-only fast-forward push of the code commit plus docs/evidence
  commits; automatic CI/CD. No force push, no `ai_config`, no migration, no
  applies. Verbatim ref/health checks in
  `test-records/sdg-review-diff/restore-diff/DEPLOY-VERIFY.md`.
- Rollback: `git revert c9916c8a95852c18cea095b21d4ff7b071efb24b`; docs/evidence
  commits may stay.

## §92 — SDG-only review cell: one cell, footer marked (2026-11-23)

- User feedback on the §91 result: "now it is showing both" — for an SDG-only
  change they do not want two copies of the cell. Combined with the earlier
  rounds (no strikethrough on unchanged text, no extra `unchanged` label/UI
  layer, but a visible diff marker), the target is one normal cell with the
  added/updated footer visibly highlighted and the topic text shown once.
- Fix (presentation-only, one revertible code commit `df70bfba`): for an
  SDG-only change (core topic equal after `removeMarkedSdgAnnotation`, suggested
  carries `data-sdg-focus`), `AiFieldDiff` now returns a single neutral cell
  rendering the full suggested value via `FieldText`. The `[data-sdg-focus]`
  footer is tinted in place through a Tailwind arbitrary selector on the wrapper
  (`rounded`, `bg-success/10`, `px-2`, `py-1`, `ring-1`, `ring-success/40`); the
  footer element and apply value are never mutated. Wrapper carries
  `data-sdg-only-diff="true"`. Removed §91's `neutral` prop from `DiffRowBlock`.
  `Accept field` / `Reject field`, disabled hints and reviewed accept/reject
  states are unchanged; applies to every SDG-only cell. Genuine text, reword +
  footer, formatting, insertions and non-SDG diffs keep the standard
  destructive `Current` / `Suggested` diff. No backend/proposal-data/apply-value/
  `ai_config`/migration change.
- Gates (focused only): `npx vitest run test/ai-field-diff.test.tsx
  test/ai-operation-review.test.tsx` -> **2 files / 24 tests passed**;
  `npx tsc --noEmit` exit 0; eslint on both changed files exit 0; Tailwind v4
  check confirms all six footer-highlight arbitrary variants generate CSS with
  the success color resolved. Full vitest, browser matrix and VPS/SSH
  re-verification: not run.
- Browser evidence: not captured — no fresh unexpired proposal, and `:3000`
  serves the parent `main` checkout; generating one would be a write action.
  One health check after CI/CD only (backend healthz 200 + frontend 200).
- Deploy: frontend-only fast-forward push of the code commit plus docs/evidence
  commits; automatic CI/CD. No force push, no `ai_config`, no migration, no
  applies. Verbatim ref/health checks in
  `test-records/sdg-review-diff/inline/DEPLOY-VERIFY.md`.
- Rollback: `git revert df70bfba`; docs/evidence commits may stay.

## §93 — General line-level review diff (2026-11-23)

- User feedback: the §92 SDG-only spot fix worked, but "is that a spot fix" —
  they want the general behavior. Prompt `add 2 more learning outcomes in the
  week 1` struck through the whole learning-outcomes list (including the two
  unchanged outcomes) in `Current` and showed it fully green in `Suggested`.
  Requirement: "the only shown as diff is the line that really changed" — like
  GitHub / most IDEs.
- Fix (presentation-only, one revertible code commit `1b054907`): new frontend
  component `inline-rich-text-diff.tsx` used by `AiFieldDiff`. parse5 extracts
  one line unit per `<li>` / top-level block (or per `\n` for plain text),
  keeping list wrappers and inline HTML. LCS over `tagKind + normalized text`
  (via `comparableAiFieldContent`, whitespace-collapsed) aligns units; matched
  units render once from the suggested side, added units are green, removed
  units red + `line-through`, and a changed line shows old red then new green.
  Lists render one wrapper with aligned items in order. `reviewFormatting=true`
  keeps formatting markers in the signature.
- Fallback: tables, nested lists and ambiguous nesting return `null` so the
  legacy two-block `Current` / `Suggested` diff is used; plain text uses the
  line diff. `Accept field` / `Reject field`, disabled hints, the `code` badge
  and reviewed accept/reject states are unchanged.
- Removed the SDG-only branch plus the `hasMarkedSdgAnnotation` /
  `removeMarkedSdgAnnotation` imports. The SDG footer is an ordinary added
  paragraph; its `data-sdg-focus` attribute is preserved. No backend,
  proposal-data, apply-value, `ai_config` or migration change.
- Gates (focused only): `npx vitest run test/ai-field-diff.test.tsx
  test/inline-rich-text-diff.test.tsx test/ai-operation-review.test.tsx
  test/rich-text-ai-diff.test.tsx test/ai-proposal-review.test.ts` -> **5 files
  / 51 tests passed**; adding every other test that renders `AiFieldDiff` ->
  **8 files / 59 tests passed**; `npx tsc --noEmit` exit 0; eslint on all six
  changed frontend files exit 0. Full vitest, browser matrix and VPS/SSH
  re-verification: not run.
- Browser evidence: not captured — no fresh unexpired proposal, and `:3000`
  serves the parent `main` checkout; generating one would be a write action.
  Component tests are sufficient per policy. One health check after CI/CD
  only (backend healthz 200 + frontend 200).
- Deploy: frontend-only fast-forward push; automatic CI/CD. No force push, no
  `ai_config`, no migration, no applies. Verbatim ref/health checks in
  `test-records/line-diff/DEPLOY-VERIFY.md`.
- Rollback: `git revert 1b054907`; docs/evidence commits may stay.

## §94 — False-positive apply guard on `grading_system` (2026-11-23)

- Symptom: `Accept edit` on a `learning_plan` proposal returned `Target section
  or dependent content (grading_system) was modified after this suggestion was
  generated. Please refresh and review.` although the user changed nothing.
- Diagnosis (read-only, real draft `cmwryejfv000190sew6arcwh3`, DB
  `syllabus_catalog_prod_clone_20261103`): draft `updatedAt` equals every
  proposal's `baseUpdatedAt` (`2026-11-22T14:50:30.638Z`) — no save after
  generation. Latest PROPOSED `prop_ed4dbea890388cf4ca1652bc` targets
  `learning_plan` (two `insert_text` ops on `desired_learning_outcomes`),
  `baseline.dependencyHashes.grading_system = 914cef47d8ec2dbc`.
  Recomputing with the production functions: raw stored content hashes
  `119a5d5b12b282b9`; once-resolved (as apply re-reads) `e98b068235acaf25`;
  **three-times-resolved `914cef47d8ec2dbc` = the stored baseline**. Target and
  all 18 other dependencies are symmetric.
- Mechanism: `settings.resolveStandardFields` applies
  `formatGradingCriteria` (`shared/course-grading-rules.ts`) to grading
  criteria. The saved Project cell carries a cosmetic unbalanced parenthesis
  run `(((<span>(</span>…)))`; `isWrappedInParentheses` does not recognize it,
  so each resolution pass adds a pair: `((((…))))`, `(((((…)))))`, … Generation
  fingerprinted after more passes than apply; the baseline encodes a
  normalization pass count, not an edit. `grading_system` is a declared
  dependency because `contextReadKeys` records the whole document and the role
  graph maps `learning_plan → [course_outcomes, grading_system]`.
- Fix (one revertible backend code commit): `proposalService.hashSectionContentVariants`
  replays the same pure criteria normalization and `verifyBaselines` accepts
  any reachable pass for **dependencies only**; the target hash remains strict.
  No guard disabling, no auto-apply, no `ai_config`/migration/draft change.
- Gates (focused): `backend/tests/ai-update-endpoints-and-versioning.test.js`
  **53/53 passed** (two new regression tests: cosmetic pass succeeds; real
  `grading_system` percentage edit still 409). Reverting the guard change
  makes the regression test fail with the exact reported message. Neighbour
  baseline tests pass; 2 `ai-update-generation-pipeline` citation-fixture
  failures are pre-existing on clean HEAD. `npx eslint` on changed files exit 0.
- Live proof (no writes to the user's draft): read-only replay shows
  `914cef47d8ec2dbc` in the fixed variant set while a `50%→99%` edit matches no
  variant. A throwaway DB clone applied the real proposal successfully
  (`AI update applied successfully`, learning_plan changed); clone dropped.
  Source draft `updatedAt` and proposal status unchanged afterwards.
- Deploy: backend-only commit; parent local `main` fast-forwarded, pushed to
  `Agaseeyyy`; automatic CI/CD. One health check (backend healthz 200,
  frontend 200). Full ref convergence and rollback in
  `test-records/stale-guard-fix/DEPLOY-VERIFY.md`; diagnosis in
  `test-records/stale-guard-fix/DIAGNOSIS.md`.
- Rollback: `git revert <code-commit>`; records/handoff commits may stay.

## §95 — Idempotent, markup-aware grading-criteria parentheses (2026-11-23)

- Root cause (from §94): `formatGradingCriteria` appended an outer parenthesis
  pair on every `resolveSyllabusStandards` pass because `isWrappedInParentheses`
  rejected an unbalanced, markup-split run (`(((<span>(</span>…)))`). Fix:
  recognize such a run as already wrapped, so `format(format(x)) === format(x)`
  and the stored bytes are preserved; add opt-in
  `normalizeGradingCriteriaParentheses` / `withGradingCriteriaParenthesisCount`
  exports (not called by the resolver/save path).
- To keep the pending proposal applicable, `hashSectionContentVariants` also
  fingerprints historical outer-pair counts (1..64) for cosmetic runs; the
  target hash and real-drift detection stay strict.
- Real read-only verification (`prop_ed4dbea890388cf4ca1652bc`, DB
  `syllabus_catalog_prod_clone_20261103`): stored `grading_system` baseline
  `914cef47d8ec2dbc` = 6 pairs, current stored/once-resolved `72f3c439729d393a`
  = 9 pairs. The fixed variant set (64 hashes) contains the baseline → guard
  accepts it; a real `50%→99%` edit matches no variant → still 409. No draft
  write, no proposal apply.
- Caveat: the proposal's `learning_plan` **target** hash now mismatches
  (`8febed623afa13a1` vs current `03bc09e30f920cb5`) from later saves; target
  strictness is intentionally unchanged, so full apply of that proposal still
  409s on the target. Cleanup is not required; the proposed command is in
  `test-records/grading-idempotent/RECORD.md` (not executed).
- Gates: `grading-criteria-format` **15/15**, `ai-update-endpoints-and-versioning`
  **54/54**; eslint on changed backend files exit 0. One pre-existing failure in
  `template-section-regression` reproduces with the stale parent `shared/dist`.
- Deploy: code commit `668eb631` (rebased onto latest parent `main`
  `b4c5e3c4`, which was two commits ahead of remote); parent main FF'd and
  pushed to `Agaseeyyy/main` + `Agaseeyyy/feature/user-book-selection` without
  force. Four visible refs converge on `668eb631`; VPS via CI/CD. One health
  check (backend healthz 200, frontend 200). No `ai_config`, no migration.
- Rollback: `git revert 668eb631`; docs commit may stay. Fully recorded in
  `test-records/grading-idempotent/RECORD.md`.

## §96 — Line-level review diff font size (2026-11-23)

- User feedback on the §93 line diff: in a fresh-section review the green added
  text in Desired Learning Outcomes / Content Area / Resources / Activities was
  visibly larger than normal `FieldText` ("what i meant is the font sizze").
- Root cause: `renderInlineRichTextDiff` returned a bare fragment. `renderUnit`
  block units had no `text-xs`, and only the list wrapper carried it, so blocks
  inherited the larger review-card font. Fix: wrap the whole inline diff in the
  shared `RICH_TEXT_TYPOGRAPHY_CLASS` (`rich-text-content text-xs` plus the same
  `[&_p]` / `keep-empty-line` / `[&_ul]` / `[&_ol]` spacing as `FieldText`), and
  have `FieldText` use the same constant so the two can not drift. The diff
  algorithm, tones, labels, controls, `code` badge and whole-cell fallback are
  unchanged.
- Gates: focused vitest **3 files / 36/36** (two new typography assertions),
  `npx tsc --noEmit` exit 0, eslint on the three changed frontend files exit 0.
  No full vitest, browser matrix or VPS SSH (frontend typography only).
- Deploy: code commit `82652a44` rebased onto the parent local `main` tip
  `39d81b8b` (which was one commit ahead of remote), then parent main FF'd and
  pushed to `Agaseeyyy/main` + `Agaseeyyy/feature/user-book-selection` without
  force. All four visible refs converge; VPS via CI/CD. One health check
  (backend healthz 200, frontend 200). No `ai_config`, no migration.
- Rollback: `git revert 82652a44`; docs commits may stay. Verbatim ref/health
  output and full record in `test-records/line-diff/font-size/`.

## §97 — Role-driven separation of CO text from learning-plan outcomes (2026-11-23)

- Diagnosis (`test-records/co-in-learning-plan/REPORT.md`): the prompt named
  `desired_learning_outcomes` as an "alignment table" field and required verbatim CO
  statements / CO codes there (including milestone rows and "learning-plan outcomes");
  existing drafts additionally reproduced their own CO-prefixed DLOs via preservation.
  Existing drafts are explicitly out of scope — no migration.
- Fix (one revertible backend code commit, prompt strings + tests only): the rule is now
  keyed to the template's semantic field roles, not labels or a fixed CO list.
  `learning_outcome` columns get measurable topic-level outcomes grounded in the current
  topic and must not restate CO codes/statements; `course_outcome`/`outcome_code` and
  alignment cells keep the exact CO statement/code; milestone CO-code lists are
  alignment-only. One shared rule fragment is used by fresh/revision generation and by
  the bounded operation planner/value prompts. No post-processing sanitizer was needed.
- Gates: new prompt tests **6/6**; focused backend suites **112/114** (the 2 citation
  fixture failures reproduce on clean parent `main`); extra generation suites **66/68**
  (same 2 pre-existing); eslint on changed files exit 0. No full suite.
- Live (fresh clean-baseline clones, no applies): L1 IT 101 full/auto
  `dfcc4a0c63fc16629973e129` / `prop_a5724afcf04e86352fc7b61b`, L2 IT 101 segment
  `9d227e39cdd1e769b3e7e2c8` / `prop_3debd23569f6499b21eb3a33`, L3 ITA 315
  `d7731514424beebac82bd4a6` / `prop_5253e6a7965de7288a74bfaa`, L4 IT 4113
  `de4e4521cd54a38d3b649883` / `prop_20aa10672b6a3aab6b9694e4`, L5 IT 4113 full
  `9e99541449d57d6de496d019` / `prop_fba4e9af768399171f552f8d`: all `done`,
  **0/59 DLO rows** with a CO code or verbatim CO statement; CO sections still
  populated. L6 verified inside L1/L5 proposals: genuine alignment table keeps CO
  codes and verbatim statements. Details and samples in
  `test-records/co-in-learning-plan/fix/RECORD.md`.
- Deploy: code commit `8ee3e8d2` rebased onto parent local `main` tip `9fbd41db`;
  parent main FF'd and pushed without force to `Agaseeyyy/main` +
  `Agaseeyyy/feature/user-book-selection`. All four visible refs converge on
  `8ee3e8d2`; VPS via CI/CD. One health check (backend healthz 200, frontend 200).
  No `ai_config`, no migration, no draft change.
- Rollback: `git revert 8ee3e8d2`; record/handoff commits may stay.

## §98 — Ordered-list formatting for generated topic-outcome cells (2026-11-24)

- Diagnosis: raw §97 DLO values were HTML but inconsistent — IT 101 came back as
  `<ul>` bullets, some courses as `<ol>`, and the review line diff strips tags, so
  instructors saw unnumbered lines. No existing-draft migration (out of scope).
- Fix (one revertible backend code commit, `6db1b8da8e47473e5d79fb0df568841036eda781`): new deterministic
  `learning-outcome-list.js` converts generated `learning_outcome`-role values with
  2+ units into one `<ol><li>…</li></ol>`, strips manual `1.`/`1)`/`(1)`/`1 -`
  prefixes, preserves inline formatting, leaves an existing `<ol>` untouched, and
  keeps a single outcome a paragraph. Applied in `persistFreshGenerationProposal`
  before the baseline merge (generated values only, by semantic role). `course_outcome`,
  `outcome_code` and alignment cells are untouched. New shared
  `buildTopicOutcomeFormatRule` asks for one unnumbered outcome per line in the main,
  revision and bounded-operation prompts; the §97 no-CO rule is unchanged.
- Gates: new converter/prompt tests **20/20**; focused generation suites **188/195**
  and extra prompt suites **170/172** (all 9 failures reproduce on clean `d163874a`);
  eslint on 8 changed files exit 0. No full suite, no schema/contract change.
- Live (fresh clones, no applies, 4 of 6 runs): L1 IT 101 full
  `cdb35b800367feef8135e8f3` / `prop_d7f6f8257ad86e639ad47e9a`; L2 IT 101 segment
  `74c471a9a11cad18bd65c5e6` / `prop_9939aaff63d0bf571379001f`; L3 IT 4113 segment
  `a5a73ae2a6484fdbd02ae251` / `prop_1764ffdb0c290af5477b4680`; L4 IT 4113 full
  `28bfb0ad8bd16239828ef7ee` / `prop_0cf961184da4f557f50d372c`. All `done`; 38/46
  DLO rows are numbered `<ol>` and the other 8 are `<p>N/A</p>` care weeks; 0 CO
  code/statement leaks. L1 review diff showed `<ol>` with 3 `<li>` and computed
  `list-style-type: decimal`. L4 alignment kept 12/12 exact CO statements. Record and
  artifacts: `test-records/dlo-ordered-list/RECORD.md`.
- Deploy: parent main FF'd and pushed without force; four visible refs converge; VPS
  via CI/CD; one health check. No `ai_config`, no migration, no draft change.
- Rollback: `git revert 6db1b8da8e47473e5d79fb0df568841036eda781`; record/handoff commits may stay.

## §100 — Cross-cutting themes (GAD/RAI) + LP→outline reprojection (2026-11-24)

- Diagnosis: `test-records/gad-ai-live/diagnosis/` (DROP prompt rule, instruction scrubber, SDG-only
  misclassification, outline offered-but-never-written). Two revertible code commits:
  `e1500335608a9e0ac382c47ade10f1c56a62f736` (main fix),
  `bee11d784d280c61d90fbfd63e52e34f7cb02eb4` (variance hardening).
- Fix: new pure `requested-concepts.js` extracts instructor-named themes structurally (no lexicon)
  into request facts → generation prompts, scrubber allowlist, planner/reviewer and value stage.
  Generation admits authorized themes in `learning_content` **and** `learning_outcome` while keeping
  the off-course DROP arm. Planner requires topic+outcome edits for a theme and no duplicated task
  lines. SDG-only contract is gated on explicit SDG request/instruction; stray `sdgIds` are stripped;
  INVALID_PLAN wording is honest. New pure `outline-reprojection.js` writes a narrow, labeled,
  atomic outline group for changed LP weeks only; no outline / excluded / no teaching change / linked
  follow-up is a no-op.
- Gates: new focused suite 13/13; SDG pipeline 11/11; combined focused 127/130 (3 pre-existing
  failures reproduce on clean HEAD); regression batch 94/95 (1 pre-existing failure); eslint exit 0.
  No full suite; no shared/contract change.
- Live (10 fresh IT 101 clones, no user drafts): L1 `cd4d7cb4…`/`prop_98211007…`, L3
  `99c41148…`/`prop_3052c5b2…`, L4 `b56a498b…`/`prop_12222e82…`, L5 `730b0369…`/`prop_67bfcbd2…`,
  L6 `605c119f…`/`prop_1b281798…`, L7 `d1e52da8…`/`prop_6ffd845a…`, L9 `dff13c4e…`/`prop_cc361b72…`
  all `done` + apply 200; L2/L8/L10 failed for pre-existing/out-of-scope reasons (recorded in the
  report). L3/L4/L6 each changed exactly one LP row and one matching outline row with a
  `reprojectedFrom: learning_plan` group, content retention 1.00/1.00/0.70; GAD/RAI in content_area
  + DLO + activities/assessment; Week‑1, CO-free DLO and citations/formatting invariants held.
  Record + artifacts: `test-records/gad-ai-live/fix/REPORT.md`.
- Deploy: parent main FF'd to `bee11d78`, pushed without force; backend restarted on :5000 and
  health 200; four visible refs converge; VPS via CI/CD. No `ai_config`, no migration, no draft
  change.
- Remaining: `<ol>` normalization on bounded REFINE and PCW/CHED policy citations are deferred (out
  of scope); SDG-only live wording was refused by the relevance guard (unit-covered).
- Rollback: `git revert bee11d78 && git revert e1500335`; record/handoff commits may stay.

## §101 — DLO `<ol>` on every edit path + fresh-gen-only rule audit (2026-11-24)

- Diagnosis: `test-records/gad-ai-live/fix/REPORT.md` §5(1) and `test-records/dlo-ordered-list/RECORD.md`.
  The §98 converter ran only on fresh-generation proposals; bounded edits wrote DLO text
  into `learning_outcome` cells without rebuilding `<ol>`. One revertible code commit:
  `4010b0a4`.
- Fix: new pure `normalizeEditedValue` in `learning-outcome-list.js` rebuilds only the
  DLO cells that changed in an edit. It is applied in `deltaMerger.applyGroupToContents` —
  the shared merge choke point used by validation, bounded updates and apply — so every
  edit implementation (document ops, cells/content ranges/rows, append/new week, replace,
  regenerate, partial field-review accepts) produces canonical `<ol>` bytes that are then
  persisted. Untouched cells stay byte-identical; `course_outcome`/alignment are never
  selected. `verifyPreservationInvariants` now replays the same normalization so a real
  `<ol>` rebuild is not falsely rejected. No operation schema/executor change.
- Gates: new focused suite 17/17; focused batch 329 tests / 327 pass / 2 pre-existing
  citation-policy stub-shape failures (reproduce on clean `fe45b1c7`); eslint exit 0.
- Audit: `test-records/edit-normalization/AUDIT-MATRIX.md`. SDG scoping, LP→outline
  reprojection, reference/citation formatting, grading-criteria normalization and
  HTML/comparable-text preservation are deterministic on edits (no gap). Week‑1
  orientation and CO-free DLO remain prompt-only on both fresh-gen and edits — options
  recorded, no rule weakened.
- Live (8 fresh `EDITNORM-L*` clones, no user drafts): L2 `fb329e2a…`/`prop_3aecd1db…`,
  L3 `bc098d1b…`/`prop_d1a510be…`, L4 `c27b5cb3…`/`prop_4c62a2b5…`, L5 `e7334d99…`/
  `prop_dbce3c67…` all `done` + apply 200; DLO `<ol>` grew 3→4 (L2/L4), shrank 3→2 (L5),
  and stayed byte-identical on a topic-only reword (L3); 11 `<ol>` + 2 care `<p>` and 0 CO
  codes in every run. L1/L6/L7/L8 failed for model variance / an instruction that
  collided with an existing Week 14 / a preservation-guard bug found and fixed in this
  commit / an honest `ALREADY_SATISFIED` SDG no-op. Record + artifacts:
  `test-records/edit-normalization/RECORD.md`.
- Deploy: four visible refs converge at `f33241b5`; push was a normal FF
  `fe45b1c7..f33241b5` (no force). Backend restarted on :5000, health 200; VPS via CI/CD.
  No `ai_config`, no migration, no draft change. Live runs L1–L8 used the build just before
  the preservation-replay hardening; that fix is deterministic and unit-tested.
- Rollback: `git revert 4010b0a4`; record/handoff commits may stay.

## §102 — LP empty references: top-K judge pool + evidence handoff (2026-11-24)

- Base HEAD `a61494f8`, diagnosis `test-records/lp-empty-refs/REPORT.md` (verified, not
  re-derived). One revertible code commit (hash + deploy evidence in
  `test-records/lp-empty-refs/fix/DEPLOY-VERIFY.md`). DB
  `syllabus_catalog_prod_clone_20261103`, backend :5000. No `ai_config`, prompt, judge
  criteria, policy, migration, template, user-draft write or apply.
- **FIX 1:** new named constant `CANDIDATE_JUDGE_POOL_SIZE = 5` in
  `topic-citation-planner.js` (display/shortlist constant stays 3). `WEEK_GAP_TOP_K`
  default and empty-week discovery `limitPerPool` follow K; all staged week-gap candidates
  reach the judge in ranked order on the existing batched judge path (2 cases/call, 32-call
  / 4-minute allowance unchanged). Week-gap pools are no longer mislabeled
  `shortlist_truncated`. One constant to tune; reverting the commit restores 3.
- **FIX 2:** new pure `evidence-bundle.js` appends three deterministic, bounded labeled
  lines to the week-gap judge record: best-matching ToC/section heading (<=240 chars),
  best-matching 400-char description window (200-char step), and the pre-composed citation
  line (<=240 chars). Selection is token-overlap with earliest-index tie-break — no model
  call. §76 title-first order, basis, dedup fingerprints, quote anchoring and all strict
  criteria unchanged; kill-switch/legacy/selected-book paths remain byte-identical.
- Gates: new focused suite 10/10; week-gap 29/29; 17 focused suites 324/324 pass after
  creating one pre-existing `/tmp` fixture directory; eslint on 3 changed files exit 0.
  No full suite (no shared contract change).
- Live (6/6 runs, fresh `lpfclone_l*` clones, no applies): L1 full/auto empty instruction
  job `0a5aab940e4a042a73bce389` / `prop_cacce5899227b8353e4eb6a8`, cited **9 → 11/13**
  (Week 1, Weeks 6-7 filled; Week 17 224 chars retained byte-identically; both CARE rows
  untouched; 5/5 staged judged; 13/32 calls; 110 s vs baseline 124 s). L4 IT 101
  `6d4e7e6249ad7a439c8da80c` / `prop_2ba387c1d4d0f84e31a498b0`, **8 → 11/13** (3 weeks,
  15 staged, 14 judged, rank-5 support found, Week 11-12 stopped at per-week cap 3).
  L5 edit path `7b2c62e7c147ca6388208700` / `prop_2037e3156a48bc8399a3f3d7` inserted one
  verified Weeks 6-7 citation with Week 17/CARE untouched. L3 `c51c018344ee64089eef8dfe`
  (variance) failed on the pre-existing bibliography-cap defect but still replayed 15
  candidates in 19/32 calls. L2 (section path, gate not applicable) unchanged; L6
  `7ace6546853839b527b7c232` explicit “every week” still fails with “no reviewable changes”
  despite 9 complete components — the R3/R4 scope/no-diff defect is **out of scope**.
- Deploy: feature branch pushed; remote `Agaseeyyy/main` fast-forwarded from `a61494f8` over
  this commit only. Local `main` (`8603e43d`, five unrelated unpushed commits from
  `e61f6a7e`/`148dbc40` onward) was deliberately **not** touched, merged or pushed — it
  cannot be FF'd to this line without including those commits. No force push.
- Rollback: `git revert <commit>` restores `WEEK_GAP_TOP_K = 3` and the old §76-only evidence
  payload; both changes are in the same commit. Full evidence:
  `test-records/lp-empty-refs/fix/REPORT.md`.

## §106 — Inline-marked web citations resolve to the verified W-record (2026-11-25)

- Proven R3 blocker (`3604f9b6…`, `test-records/web-search-live/retry/`): the weekly-source exactness gate byte-compared a verified web record's stored plain `renderedCitation` against the emitted line `<em>Commission on Higher Education</em> (n.d.). http://ched.gov.ph/gender%2Dand%2Ddevelopment` and refused a correct citation as unresolvable. No re-derivation; fix is deterministic.
- One revertible code+tests commit **`4f4b46e0`** (`fix/web-citation-markup`), based on the converged line `fdca9df9` (remote `Agaseeyyy/main`, parent checkout `main`). Full record: `test-records/web-search-live/markup-fix/REPORT.md`.
- **FIX (web-only):** `web-reference-tools.js` exports `normalizeWebCitationIdentity` (strips `<em>/<strong>/<i>/<b>/<u>/<s>`, decodes `&amp;` etc., collapses whitespace) and `resolveVerifiedWebSource(line, evidence)`; `matchesWebCitation` normalizes its input. `reference-postprocess.js` uses the resolver at the three finalizer web identity sites (evidence lookup, catalogue-text filter, `catalogCitations` partition) and `topic-citation-state.js` at the apply-path retained-web check. The accepted cell keeps the emitted line verbatim — no payload rewrite, no cell-hash logic change, no prompt/policy/`ai_config`/migration change.
- **Catalog identity untouched:** catalog APA `<em>` lines never enter the web helpers; the Russ-Eft `L1_EM`/`L1_HUMANIZED` golden pair still id-matches and is stored byte-for-byte (new §106 regression test in `ai-citation-selection-refusals.test.js`).
- **Gates:** 5 required focused suites 96/96, related web suites 29/29, eslint clean (5 files); no full suite. Baseline on pre-fix HEAD 91/91 (after a local untracked hoisted-dependency symlink); zero new failures.
- **ONE live run (F1, clone `cmwuvpl2x000087selcyx79rl`, R3 instruction, literal `%2D` URL):** job `906c6dd245ff3e1c9dc9a5c4`, terminal `failed`/`GENERATION_FAILED`, `web_fetch` + `operation_ready` (1 op) present, no proposal, cell before/after `""`. The old identity refusal did **not** recur; the run stopped at the downstream evidence judge (`no supported evidence`, 0 sources at `reference-postprocess.js:1994`) — model variance, not markup identity. The emitted cell is not recoverable from the artifacts, so markup presence in this run is unproven; the markup path is proven by the deterministic tests, not by this run. No applies, off-limits drafts never touched, source snapshot byte-identical.
- **Deploy:** `git ls-remote` verified before/after; feature branch new-pushed and `Agaseeyyy/main` FF'd `fdca9df9..4f4b46e0` (no force); parent checkout `main` merged (fast-forward, user commits preserved); backend `:5000` restarted from parent `backend/`, `/api/v1/book-lookup/healthz` HTTP 200; CI/CD deploys main. DB/templates unchanged.
- **Rollback:** `git revert 4f4b46e0` restores all four byte comparisons and removes the helpers/tests. Docs-only commits may stay.

## §107 — "Empty cells remain" instruction names every affected section (2026-11-25)

- One revertible code+tests commit **`9e5f2614`** (`fix/empty-warning-all-sections`), based on the converged line `a144c3f0` (feature worktree and parent checkout both verified there). Full record: `test-records/empty-warning-all-sections/REPORT.md`.
- Verified defect (draft `cmwuwfhjm0001imsegpb8olj8`, Web System and Technologies 3): 35 empty cells across 2 sections = Course Outcomes ×7 (Course Indicators) + Learning Plan ×28, but the action instruction named only Course Outcomes. `emptyCellStats` kept a single `firstLabel` since `b70d700a`.
- **FIX (pure frontend utility):** `emptyCellStats` collects `labels[]` for all loops with ≥1 empty cell in template order (`sections` derived from it, `firstLabel` kept as `labels[0]`). New bounded `describeSectionList` reuses `describeList`: 1 → `Course Outcomes`; 2 → `Course Outcomes and Learning Plan`; 3 → `Course Outcomes, Learning Plan and Grading System`; 4+ → first three + `and N other section(s)`. Single-section wording stays byte-exact. `detail`, action label `Fill empty cells`, `id: "empty_fields"`, ordering, schedule/SDG/reference warnings, backend, schema and `ai_config` untouched.
- **Topic-SDG residual (noted, not changed):** `topicSdgStats` has the identical `firstLabel` pattern at `:207`; no multi-section live case in evidence, so it is left byte-identical for single-section drafts and kept out of scope.
- **Gates:** focused `test/copilot-warnings.test.ts` 22/22 (17 existing + 5 new covering 1/2/3/4+ sections and zero-empty sections), `tsc --noEmit` 0, eslint on 2 changed files 0. No full suite, no browser runs.
- **Deploy:** `git ls-remote` verified `a144c3f0` before push; feature branch new-pushed and `Agaseeyyy/main` FF'd `a144c3f0..9e5f2614` (no force); parent checkout `main` FF'd to the same tip (user commits preserved); backend `:5000` not restarted (frontend-only), healthz 200; CI/CD deploys main. No migration, `ai_config` or draft write.
- **Rollback:** `git revert 9e5f2614` restores the old instruction and removes the helper/tests. Docs commits may stay.

## §108 — Empty-cells warning: scoped action + scalar-variable count (2026-11-25)

- One revertible code+tests commit **`82707be4`** on `fix/empty-warning-all-sections`, based on converged `f1078bf5` (feature worktree and parent checkout both verified; `git ls-remote Agaseeyyy` confirmed `HEAD`/`main`/feature at `f1078bf5`). Full record: `test-records/empty-warning-scope/REPORT.md`.
- **FIX 1 (auto-clarification bypass):** `CopilotWarning.action` gains `sections?: string[]`; the `empty_fields` action alone carries the affected loop/variable keys in template order. `handleWarningAction` calls `onGenerateFullDraft(action.instruction, { includeKeys: action.sections })` when present, then returns. Verified in `use-draft-syllabus-ai.ts`: `includeKeys` → `scoped=[...keys]`, `mode="segment"`, `auto=false`, no `editableSectionIds` filter (same shape as §85's `terminal-clarification.ts` reruns); `draft-syllabus-layout-assistant.tsx:72` passes `runGenerate` directly. The Auto-scoped prose that made §85 ask `section_choice` is gone; schedule/references/SDG actions keep their exact previous semantics.
- **FIX 2 (scalar count):** `emptyCellStats` also walks `structure?.variables ?? []` after loops: skips `aiConfig.enabled === false`, confirmed `references` role, `!isAiEditableTemplateField(variable)` and non-empty `plainText(contents?.[name])`; each empty scalar adds 1 cell + 1 section with label `label ?? name`, key `name`, appended after loop labels. `course_assessment_measures` and `continuous_quality_improvement_measures` on the live draft are now counted; `suggested_additional_references` remains excluded via its own warning. A filled variable is not counted.
- **live-case payload:** `37 empty cells across 4 sections.`; instruction `Fill every empty cell in Course Outcomes, Learning Plan, Course Assessment Measures and 1 other section without changing existing content.` (§107 three-label cap); `sections: ["course_outcomes", "learning_plan", "course_assessment_measures", "continuous_quality_improvement_measures"]`; panel call `onGenerateFullDraft(instruction, { includeKeys: sections })` with no `ignoreSelection`/`structuredRequest`. scalars filled → unchanged 35 cells / 2 sections / `["course_outcomes","learning_plan"]`.
- **Gates:** focused `test/copilot-warnings.test.ts` + `test/ai-copilot-coverage.test.tsx` → **34/34** (26 + 8; 22 warning + 6 panel pre-existing all green, 6 new). `tsc --noEmit` 0; eslint on 5 changed files 0. No full suite, no browser runs.
- **Deploy:** feature branch and `Agaseeyyy/main` fast-forwarded from `f1078bf5` to the docs tip (no force push); parent checkout `main` merged (regular merge, user commits preserved); backend `:5000` not restarted (frontend-only); one health check `/api/v1/book-lookup/healthz` → HTTP 200; CI/CD deploys main. No migration, `ai_config` or draft write.
- **Rollback:** `git revert 82707be4` restores prose-only actions and the loop-only count and removes the new tests. Docs commits may stay.

## §109 — Remove the "Import Notes" unmapped banner from the syllabus editor (2026-11-25)

- Screenshot context: the amber **Import Notes** banner ("The system did not map 6 sections from Web-System-3-old.docx to this template.") sat directly under the workspace header in the instructor draft editor, above the "Document Sections / 75% complete" toolbar. It is *Import Notes*, not "Important Notes". Full investigation: `test-records/important-notes-removal/LOCATE.md`.
- One revertible code commit **`a1c02d07`** on `fix/empty-warning-all-sections`, based on converged `8c973cf0` (`Agaseeyyy/main` at session start was `f1078bf5`; concurrent `82707be4` + docs `8c973cf0` integrated first). Full record: `test-records/important-notes-removal/fix/REPORT.md`.
- **FIX (editor chrome only):** in `draft-syllabus-layout.tsx` removed the `ImportUnmappedNotice` import (:18), the dead `_importMeta`-derived `importMeta`/`unmappedItems`/`importWarnings` reads (:91-95) and the `<ImportUnmappedNotice … />` render (:355). Deleted now-unreferenced `import-unmapped-notice.tsx` (62 lines) and `import-unmapped-sheet.tsx` (112 lines, "Imported Reference Notes" sheet — banner was its only entry point). After removal, `WorkspaceHeader` is followed directly by the editor content div / `DraftSyllabusSectionsPanels`.
- **Survived:** backend `_importMeta` pipeline (mapper `normalizeUnmapped`, import service, repository standards), DB `Syllabus.contents._importMeta` (all 11 drafts keep provenance), the unrelated frontend `_importMeta` consumers (`create-syllabus-content.tsx:52`, `syllabus-contents.ts:99`), templates/DOCX/export. No data, template, export, migration, `ai_config` or draft write.
- **Grep proof:** `grep -rnE "import-unmapped|ImportUnmappedNotice|ImportUnmappedSheet|UnmappedItem|unmappedItems|importWarnings|Import Notes:|did not map" frontend/src frontend/test` → no references. Stale `frontend/.next/dev` chunks still hold the old compiled copy; generated only.
- **Gates:** `tsc --noEmit` 0; eslint on the changed file 0; focused vitest 0 files (no test referenced the removed components, so none updated or deleted; `ai-copilot-coverage.test.tsx` skipped as unrelated). No full suite, no browser runs.
- **Concurrent integration:** `0b4976c6` (Learning Plan in-cell Content Area label) landed on the shared branch between the code and docs commits; it touches only editor-grid files, does not overlap this fix, and rides along in the clean FF push (no force).
- **Deploy:** feature branch and `Agaseeyyy/main` fast-forwarded from `8c973cf0` to the docs tip after fetch (clean FF, no force); parent checkout `main` merged (regular merge, user commits preserved); backend `:5000` not restarted (frontend-only); one health check `/api/v1/book-lookup/healthz` → HTTP 200; CI/CD deploys main.
- **Rollback:** `git revert a1c02d07` restores the import, derivations, render and both deleted files. Docs commits may stay. Caveat: the sheet is now unreachable; unmapped excerpts remain in `_importMeta` for any future recovery path.

## §110 — Redundant in-cell "Content Area" label removed from Learning Plan editor grid (2026-11-25)

- §108 and §109 were both taken by concurrent work before this entry; §110 is the next free number.
- One revertible code+tests commit **`0b4976c6`** on `fix/empty-warning-all-sections`, based on the converged line `f1078bf5` (feature worktree and parent checkout both verified; initial `git fetch Agaseeyyy` = `f1078bf5`). Concurrent `82707be4`/`8c973cf0` (§108) and `a1c02d07` landed mid-task; none touched this task's four files, and the code commit was made on the latest fetched/integrated tip. Full record: `test-records/grid-label-fix/REPORT.md`.
- Screenshot disambiguation: draft **editor loop grid** (Learning Plan), not AI review grid — the in-cell card carries the Topic SDGs picker, which only `TopicSdgField` renders. Redundancy = per-row in-cell card heading "Content Area" above the value, duplicating the grid's "Content Area" column header.
- **FIX (display-only):** `ClickToEditField` gains an opt-in `hideFieldLabel`; the header block (label + divider) is skipped when the label is hidden and there is no other header content. `TopicSdgField` forwards the flag, and `paginated-loop-grid.tsx:138` passes it **only** at the Learning Plan grid's topic-content cell. Column header, value, "Topic SDGs" footer, stepper/fields-view labels and all other sections/columns untouched. No data/schema/template/`ai_config`/migration change.
- **Gates:** focused `test/grid-content-area-label.test.tsx` + `test/ai-operation-review.test.tsx` → **15/15** (2 new + 13 existing). `tsc --noEmit` 0; eslint on 4 changed files 0. No full suite, no browser runs. `test/topic-sdgs.test.tsx` has one pre-existing failure (`:64`, reproduced against HEAD; unrelated — mocks `ClickToEditField`).
- **Deploy:** fast-forward push to feature branch and `Agaseeyyy/main` after `git fetch` (no force); parent checkout regular merge preserving user commits; backend not restarted (frontend-only); one health check `/api/v1/book-lookup/healthz` → HTTP 200; CI/CD deploys main.
- **Rollback:** `git revert 0b4976c6` restores the in-cell label and removes the new tests. Docs commits may stay.

## §112 — Concept-match judge tier + honest mixed-drop no-op (2026-11-25)

- §111 is in use by an untracked diagnosis record; §112 is the next free number. One revertible code+tests commit **`89ce3368`** on `fix/concept-match-judge-tier`, based on converged `a7f36259`. Full record: `test-records/concept-tier/REPORT.md`.
- **Judge criteria (only two prompt strings changed, week scope only):** `evaluate-topic-evidence.js:174` `assessmentRules` and `:177` `systemPrompt` now require a **specific constituent concept explicitly evidenced** — a named method/technique/task/system behavior — with the shared concept named in the reason; a different specific technology is acceptable when the underlying concept is shared (PHP↔Node templating, SQL CRUD↔`mysql2`). Hard floor: a broad field/discipline title alone is `related_only` and refused even when instructor-selected — the verbatim Oates example ("Researching information systems and computing" ≠ needs-assessment instruments / critical appraisal) is in both strings. Verdict classes, `refuse()`, quote anchoring §76, §102 bundle, caps, exclusivity and Week-17 retention untouched. A first, looser wording over-accepted Oates live; the floor was tightened and re-verified.
- **Honest terminal:** `fresh-generation-proposal.js:337-351` — the §104 no-op now also fires for the mixed shape (≥1 `section_unchanged_vs_baseline`, all others `no_sections_generated`), returning `no_changes` with `No additional references could be verified for the remaining weeks; existing citations were preserved.` Fully-cited all-unchanged case keeps its exact original message/`reasonCode`; selected-book add, excluded sections and prior groups unchanged.
- **Tests:** +2 in `ai-topic-evidence-evaluation.test.js` (concept-overlap/technology-difference acceptance; adjacent-only refusal pinned to the Oates shape) and +2 in `ai-no-reviewable-changes-fix.test.js` (mixed-drop honest no-op; excluded-section semantics). No pre-existing expectation changed. 12 focused suites 0 failures (topic-evidence 26, no-reviewable 14, refusals 48, multibook 6+5, over-match 13, week-gap 29, scaled-cap 9, topic-contract 82, subtopic-gate 16, lp-empty 10, budget 14); eslint clean; no full suite (`shared/` untouched).
- **Live (fresh clones, :5001 candidate code, no applies, sources hashed read-only):** exact instruction `Add reference citations for every week in the learning plan.` on Web-3 clone `ct_concept_l1b_web3` / job `fc71669d5b38313e8c6cc3d2` / `prop_1fbc1d3c264bfe7f2ed93ac7` → `done`, `4 complete, 0 without support`, 10 mappings; Weeks 4, 13–14, 17–18 newly cited and Week 15–16 retained with a second source; CARE rows untouched, ≤2/week. IT 101 control `ct_concept_l2_it` → `done`, 10 complete, 11 mappings, 13 changed rows. Adjacent control `ct_concept_l3b_oates` → `0 complete, 1 without support`, clarification, 0 mappings — Oates stays refused. L1's first run (looser prompt) once wrote an unvetted CARE cell line with no mapping; not reproduced by final code.
- **Deploy:** fetch; feature branch pushed to `89ce3368`, `Agaseeyyy/main` clean FF `a7f36259..0497b367` (no force); parent checkout `main` regular merge preserving user commits; backend `:5000` restarted from parent backend dir as a detached process with stdout/stderr → `/tmp/opencode/backend-main.log` (the `node --watch` supervisor was retired so the log is real); one `/api/v1/book-lookup/healthz` → 200. No migration, `ai_config` or draft write; CI/CD deploys main.
- **Rollback:** `git revert 89ce3368` restores the strict whole-week criteria and the all-unchanged-only §104 guard and removes the four new tests. Docs commits may stay.

## §113 — Adaptive relaxed second-pass discovery for empty weeks (2026-11-25)

- §113 is the next free number (§112 taken). One revertible code+tests commit **`c86c5126`** on `fix/concept-match-judge-tier` (merge integration `e4a31f62`), based on converged `01046d5e` + parent `c9792185`. Full record: `test-records/adaptiverank/REPORT.md`.
- **Trigger:** a week that still ends with zero supported citations after all existing rounds (the `no_supported_evidence` mapping state) gets **one** relaxed second-pass discovery for its own topic. Provider/budget/policy/shortlist/CARE gaps and weeks already cited are never reopened; one pass per week. Kill switch `REFERENCE_RELAXED_SECOND_PASS=false` (plus `RELAXED_SECOND_PASS_MAX_WEEKS=0`) restores legacy behavior; the §66 flags/caps stay byte-identical.
- **Evidence-driven floor:** Phase-1 probe (`probe*.json`) showed the embedding floor is not binding (15 vector rows already clear 0.25 and saturate the 5-per-pool cap; floors 0.18/0.12/0.10 add nothing). The 5-per-pool cap hid 14–33 judgeable books per empty week. Chosen named constants: `RELAXED_SECOND_PASS_POOL_DEPTH=20` (decisive) and `RELAXED_SECOND_PASS_MIN_SIMILARITY=0.18` (secondary guard).
- **Boundary:** retrieval-only widening — same evidence builder, `admissibleEvidence`, §76 selector, `decide()`/§112 criteria, verdict classes, K=5 (§102), ≤3/week, exclusivity, Week-17 retention and CARE handling. Metadata-only records with no evidence text are never staged. Every attempted week emits `grounding_gap`: `Relaxed second-pass discovery for <week>: N additional candidate(s).` (also when N=0); diagnostics lift into proposal metadata, never saved content.
- **Budget:** one batched judge call per week (≤5 cases). §66 worst case 3×3=9 + relaxed 8×1=8 = 17 ≤ 32 calls/4 min; the shared allowance still hard-caps and stops before unaffordable work. Direct live run used 21/32, 50 s.
- **Gates:** 13 focused suites, **279 tests, 0 failures** (new 7, week-gap 29, topic-evidence 26, no-reviewable 14, refusals 48, multibook 6+5, over-match 13, scaled-cap 9, contract 82, subtopic 16, lp-empty 10, budget 14); eslint clean. A new test quotes the full §112 criteria strings byte-for-byte. No pre-existing expectation changed.
- **Live:** four generation jobs on fresh clones (`prop_c5968a1a…`, `prop_23bcce70…`, `prop_b3194a1c…`, `prop_3f8c1d43…`) all `done`, CARE untouched, but the request-strategy classifier routed them away from the catalog-assisted path, so no fallback event fired in those jobs. D1 direct live planner run (real catalog + real Mistral judge) exercised the changed path: 4 transparent events, 20 candidates staged, honest 5/5 refusals on Weeks 1/4-5/6-7 and 4 supported on Weeks 15-16 (capped to 3 citations).
- **Deploy:** feature and `Agaseeyyy/main` clean FF to `e4a31f62` (no force); local parent `main` FF-merged; backend :5000 restarted from parent backend dir as PID 115140 with stdout/stderr → `/tmp/opencode/backend-main.log` (verified `/proc` fds), healthz 200. No migration, `ai_config` or draft write.
- **Rollback:** `git revert c86c5126` removes the relaxed pass, its tests and diagnostics lift. Docs commits may stay.

## §122 — DOCX import parity: inline scalar refs + no fabricated rubric/CQI (2026-11-25)

- Brief said prod imported `Web-System-3-old.docx` with all 20 scalars empty while the local clone
  filled them. Ground truth (`test-records/prod-import-parity/REPORT.md`): the DOCX **does**
  contain description/grading computation/references but **does not** contain CQI or assessment
  measures. Prod is right to leave those two empty; the local clone **synthesized** the quoted
  "instructor reviews quiz and laboratory exercise results every two weeks…" and
  "MIDTERM PROJECT RUBRIC Criteria Rating 20 15 10 5…" text. The prod DB row actually stores 18/20
  scalars filled (stats 14/20 matched, 10 unmapped) — the "all empty" state was an intermediate
  model response, not the stored draft. Both facts recorded.
- Root cause: `mapper.js` `sanitizeMapped` coerces every non-string scalar to `""`, while
  `normalizeSourceBlockReferences` read only top-level `_sourceBlocks`. Captured raw LLM JSON
  (`raw-llm-inline-scalar-refs.json`) shows scalars returned as inline `{"sourceBlocks":[…]}`
  objects, which were silently discarded. Model-shape variance, not template metadata: all 20
  normalized variables are identical across both templates; a copy of prod's `CCS Official
  Template` imported locally filled the scalars. No LLM/timeout, route, provider or file-byte
  difference was found. Prompt also lacked an explicit "absent content → empty" rule.
- One revertible code+tests commit **`afb80380`**: `inlineScalarReferences` merges inline
  `sourceBlocks`/`sourceCell` into validated references; `dropUngroundedUserScalars` drops
  rubric/CQI fallbacks with <0.7 token overlap with the extraction and reports them as unmapped;
  prompt forbids inventing template-labelled content. New parity suite + 5 tests. No schema,
  `ai_config`, template, citation or §112 byte change; no user draft touched.
- Gates: new suite 5/5; 7-suite focused import batch 47/50 with 3 pre-existing failures reproduced
  on clean `0ba1686a`; eslint exit 0; no full suite.
- Live (fresh clones / throwaways only): local full API import against a clone of prod's template
  `cmwvh5qxv0002zbsexd3u2pye`, prod post-deploy `cmwvhd7ef0006zr8kkx9huaxq`, plus one stray
  `cmwvh9a440001zr8krgiuqr7e` created by a public-proxy timeout — **all three deleted**. Post-fix
  local and prod both fill 18/20 scalars (description 744/748, grading 518/520, references 7086)
  and all loops; assessment/CQI/SDG stay empty, matching the DOCX.
- Deploy: verified `0ba1686a` at both worktrees and remote; clean FF push of feature and
  `Agaseeyyy/main` to `afb80380` (no force); parent `main` FF-merged; backend :5000 restarted from
  parent backend dir as PID 377021 with fds → `/tmp/opencode/backend-main.log`, healthz 200. Prod
  CI/CD deployed `afb80380` automatically (prod HEAD verified, clean tree); public healthz 200.
- Caveat: the public Next.js proxy cuts imports at ~30s while the backend needs ~35–40s; use the
  direct backend for large imports. Prod `.env` `CITATION_ASSUME_CONTEXT=true` was observed only,
  never changed. Off-limits drafts never touched.
- **Rollback:** `git revert afb80380`; docs commits may stay.

## §124 — Import prod/local divergence: differential proof + source fix (2026-11-25)

- Brief supersedes §122/§123's gate approach: owner removed the deterministic CQI/CAM grounding gate and prompt hardening (`97d88eb9`, pre-§122 prompt restored byte-for-byte, inline-scalar fix kept). Full differential record: `test-records/import-divergence/REPORT.md`; handoff: `handoff-124.md`.
- N=3 full imports per env with the same DOCX and the same instrumented code (new default-off `IMPORT_TRACE_DIR` dump, request + raw response + extraction/template hashes, secret-shaped keys redacted). Extraction hashes, system prompt, params (temperature 0.1, maxOutputTokens 80000, stream true, implicit maxRetries, timeout 180000) and resolved model (`deepseek-v4-1-flash-1017` @ `https://api.mistral.ai/v1`) are identical. Template structures differ in 53 metadata fields (including an alignment-loop rename), but CQI/CAM metadata is identical. All 12 raw LLM responses left CQI/CAM empty; 12 direct provider replays (6 at temp 0.1, 6 at 0) fabricated 0 and returned 12 unique hashes — provider variance affects shape/completeness only.
- **Root cause:** `course-metadata.js:186-190` backfills empty fields from `meta.latestContents` (most recent syllabus for the course, any status). Local Web-3's prior draft (CQI 6817 / CAM 1028) was copied into the new import; prod filled only the one course with a prior approved draft (8623/1094), leaving the other two empty — 3/3 local vs 1/3 prod, exact char-count matches. `getDatabaseConfiguredModel` reads only DB `ai_config`; prod's `LLM_*` env values are inert (`getVercelModel` only).
- **Fix:** `83d01dff` adds opt-out `reuseLatestContents` and disables it in both import phases; `baa0f194` pins `temperature: 0` and `maxRetries: 0` and keeps the env-gated trace. No content gate, no re-added hardening. Post-fix live imports on the same prior-rubric courses in local and prod both stored CQI/CAM `""`; eight throwaway drafts created and deleted; off-limits drafts untouched.
- Gates: A 45/48, B 32/33, C 61/63 — all failures pre-existing on clean commits; eslint 0. Deploy: three clean FF pushes of feature and `Agaseeyyy/main` to `83d01dff`, parent `main` FF-merged, local backend PID 448780 fds → `/tmp/opencode/backend-main.log` healthz 200, prod auto-deployed clean at `83d01dff` healthz 200. Prod `.env` patched/restored byte-for-byte with hash proof; no API key printed.
- **Rollback:** `git revert 83d01dff`, `git revert baa0f194`, `git revert 97d88eb9`; docs commits may stay.

## §125 — Roll back the import mapper, keep the source fix (2026-11-25)

- §125 is the next free number (§124 taken). One revertible code+tests commit **`61b26a5d`**, based on converged `974086ef` (both worktrees, parent, both remote refs verified after `git fetch Agaseeyyy`). Full record: `test-records/import-mapper-rollback/REPORT.md`; handoff: `handoff-125.md`.
- **Why:** §124 proved all raw LLM responses left rubric/CQI empty; the fabricated text came from `course-metadata.js:186-190` refilling empty fields from `meta.latestContents` (prior syllabus). `83d01dff` is the operative fix. The mapper-side mitigations from `afb80380`/`1378cf19`/`baa0f194`/`97d88eb9` proved unnecessary and the owner asked for the mapper's pre-`afb80380` state. §122–§124 records stay as historical evidence.
- **Code:** `mapper.js` restored byte-for-byte from `afb80380^` (`git diff afb80380^ -- <file>` empty): no `inlineScalarReferences`, grounding gate, prompt hardening, `IMPORT_TRACE_DIR`, `temperature: 0` / `maxRetries: 0`; back to `temperature: 0.1`, implicit retries and the pre-§122 prompt. Deleted `syllabus-import-scalar-parity.test.js` and `syllabus-import-trace.test.js`; `syllabus-import-field-boundaries.test.js` already matched `afb80380^`. Net 3 files, 7 insertions / 294 deletions.
- **Kept:** `83d01dff` untouched — `reuseLatestContents: false` at `syllabus-import.service.js:188` and `:363`, guard at `course-metadata.js:191`; its semantic-fields test passes.
- **Gates:** focused 8-suite import batch 75 tests, 71 pass, 4 fail — the same 4 failures on untouched `974086ef`, i.e. zero new failures; eslint 0. No full suite.
- **Live (throwaway drafts, all deleted):** local Web-3 `cmwvkn33h0001uise6716nikf` and prod IT 213 `cmwvkoxzt0001xe8k79qbp9u8`, both courses with prior rubric/CQI content, both stored rubric/CQI `""`; delete HTTP 200, DB counts back to 40 (local Web-3) and 1 (prod IT 213). Other fields 25/27 identical to §124; two row-shape differences are provider variance.
- **Deploy:** clean FF push of `61b26a5d` to feature and `Agaseeyyy/main` (no force); parent `main` FF-merged with user work preserved; local backend restarted from parent `backend/` as PID 462474 with fds → `/tmp/opencode/backend-main.log`, healthz 200; prod auto-deployed `61b26a5d`, clean tree, healthz 200. Both live trees verified: rolled-back mapper plus active reuse opt-out.
- **Caveat:** `temperature: 0.1` / implicit retries, no trace dump, and the old silent-emptying behaviour for inline scalar references are back; provider variance remains. The content divergence stays fixed by `83d01dff`.
- **Rollback:** `git revert 61b26a5d`; docs commits may stay.
