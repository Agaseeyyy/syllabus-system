# Citation coverage gap: `complete` on a compound week that only one constituent supports

Status: **implemented — v6 citation-coverage contract (no mapping version bump)**

The audit's finding was real and reproducible: Week 1 of the explicit GAD/AI run
(`B-explicit`) is stored with `status: "complete"` and `gaps: []` even though the
two instructor-requested topics (GAD policy and responsible use of AI) have no
source assignment. The cited books are real; no citation line was invented. The
coverage claim was nevertheless false.

This document records the exact code path, the failed invariant, and the
contract that was implemented to fix it without a word-overlap heuristic.

## Evidence

Live record: `test-records/ai-prompt-flexibility/B-explicit-result.json`
(`row0Mapping.mapping`).

- `mapping.status` was `"complete"`, `mapping.gaps` was `[]`
  (`B-explicit-result.json`, `row0Mapping.mapping.status/gaps`).
- The Week 1 topic scope contains both requested topics
  (`B-explicit-result.json`, `row0Mapping.mapping.topicText`):
  `Gender and Development (GAD) policy and gender-responsive research practice`
  and `Responsible use of AI in research and academic writing`.
- Both assignments quote generic research-process text
  (`B-explicit-result.json`, `row0Mapping.mapping.assignments`):
  - Oates: `The purpose and products of research -- Overview of the research process`
  - Tang: `Overview, proposal, and literature review -- Research overview`
- Neither assignment's evidence mentions GAD, gender-responsive practice, AI,
  or AI ethics (`B-explicit-result.json`, `row0Mapping.mapping.evidence`).
- The auditor's own summary states the same conclusion:
  `test-records/ai-prompt-flexibility/REPORT.md:182-186` and `:256`.

## Original code path (before v6)

1. `backend/src/modules/ai/references/plan-topics.js:420-443` parses a row into
   topics and components. An ambiguous line can become one component
   (`decompositionPending`), but a normal bullet row produces one topic per
   authored line.
2. `backend/src/modules/ai/references/topic-citation-planner.js:554-559` skipped
   ambiguous-topic decomposition in week scope and mapped every row through
   `weekRequirement`.
3. `weekRequirement` joined the heading and **every** topic line into one string
   (`scope`) and returned exactly one component:
   `components: [{ id: "t1:c1", phrase: scope, inherited: false }]`.
   The individual authored lines survived only as `subtopicPhrases`.
4. The mapping loop recorded assignments per component. Because the week was one
   component, a source accepted for any constituent became an assignment for the
   whole week.
5. `backend/src/modules/ai/references/evaluate-topic-evidence.js:236-238` told
   the week judge that a compound week is supported when the excerpt evidences
   **at least one** substantive constituent concept. The same rule appeared in
   the system prompt, and `partial_component` was accepted for week scope.
6. The planner turned "no component gap" into `status: "complete"`. The only gap
   source was an uncovered **component**, so a partially covered compound
   component had no way to produce a gap.
7. `backend/src/modules/ai/references/topic-citation-bindings.js` enforced the
   old shape: gaps had to match uncovered components exactly, one gap per
   component. A per-subtopic gap or a second gap on the same component was
   rejected by `validateRowMapping`.
8. `reviewFromMapping` then derived `advisoryVerdict: "supported"` from the same
   `complete` status, and `backend/src/modules/ai/generation/reference-postprocess.js`
   persisted it as the row's `referenceReview`.

## Failed invariant

> A row may be `complete` only when every explicitly requested topic in that row
> has at least one source assignment whose evidence establishes it.

The old week-scope contract established at most one constituent concept per
accepted source and then treated the whole compound as covered. Therefore a
compound row could be `complete` while a requested topic was uncited. The judge
was following its prompt; the planner's status model was the defect.

## Why no heuristic patch

A post-hoc check such as "does the assignment quote contain the topic words"
would be brittle and would mislabel real coverage:

- GAD is often evidenced as "Gender and development" (the D run's Simpas title),
  not the acronym `GAD`.
- A valid source may support a paraphrase or a specific technology
  (`evaluate-topic-evidence.js:237` explicitly allows this).
- A quote is a short anchor, not the whole evidence span, so quote-only matching
  would under-report even when the evidence establishes the concept.

That is why this change stops at the contract boundary instead of guessing.

## Implemented v6 contract

### 1. Requested concepts are carried into week planning

- `extractRequestedConcepts(instruction)` (existing,
  `backend/src/modules/ai/generation/requested-concepts.js`) is derived once in
  `planSectionReferenceCitations` and passed to the planner as
  `requestedConcepts`.
- The second planner call in the same file
  (`finalizeScopedCitationGroups`) derives the same option, and
  `generate-chunked.js` passes `basePromptArgs.requestedConcepts` through the
  same planner entry point.
- `planWeeklyCitations` accepts `options.requestedConcepts`; absence/empty keeps
  the v5 shape exactly (no `requiredUnits`, no extra judge calls).
- `weekRequirement` attaches `requiredUnits: [{ id: "u1", text }]` only for
  authored units (heading + topic lines) that pass the existing exact
  `containsAuthorizedConcept` normalization. No token overlap and no new
  lexicon. Units are deduped, capped at 8, and not every bullet becomes a
  required unit.

### 2. Per-unit coverage is judged independently

- After the week's supported evidence is selected, each required unit is checked
  against that same supported evidence pool with
  `createCitationAssessmentRun.assess(...)` and `scope: "component"` (the
  assessment run already fixes `termGate: false`). The judge's criteria are
  unchanged.
- A unit is covered only when at least one supported evidence record returns a
  `supported` verdict under component scope.
- The checks reuse the existing assessment run, its 32-call / 4-minute budget
  and the request decision cache. There is no second retrieval sweep. Units are
  capped at 8.
- With no supported evidence at all, the unit is uncovered without a judge call.
- Every required unit is re-judged under component scope, including a
  single-unit week whose unit text equals the assessed component phrase. The
  week verdict accepts `partial_component`, so it cannot stand in for a
  component-scope full-coverage verdict.
- If final source selection removes the record that covered a unit, the unit is
  re-labelled with a named gap rather than left as a false `complete`.

### 3. Named gap and honest status

A required unit with no supported component-scope verdict produces:

```js
{ componentId, unitId, phrase: <authored unit text>, status: "unsupported", reason: "requested_topic_uncited" }
```

- Judge verdicts that are all `unavailable` produce `status: "unavailable"` for
  that unit gap, never `supported` and never `complete`.
- The component keeps its existing assignments and citations. No text is
  rewritten, no source is removed, and no citation is fabricated.
- `status` becomes `partial` when assignments exist and any required unit is
  uncovered. The existing `unavailable` / `unsupported` rules for weeks with no
  assignments are unchanged. A mapping with an uncited required unit is never
  `complete`.
- Status precedence is one shared rule (`rowStatusFromCoverage`): `complete` only
  when there are no gaps; `partial` whenever assignments exist, even when a
  surviving unit gap is `unavailable`; `unavailable` / `unsupported` only when
  the row has no assignments. The finalizer's gap rebuild uses the same rule, so
  an unavailable unit gap with assignments cannot be mislabelled `unavailable`.
- `reviewFromMapping` maps the unit gap `phrase` into `uncoveredSubtopics`, so
  `advisoryVerdict` becomes `"partial"` and `rowStatus` is `"partial"`.

### 4. Mapping invariants, validation and repair paths

- `shared/schemas/topic-citation.schema.ts` adds optional
  `requiredUnits: [{ id, text }]` to `CitationTopicSchema` (max 8) and optional
  `unitId` to a gap item. Both schemas stay strict; the new fields are optional.
- `aggregateCoverage` now reports `unitGaps` and requires both full component
  coverage and zero unit gaps for `complete`.
- `assertMappingInvariants` / `validateRowMapping` now enforce:
  - ordinary component gaps keep the one-gap-per-uncovered-component rule;
  - a unit gap is allowed only on a covered component and only when its
    `unitId` / `phrase` match that topic's `requiredUnits`;
  - duplicate unit gaps are rejected;
  - a unit gap and a whole-component gap on the same component are rejected;
  - `complete` is invalid with any unit gap;
  - a mapping with unit gaps must be `partial`.
- Every gap-rebuild/repair path keeps unit gaps on covered components and never
  silently restores `complete`:
  - `capOverMatchedMapping`,
  - `retainDowngradedPriorSources`,
  - the partial-fulfillment rebuild in `finalizeScopedCitationGroups`,
  - the post-selection coverage rebuild in `topic-citation-planner.js`.
  Where a repair path cannot re-judge a unit, it keeps the gap (conservative)
  rather than dropping it.
- The planner's post-selection pass also replaces a component's unit gaps with
  the ordinary whole-component gap when final selection removed its last
  assignment.

### 5. No mapping version bump

`CITATION_MAPPING_VERSION` stays at 5. The change adds optional fields and new
gap reasons, not a new mapping shape: a v5 mapping without `requiredUnits` still
parses, validates and behaves exactly as before. Historical stored claims are
not re-labelled or migrated; they remain readable v5 records. The next planned
citation run produces the v6 behavior. Bumping the version would force stored
drafts/proposals to be regenerated for a contract that is backward-compatible.

## Files changed

- `shared/schemas/topic-citation.schema.ts` — optional `requiredUnits` and
  gap `unitId`; version unchanged.
- `backend/src/modules/ai/references/topic-citation-bindings.js` —
  `aggregateCoverage`, invariant validation, `isUnitGap`.
- `backend/src/modules/ai/references/topic-citation-planner.js` — requested
  concepts, required units, per-unit component-scope checks, named gaps,
  post-selection reconciliation.
- `backend/src/modules/ai/generation/reference-postprocess.js` — derives and
  passes requested concepts at both planner calls, keeps unit gaps in repair
  paths.
- `backend/src/modules/ai/generation/generate-chunked.js` — passes the already
  derived `basePromptArgs.requestedConcepts` through both planner calls.
- `backend/tests/ai-week-subtopic-title-gate.test.js` — replaces the old
  false-`complete` characterization with v6 expectations.
- `backend/tests/ai-citation-required-units.test.js` — B/D/no-concept/
  unavailable/validator/repair regression coverage.

`shared/dist` is gitignored and was rebuilt locally with
`pnpm --filter @syllabus-system/shared build` so backend tests resolve the new
optional fields. Only the source schema change is tracked.

## Behavior summary

| Situation | Status | Gaps |
| --- | --- | --- |
| Every component and every required unit covered | `complete` | none |
| Assignments exist, the compound component is covered, one required unit uncited | `partial` | one gap per uncited unit, `requested_topic_uncited` |
| No assignment for the compound component | unchanged (`unsupported` / `unavailable`) | ordinary whole-component gap; unit gaps are not used on uncovered components |
| Unit judge returns only `unavailable` | `partial` (never `complete`) | unit gap with `status: "unavailable"` |
| No requested concepts | unchanged v5 shape | unchanged |

## What remains model-dependent

- Whether a source establishes a unit is still the component-scope judge's
  judgment. A real but paraphrased treatment can be refused; that produces a
  conservative gap, not a false `complete`.
- The week-scope judge still decides whether the compound component has any
  support. This change does not alter its criteria or accept more sources.
- A unit gap is not a claim that no book exists; it is a claim that no retained,
  supported evidence in this mapping establishes that authored unit. Catalog
  discovery quality and judge calibration remain the model-dependent parts.

## Tests

Run in `backend/`:

```bash
node --test tests/ai-stale-binding-fix.test.js tests/ai-week-subtopic-title-gate.test.js \
  tests/scope-week-binding.test.js tests/ai-book-selection-catalog-format.test.js \
  tests/ai-week1-orientation-prompt.test.js tests/ai-citation-required-units.test.js
```

The contract tests cover:

1. B-shaped Week 1 with GAD + responsible AI and only generic research-methods
   evidence: two named gaps, `status: "partial"`, assignment/citation set
   byte-identical to the no-concept run, review verdict `partial` naming both
   units.
2. D-shaped: a genuine `Gender and development` source covers the GAD unit; the
   AI unit still yields a gap.
3. No requested concepts: no `requiredUnits`, no unit judge calls, existing
   `complete` output unchanged.
4. Only `unavailable` unit verdicts: `unavailable` gap, never `complete`.
5. `validateRowMapping` accepts a valid unit gap and rejects a bad
   `unitId`/`phrase`, duplicate unit gaps, and `complete` with a unit gap.
6. Repair regression: `capOverMatchedMapping` keeps the unit gap and forces
   `partial`; the result still validates.

## Out of scope / not the cause

- `backend/src/modules/ai/generation/week1-orientation-guard.js` only decides
  whether Week 1 content is repaired; it does not set citation status.
- URL selection (`catalog-format.js` / `citation-format.js`) is a separate fix.
- The stored record's URLs and the catalog rows are untouched; this contract
  issue was in the citation planner's status model.
