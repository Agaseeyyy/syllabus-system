# Citation coverage gap: `complete` on a compound week that only one constituent supports

Status: **open contract issue — not auto-fixed in this change**

The audit's finding is real and reproducible: Week 1 of the explicit GAD/AI run
(`B-explicit`) is stored as `status: complete` with `gaps: []` even though the
two instructor-requested topics (GAD policy and responsible use of AI) have no
source assignment. The cited books are real; no citation line was invented. The
coverage claim is nevertheless false.

This document records the exact code path, the failed invariant, and the
contract change required to fix it without a word-overlap heuristic.

## Evidence

Live record: `test-records/ai-prompt-flexibility/B-explicit-result.json`
(`row0Mapping.mapping`).

- `mapping.status` is `"complete"`, `mapping.gaps` is `[]`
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

## Code path

1. `backend/src/modules/ai/references/plan-topics.js:420-443` parses a row into
   topics and components. An ambiguous line can become one component
   (`decompositionPending`), but a normal bullet row produces one topic per
   authored line.
2. `backend/src/modules/ai/references/topic-citation-planner.js:554-559` skips
   ambiguous-topic decomposition in week scope and maps every row through
   `weekRequirement`.
3. `backend/src/modules/ai/references/topic-citation-planner.js:345-375`
   (`weekRequirement`) deliberately joins the heading and **every** topic line
   into one string (`scope`) and returns exactly one component:
   `components: [{ id: "t1:c1", phrase: scope, inherited: false }]`.
   The individual authored lines survive only as `subtopicPhrases`, and the
   comment says they are used **only** to admit a catalog title
   (`:355-362`).
4. `backend/src/modules/ai/references/topic-citation-planner.js:2110-2163`
   records assignments per component. Because the week is one component, a
   source accepted for any constituent becomes an assignment for the whole week.
5. `backend/src/modules/ai/references/evaluate-topic-evidence.js:236-238` tells
   the judge that a compound week is supported when the excerpt evidences
   **at least one** substantive constituent concept:
   `"A candidate is supported when the excerpt explicitly evidences at least one substantive constituent concept of that scope"`.
   The same rule appears in the system prompt at `:240`, and
   `partial_component` is accepted for week scope at `:323-325`.
6. `backend/src/modules/ai/references/topic-citation-planner.js:2212-2217`
   turns "no gaps" into `status: "complete"`. The only gap source is an
   uncovered **component** (`:2188-2193`), so a partially covered compound
   component has no way to produce a gap.
7. `backend/src/modules/ai/references/topic-citation-bindings.js:160-165`
   enforces the current shape: gaps must match uncovered components exactly, one
   gap per component, and `gap.phrase` must equal the component phrase. A
   per-subtopic gap or a second gap on the same component is rejected by
   `validateRowMapping`.
8. `backend/src/modules/ai/references/topic-citation-bindings.js:227-241`
   (`reviewFromMapping`) then derives `advisoryVerdict: "supported"` from the
   same `complete` status, and `backend/src/modules/ai/generation/reference-postprocess.js:2195`
   persists it as the row's `referenceReview`.

## Failed invariant

> A row may be `complete` only when every explicitly requested topic in that row
> has at least one source assignment whose evidence establishes it.

The current week-scope contract establishes at most one constituent concept per
accepted source and then treats the whole compound as covered. Therefore a
compound row can be `complete` while a requested topic is uncited. The judge is
following its prompt; the planner's status model is the defect.

Two additional structural facts make a local patch unsafe:

- `weekRequirement` discards the per-line component identity that a per-topic
  gap would need (`topic-citation-planner.js:345-375`).
- `assertMappingInvariants` rejects per-subtopic gaps on a supported component
  (`topic-citation-bindings.js:160-165`).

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

## Proposed contract (v6)

1. **Carry the request's authoritative concepts into citation planning.**
   `extractRequestFacts` already produces `requestedConcepts`
   (`backend/src/modules/ai/generation/request-facts.js:153-157`,
   `backend/src/modules/ai/generation/requested-concepts.js:58-97`), but
   `planSectionReferenceCitations` and `planWeeklyCitations` never receive it.
   Add `requiredConcepts` to:
   - `ai.service.js` citation calls (`:1917-1922`, `:2282`),
   - `reference-postprocess.js:1062` options and `:1200-1240` planner call,
   - `generate-chunked.js:969-977` and `:1079` calls.
2. **Mark required units, not every bullet.** In `weekRequirement`, keep the
   existing compound `scope` for search and source selection, but add a stable
   `requiredUnits` list containing only authored units that contain an
   explicitly requested concept. Matching uses the existing exact
   `containsAuthorizedConcept` normalization
   (`requested-concepts.js:115-123`), not token overlap. A row with no requested
   concept keeps today's behavior.
3. **Assess each required unit independently.** Either:
   - issue one bounded judge case per required unit against the same retained
     evidence pool (cap the units, e.g. 8, and reuse the decision cache), or
   - extend the judge schema (`evaluate-topic-evidence.js:219-229`) with
     `coveredUnitIndexes: number[]`, validate indexes against the supplied
     units, and treat every unlisted unit as uncovered.
   The first option is preferred: it changes no judge verdict semantics and
   reuses the existing component verdict path.
4. **Name the gap.** A required unit with no supporting assignment produces
   `gaps[]` with `phrase` = the authored unit text and reason
   `requested_topic_uncited`. `componentId` must remain the compound component,
   so the gap contract needs a `unitId` (or `requiredUnit`) field and
   `assertMappingInvariants` must allow multiple gaps per component when their
   unit ids differ.
5. **Derive status from required units.** `complete` only when every required
   unit is covered; otherwise `partial` when any assignment exists, and
   `unsupported`/`unavailable` when none does. `reviewFromMapping` then exposes
   the missing units through `uncoveredSubtopics` and `advisoryVerdict` becomes
   `partial`, so the UI never claims full support.
6. **Do not change source selection or text.** Required-unit gaps only change
   `status`, `gaps`, and review metadata. Existing citations stay; no citation
   is fabricated and no topic text is rewritten.
7. **Version the mapping.** Bump `CITATION_MAPPING_VERSION`; old v5 mappings
   remain readable but are never re-labelled as complete under v6. A v6 mapping
   that lacks required units must fall back to `partial`/`needs_review`, never
   silently to `complete`.

## Required tests when implemented

1. B-shaped row: a compound Week 1 scope containing `GAD` and
   `Responsible use of AI`, with only generic research-methods sources, yields
   two named gaps and `status: "partial"`; the rendered citation lines are
   byte-identical to today.
2. D-shaped row: a GAD concept supported by the Simpas "Gender and development"
   record is covered; unrelated GAD-adjacent reading remains a suitable-reading
   refusal, not a coverage claim.
3. No requested concepts: the existing `complete` behavior is unchanged.
4. A required unit with an unavailable judge produces `unavailable` (not
   `unsupported`) and still never `complete`.
5. `validateRowMapping` accepts per-unit gaps and rejects a gap whose phrase is
   not one of the requirement's authored units.

## Out of scope / not the cause

- `backend/src/modules/ai/generation/week1-orientation-guard.js` only decides
  whether Week 1 content is repaired; it does not set citation status.
- URL selection (`catalog-format.js` / `citation-format.js`) is a separate fix.
- The stored record's URLs and the catalog rows are untouched; this contract
  issue is in the citation planner's status model.
