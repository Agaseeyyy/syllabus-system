# §112 — Concept-match judge tier + honest mixed-drop no-op (2026-11-25)

Code+tests: one revertible commit **`89ce3368`** on `fix/concept-match-judge-tier`, based on converged `a7f36259`. Parent `main` merged to `0497b367` (regular merge); both feature branch and `Agaseeyyy/main` pushed clean FF (no force). Backend `:5000` restarted from the parent backend dir with stdout/stderr redirected to `/tmp/opencode/backend-main.log`; one health check → HTTP 200. No migration, `ai_config`, schema or user-draft write; no applies. DB `syllabus_catalog_prod_clone_20261103`.

All live jobs used fresh disposable clones; every source draft was SHA-256 hashed before/after the clone insert and byte-identical (e.g. Web-3 source `a3e604b2…ba4a7967e`). User draft `cmwuwfhjm0001imsegpb8olj8` was never written.

## 1. Criteria text — before / after (verbatim)

The strict standard lives in **two strings** in `backend/src/modules/ai/references/evaluate-topic-evidence.js`, both gated to week scope (`termGate:false && scope:"week"`, reached from `citation-assessment-run.js:89` and `topic-citation-planner.js:594`). Component scope, verdict classes, quote anchoring (§76), §102 evidence-bundle format, caps, exclusivity and Week-17 retention are byte-unchanged.

**BEFORE — `assessmentRules`, weekScope branch (line 174):**

```
Return sameInstructionalMeaning and substantiveCoverage separately. The required topic is the scheduled week's scope, not a single bullet. Classify coverageRelation as full_component when the evidence establishes the entire listed scope, partial_component when it establishes a substantive part of it, related_only when it establishes an adjacent topic, and none when it establishes no relevant treatment. In reason, name what the excerpt teaches and any part it omits. Supported requires both boolean checks and full_component or partial_component; otherwise use unsupported.
```

**AFTER (line 174):**

```
Return sameInstructionalMeaning and substantiveCoverage separately. The required topic is the scheduled week's scope — a compound of constituent concepts — not a single bullet. A candidate is supported when the excerpt explicitly evidences at least one substantive constituent concept of that scope; name the shared concept in reason. A different specific technology is acceptable when the underlying concept is the same and explicitly evidenced (for example server-side dynamic pages, or database CRUD with SQL), so a single source need not cover every listed concept. The shared concept must be a specific constituent concept — a named method, technique, task or system behavior explicitly taught — never the week's broad discipline or field. A catalog title naming only the general field evidences no constituent concept: "Researching information systems and computing" does not evidence needs-assessment instruments or critical appraisal of scholarly works, so it stays related_only even when selected by the instructor. Classify coverageRelation as full_component when the evidence establishes the entire listed scope, partial_component when it establishes a substantive part of it (a specific constituent concept, including through a different specific technology), related_only when the only connection is broad-field/discipline adjacency with no specific constituent concept evidenced, and none when it establishes no relevant treatment. A shared specific constituent concept is sufficient; a shared general field or discipline label alone is not — refuse broad-field-only candidates as related_only, even when a word or two overlaps. In reason, name the specific shared constituent concept and where the excerpt evidences it, or say why only the general field matches. Supported requires both boolean checks and full_component or partial_component; otherwise use unsupported.
```

**BEFORE — `systemPrompt`, final weekScope interpolation (line 177):**

```
A compound week scope is judged as one unit: a substantive part of the listed scope is partial_component, not a refusal.
```

**AFTER (line 177):**

```
A compound week scope is judged as one unit, but a single source need not cover every listed concept: identify the week's constituent concepts from the supplied topic and accept a candidate that explicitly evidences at least one of them, naming that concept in reason. A different specific technology is acceptable when the underlying concept is shared and evidenced (for example server-side dynamic pages via PHP rather than Node/Express, or database CRUD with SQL rather than a named library). The shared concept must be a specific constituent concept explicitly taught — a method, technique, task or system behavior — not the week's broad discipline or field. A candidate connected only through the general field or a broad discipline title, with no specific constituent concept evidenced, is related_only and must be refused even when selected by the instructor (for example, the title "Researching information systems and computing" does not evidence needs-assessment instruments or critical appraisal of scholarly works). Broader field adjacency is not concept overlap, and a one- or two-word discipline overlap is not a shared constituent concept.
```

No change to the verdict classes (`full_component`/`partial_component`/`related_only`/`none`), to `refuse()` at `:245-259` (already accepts partial in week scope and refuses related_only), or to `anchorSpan` at `:123-139`.

## 2. Where the boundary is drawn, and what pins it

- **Accepted:** a specific constituent concept is explicitly evidenced — even under a different named technology (PHP/MySQL for a `mysql2`/EJS week; Spring Boot/JPA CRUD for a MySQL CRUD week; a database-systems text for schema design). The shared concept must be named in the reason; the quote still anchors verbatim to the evidence.
- **Refused:** only a broad field/discipline overlap — a general web-development survey with no constituent concept, or the historical Oates title `Researching information systems and computing` for a needs-assessment/critical-appraisal week. Discipline-word overlap ("researching … computing") is not concept overlap; selection by the instructor does not override it.
- **Unit pin:** `tests/ai-topic-evidence-evaluation.test.js` → `concept-match: different technology with a shared constituent concept is supported, broad-field-only is refused` (asserts the prompt contains `shared constituent concept` + `Broader field adjacency is not concept overlap`; `partial_component` + named concept → `supported`; broad-field `related_only` → `unsupported`) and `concept-match keeps adjacent-only research/needs-assessment candidates refused` (asserts the prompt names the `broad discipline title`/Oates floor; `related_only` → `unsupported` with `coverageRelation:"related_only"`). The existing `361-char related_only` refusal test is unchanged and still green.
- **Live pin:** L3b below — Oates selected on the research course: `0 complete, 1 without support`, clarification, **0** mappings, 0 citations.

## 3. Honest terminal (§104, narrow extension)

`backend/src/modules/ai/generation/fresh-generation-proposal.js:332-351` — the guard now fires when **at least one** generated section was compared and matched `SECTION_UNCHANGED_VS_BASELINE` **and** every other drop reason is `NO_SECTIONS_GENERATED`. Mixed case returns `no_changes` with `No additional references could be verified for the remaining weeks; existing citations were preserved.` (`reasonCode:"no_changes"`). The fully-cited all-unchanged case keeps its original message and `reasonCode:"section_unchanged_vs_baseline"`; no-generated-section, selected-book add, excluded-section and prior-group semantics are unchanged. New tests: `mixed drop reasons … honest no_changes terminal` and `an excluded section in the mixed reasons still keeps the original 422 semantics`.

## 4. Changed test expectations

**None modified or removed.** Every pre-existing expectation passes unchanged (including `week scope accepts a substantive part…`, whose `/partial_component when it establishes a substantive part/` regex still matches). Additions only: `ai-topic-evidence-evaluation.test.js` 24→26 tests (+2), `ai-no-reviewable-changes-fix.test.js` 12→14 tests (+2).

Gates (each file run individually, all **0 failures**): topic-evidence 26, no-reviewable-changes 14, citation-selection-refusals 48, multibook-controller 6, multibook-partial 5, citation-overmatch-fix 13, week-gap-discovery 29, scaled-citation-cap 9, topic-citation-contract 82, week-subtopic-title-gate 16, lp-empty-refs-fix 10, citation-assessment-budget 14. `npx eslint` on all 4 changed files: clean. No full suite (no `shared/` change).

## 5. Live verification (fresh clones, :5001 running the candidate code)

Harness/harness artifacts: `test-records/concept-tier/{clone.cjs,run.cjs,*}.json`, full verbatim events in `*-job.json` / `*-events.json` / `*-proposal.json` / `*-summary.json`. Five runs (one over the ≤4 budget): the 4th was a corrective control after a real over-acceptance, the 5th re-proved L1 against the final tightened prompt.

| Run | Clone / job / proposal | Result |
|---|---|---|
| **L1** (looser first prompt) | `ct_concept_l1_web3` / `b9b1447c2ed34eb9a5b43594` / `prop_26fd6ae4b4da0a2c949c319e` | `done`; `4 complete, 0 without support, 6 uncovered`, 10 mappings. CARE Week 9 cell received an unvetted model-generated line with **no** mapping (model variance; did not recur in L1b). |
| **L2** IT 101 regression | `ct_concept_l2_it` / `0395151b61c3874d0a859d01` / `prop_8e942819630ba9c211d74e66` | `done`; `10 complete, 0 partial, 0 without support, 1 uncovered`, 11 mappings, 13 changed rows. Accepted books (`Researching information systems and computing`, `Research methodology and quantitative techniques`, `Management and business research`) evidence the research-process/needs-assessment constituent concept, not field adjacency alone. |
| **L3** (looser first prompt) | `ct_concept_l3_oates` / `10b0831bc1c9ea8150548d4a` / `prop_4785eedf6a8a4b9445094740` | **Over-acceptance found:** Oates accepted on title-only evidence (`advisoryVerdict:supported`, `method:semantic_judgment`) for Weeks 6-7. Tightened the hard floor (§2 above) before shipping. |
| **L3b** (final prompt, corrective control) | `ct_concept_l3b_oates` / `08c1134607f6c2a7a470a6db` / `prop_27f6598d2a9d3fef0c59d570` | **Honestly refused:** `citation_plan: 0 complete, 0 partial, 1 without support, 1 uncovered`; `clarification: 1 selected book could not be supported by the evidence review and is carried as a question on the proposal.`; 0 mappings, 0 citations. |
| **L1b** (final prompt) | `ct_concept_l1b_web3` / `fc71669d5b38313e8c6cc3d2` / `prop_1fbc1d3c264bfe7f2ed93ac7` | `done`; `4 complete, 0 partial, 0 without support, 6 uncovered`, 10 mappings; 8/32 assessment calls, 38s/240s. |

**L1 / L1b exact instruction:** `Add reference citations for every week in the learning plan.` (panel `full`/`auto` payload, `withBookLookup:true`, no `includeKeys`, no selected books). L1b per-row `references` before → after (verbatim, chars; citation count):

| Row | Week | Before | After | Cites |
|---:|---|---:|---:|---:|
| 2 | Week 4 | 0 | 282 | 1 — `Indo-continental Academic Publishers. 2025. Full-Stack Web Development: A Comprehensive Guide … Zenodo … 10.5281/zenodo.17797670.` |
| 8 | Weeks 13 – 14 | 0 | 132 | 1 — `Duckett, Jon. 2022. PHP & MySQL. … biblionumber=29320.` (technology difference; shared SQL/database concept) |
| 9 | Weeks 15 – 16 | 132 | 299 | 2 — Duckett 2022 **retained byte-for-byte** + `Hinkula, Juha. 2022. Full stack development with spring boot and react. … biblionumber=30271.` |
| 10 | Weeks 17 – 18 | 0 | 144 | 1 — `Thompson, Camila. 2023. Database systems. … biblionumber=32543.` (schema-design concept) |

Rows 0, 1, 3, 4, 6, 7 and CARE rows 5 (Week 9) and 11 (Week 19) stayed at **0** citations. Per-week max **2** (cap 3 untouched). Supported judge excerpts (verbatim from `L1b-proposal.json`): `The rapid evolution of digital technologies has transformed web development into a dynamic, essential field that bridges user experience, backend logic…`; `Section A. Basic programming instructions — … Section B. Dynamic we…` (PHP & MySQL); `Part 1: Backend programming with spring boot — … Using JPA to create and access a database…`; `Database systems: design and management`.

## 6. Deploy / convergence / rollback

- Feature branch `fix/concept-match-judge-tier` → remote at `89ce3368`; `Agaseeyyy/main` and local parent `main` → `0497b367` (regular merge of the feature branch). `git ls-remote` after push confirms both. No force push.
- Backend `:5000` (PID 90513) started from `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`, stdout **and** stderr → `/tmp/opencode/backend-main.log` (verified via `/proc/90513/fd/{1,2}`); one `/api/v1/book-lookup/healthz` check → **200**. The prior `node --watch` supervisor tree (PIDs 5351/5352/89963) was retired so the log is real. `:5001` test backend stopped.
- **Rollback:** `git revert 89ce3368` restores the strict whole-week criteria and the all-unchanged-only §104 guard, and removes the four new tests. Docs commits may stay.

## 7. Caveats

- Model judgments are nondeterministic: L1's CARE Week 9 cell once received an unvetted model-authored citation line with no `referenceMapping` (CARE logic untouched by this change); L1b under the final prompt left it empty. Do not treat a specific title as guaranteed.
- Six of twelve Web-3 weeks remain uncovered (`search_truncated`, metadata-only catalog records); the tier honestly cites only weeks with an evidenced constituent concept. Retrieval and §102 K=5 were not changed.
- L2's `Research methods in social sciences` mapping carries a loosely related chunk excerpt on one row — pre-existing evidence bundling, not a change in this tier.
