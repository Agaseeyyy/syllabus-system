# Empty learning-plan references — forensic review

**Scope:** read-only. No source edits, no DB writes, no applies, no generation replay performed
(the clone census and transcript/memory/code archaeology below are all SELECT / read operations).
**Head:** `20469ea5` (§65), worktree `syllabus-system-book-selection`, branch `feature/user-book-selection`.
**DB:** `syllabus_catalog_prod_clone_20261103` (guard verified on every connection; `SELECT current_database()`).
**Artifacts:** `/tmp/opencode/empty-refs/` → copied to `test-records/empty-refs/` (uncommitted).

---

## 0. One-sentence verdict

The remaining empty learning-plan reference cells are **predominantly by-design fail-closed
outcomes, not a live write/merge bug**: the model is *instructed* to leave weekly reference cells
empty and the server fills them **only** when the assessor produces a supporting evidence edge;
CARE/exam rows are intentionally bare. The two currently empty cells in the rich draft are exactly
of those two classes. Historical transport / guard / write failures were real but were fixed;
the approaches that did **not** work are enumerated in §1.4 and must not be repeated.

---

## 1. Timeline of attempted fixes since Nov 5

Legend: **worked** = live-confirmed / regression-locked; **partial** = unit-confirmed but live path
not exercised, or one class fixed while another remained; **failed/reverted** = tried and abandoned
or explicitly rolled back; **policy** = deliberate rule change, not a defect fix.

### 1.1 Chronological ledger (date | commit | change | outcome | evidence quote)

| Date | Commit / hash | What it changed | Outcome | Verbatim evidence quote |
|---|---|---|---|---|
| 2026-11-05 → 11-06 | `6505c7ab` | Coordinated whole-draft generation with evidence-backed topic citations; retained/block/component discovery phases; 32-call/4-min budget | partial (foundation; exposed later quality defects) | "Existing 32calls/4min/10case/1inflight/30sec and12minjob unchanged." (mind `coordinated-generation-first-implementation-2026-11-05`) |
| 2026-11-05 (Stage 1/2 investigation) | zcode session `sess_9724e123…` | Hypotheses A–D; user corrections; plan-only, no implementation | worked (diagnosis) | "citation-stage latency is **discovery-volume-bound**… Coverage and latency share one root cause." (transcript, `msgseq=58`, 2026-11-05) |
| 2026-11-07 | `82abc80d`, `1a8a6633` | Week-scope citations: one, then up to three, verified sources per week — "matching the real BSCS syllabus References cell" | worked (policy aligned to real syllabi) | `1a8a6633`: "keep up to three verified sources per week, matching the real BSCS syllabus References cell" |
| 2026-11-07 | `cd90499f` (and prompt edits) | CARE weeks kept bare — label, N/A in other cells, week number only | worked / **by-design source of empty cells** | `cd90499f`: "keep CARE weeks bare (label, N/A cells, week number only) matching the real templates"; prompts.js:520: `"CARE WEEK" with "N/A" in the other cells` |
| 2026-11-07 | candidate-level grading (worker `hy4free`) | Tried grading at candidate level | **FAILED → REVERTED** | "candidate-level grading FAILED and was REVERTED (proposals up but supports not; no_supported_evidence 19->47)" (mind `live-week-scope-review-reason-alt-found-2026-11-07`) |
| 2026-11-07 | — (model-output tolerance) `9d86d862` on 11-08 | Malformed assessor decisions (`reason_short`, `reason_alt` extra keys) caused 8/12 weeks to be marked `provider_unavailable` | partial → fixed by tolerance | "8 invalid decisions ALL unrecognized_keys [\"reason_alt\"]… 8 -> unavailable -> rows 1,2,7,10 … MISLABELED provider_unavailable (label conflates outage vs invalid decision)" (mind `live-week-scope-review…`) |
| 2026-11-08 | `bdfb7005`, `6dd1c3ab` | Zero-proposal fallback sweeps uncovered weeks; report `no_supported_evidence` when fallback candidate refused | worked | `6dd1c3ab`: "report no_supported_evidence when zero-proposal fallback candidate is refused" |
| 2026-11-08 | `1a8a6633`, `real-syllabus-reference-counts-basis` | Established real-world benchmark: BSCS 8/10, BLIS 5 rows/8 entries, ITA-315 8/11, Capstone 8/10 rows with refs | worked (benchmark) | "real syllabi cite 1-4 per week (median ~2), heavy cross-week reuse of core texts, NO per-week cap of 1"; "The KOHA_MIN_CITES=10 campus floor is stricter than any real sample." |
| 2026-11-08 | `citation-verification-16of16` (read-only verification) | Verified 16/16 assigned citations exist in DB with verbatim-contained quotes and cross-week reuse | worked (quality proof) | "16/16 verified… cross-week reuse REAL with DIFFERENT quotes per week" |
| 2026-11-13 → 11-14 | `13821f65`, `b6a7dcda`, `d6b6a933`, `46e0bf47`, `8a187660`, `d93debae`, `27bf2db9` | Exclusive-mode and scoped-weekly guards; fair assessment of selected books | partial (gate chain walked many rounds) | "Fix silent apply refusals + mapper fidelity"; "Fix split-repair vs exclusive guard" (agent descriptions); commit `d93debae`: "keep existing sources and inert selection out of the exclusive guard" |
| 2026-11-14 | `6fa44b91`, `40440c12`, `09349e88`, `92b8d19e`, `33955268`, `5e897c78`, `fc4a02ce`, `d2679083`, `66c613e6` | Fused-line split repair; dedupe; kept-line identity; exactness logging; allow same source across weeks | worked (each fixes a distinct false failure) | `6fa44b91`: "split fused citation lines at the weekly exactness boundary"; `5e897c78`: "a weekly source may repeat across weeks — scope the duplicates guard" |
| 2026-11-14 | `1e00aa49` | Persist selection summary for citation sections that end empty | worked (observability) | "persist the selection summary for citation sections that end empty" |
| 2026-11-15 | `4b09358d` (**D1**) | New `writableFields` fact: a reference add maps each target section to its **citation column only**; `buildFillPlan` filters `fillMissingKeys` through it; `preservedContentKeys` + merge honor it | worked (unit + live refusal clause; positive path not live) | "Root cause (file:line): `buildFillPlan` (was ~L411) emitted `fillMissingKeys=[\"learning_plan\"]` with no column facet, and `mergeMissingGeneratedContent` (was ~L1033) only applied column filtering when `fillFieldKeys` was non-empty." (agent `070bff…`) |
| 2026-11-15 | `3699b164` (**W4**) | `namedSections` fact; `selectionBound` guard compares *effective* (prose-named) targets, not widened `targetKeys` | worked (live: no clarification; `operation_ready: 2 operation(s) validated`) | "request-strategy.js:486–493 — the guard filtered `targetKeys` (still carrying the widened bibliography key) although `facts.targetWeeks` had already scoped the Learning Plan rows." (agent `070bff…`) |
| 2026-11-15 | `b4c5a056`, `a2351532` | Named-week replace scoped to those rows; named weeks bind the weekly planner (`writableRowIndices`) | worked | "the named-weeks fact now **overrides** the preserve heuristic — `writableRowIndices: new Set(scopedRowIndices[loop.name])`" (transcript `msgseq=2969`, 2026-11-15) |
| 2026-11-15 | `1fe7404b`, `abe8a2b9` (**A-list**) | Surface 409/410 apply refusals in UI; render exact mapper 502 message | worked | "apply refusals silent in UI (410/409 never rendered, Accept stays clickable)" → fixed with `showApplyRefusal` + `dropRefusedProposal` |
| 2026-11-16 | `1b7c695e`, `e1995dd5` (policy) | `KOHA_MIN_CITES` **10 → 6**; reference-rebuild shortcut derives from the same constant | worked (unblocked scoped edits) | "with a 10-cite campus floor no scoped weekly edit could satisfy the gate, so every selected-book add died with `campus_minimum_unmet_or_unresolved` before the planner ran. Six matches real BSCS syllabi." (mind `instructor-book-selection-session6`); agent `f560…`: "Residual risk: protected prompts.js still contains hardcoded 'AT LEAST 10 CSPC_LIBRARY-tagged'" |
| 2026-11-16 | `a5eb0a25` | Split-aware exclusive guard keeps prior fused fragments; records not strings; repaired text written to `group.changes` | worked (3-case regression) | "the exclusive guard compared fragments against priorCitations (a string Set holding only the pre-edit fused line)… the kept Tomsho fragment therefore looked like a new unselected identity → 422." (agent `a516…`) |
| 2026-11-16 | `d8ca9f19`, `7a50f9ed`, `a2a1a5b2`, `5e3e601c` | HTML-escaped identity; week label ≠ count; name rejected line / row / counts in refusal | worked | session7 memory: "HTML-entity exclusive-guard false positive fixed"; "Week-label reference-count false refusal fixed" |
| 2026-11-16 | `a3d8ab26`, `cbe8dad2` | **Partial fulfillment**: keep supported subset, emit structured follow-up (exclude / move) | worked (positive path proven once) | job `316f69f4…`: "Citation plan 1 complete / 0 partial … Durable proposal `prop_4ba3d69931bf8cf3b50a7ce6` … ONE insert_text op" (mind session6) |
| 2026-11-16 → 11-17 | provider `wb/hy4free` as generation model | Tried alternate model | **FAILED (incompatible)** | "wb/hy4free as generation model ⛔ Incompatible — empty content, deterministic fail-fast; `ai_config` safely restored" (transcript `msgseq=3164`) |
| 2026-11-17 | `486f1fc8`, `e8aa6b45` | **Removed** UI panels `Reference evidence: needs review` + `Topic coverage matrix` (noise) | worked but **reverted the per-cell reason UI** — do not re-add as panels | "CRITICAL distinction honored: backend metadata … is FUNCTIONAL — the apply path (topic-citation-state.js:29) reads it to validate applies; backend untouched." (mind session7) |
| 2026-11-17 | `e41a1d23` | Scope-conflict and empty-change-set clarifications | worked (live replays pass) | "explicit full mode + strictly-narrower classifier route → 422 + requiresClarification:true + prompt naming BOTH choices; no proposal, no generation call." |
| 2026-11-18 | `5db641d6` | **N/A placeholder cleanup** — `isPlaceholderReferenceValue` / `dropPlaceholderReferenceCells` | worked | "D1 N/A cells: root cause = MODEL OUTPUT (CARE-week prompt tells model to write N/A … segment runs put it in references too…)" (mind session7 §44) |
| 2026-11-18 | `b8ebe503`, `f1c74ebb`, `ed9353e1`, `bc9ab5d3` | Retained-line exactness/value exemptions; re-anchor marks after normalization; kill canned "No content changed" | worked (false failures removed) | "every remaining failure is an honest assessment verdict"; "value-gate retained exemption WORKS — live events prove it: operation_ready '2 operation(s) validated' … retained_citation_kept '4 retained line(s) kept verbatim'" (mind session7 §47) |
| 2026-11-18 (parent decision) | — | Accept the evidence-gate refusals as **correct**; defer include_anyway | policy decision | "the F2-BSCS live replay ending at the evidence gate … is the pipeline's DESIGNED fail-closed behavior, NOT a defect — the assessor genuinely found no topic-support evidence for the selected books" (mind session7 §47) |
| 2026-11-19 | `a598804f`, `54f0a515` | **include_anyway** instructor override (opt-in) + choice buttons on terminal clarifications | worked (opt-in only) | `a598804f`: "add include_anyway instructor override for evidence-refused selections" |
| 2026-11-19 → 11-20 | `5d495cfd`, `3cbf5912`, `44b7f810` | Canonical reference storage unified across generation paths; deterministic reference-list rendering | worked (format/storage) | `3cbf5912`: "unified canonical reference storage across generation paths" |
| 2026-11-20 | `60e161da` | **Already-satisfied** reported as an outcome, not a failure | worked | `already-satisfied.js:17-18`: "Already satisfied: ${count} requested book… are already cited in ${section}. No changes were needed." |
| 2026-11-20 | `20469ea5` (HEAD) | Docs §65 grading normalization closure | n/a | — |

### 1.2 Fixes visible in current source (file:line proof)

- `reference-postprocess.js:740-758` — `isPlaceholderReferenceValue` / `dropPlaceholderReferenceCells` (N/A cleanup).
- `reference-postprocess.js:824-847` — cached-plan context/cell-hash guards (422 on any drift).
- `reference-postprocess.js:883-925` — `planWeeklyCitations(...)` call; `writableRowIndices` from `scopedRowIndices` at `:889-896`.
- `reference-postprocess.js:1410-1427` — exclusive guard (uses `splitPriorFragments`, `:1415`).
- `reference-postprocess.js:1429-1439` — retained lines exempt from identity/exactness (`keptFlags`).
- `reference-postprocess.js:1644-1692` — count/evidence refusal; `:1666-1690` the §49 zero-match → clarification path.
- `topic-citation-planner.js:970-1040` — **component-local** gap reasons (D-fix landed): comment `:1022-1025` "The gap label reads component-local state only — a sibling's failed path or shortlist overflow never relabels this component."
- `topic-citation-planner.js:1159-1163` — **§15.1 base mismatch fixed**: "Count and limit must share a base … the false positive this guard used to report."
- `topic-citation-planner.js:1189-1190` — per-path timing + chunk-only candidate telemetry (Stage B/C instrumentation landed).
- `request-strategy.js:396-419` (`buildFillPlan`), `:1011-1028` (`preservedContentKeys`), `:1030-1093` (`mergeMissingGeneratedContent`) — D1/W4 write-bound fixes.
- `reference-postprocess.js:598-724` — `retainDowngradedPriorSources` (BUG-1 restore of prior citations on restyle).

### 1.3 Status of the four named "fix agents"

| Agent | Described fix | Verdict (verbatim) |
|---|---|---|
| `f5607189` | Lower `KOHA_MIN_CITES` 10→6 | "Implemented and committed the approved policy change… `1b7c695e…`" — worked; residual hardcoded 10 in protected `prompts.js`. |
| `44c4af82` | Fix postprocess 10 shortcut | "The shortcut now uses `KOHA_MIN_CITES`… `e1995dd5…`" — worked. |
| `a516cb78` | Fix split-repair vs exclusive guard | "Fix recognises prior fused fragments… `a5eb0a25`… 79/79 topic-citation contract" — worked. |
| `1865a5da` | Fix silent apply refusals + mapper fidelity | "Both defects fixed, committed separately, all regressions verified failing on un-fixed source" — worked. |

### 1.4 Approaches that DID NOT WORK — never repeat

1. **Expand the prompt checklist on each false positive.** "STOPPED prompt tweaking and full retries: self-reported judgment fields and hand-picked diagnostic success are not calibration." (mind `topic-citations-attempts-outcomes-do-not-repeat-2026-11-05`)
2. **Rerun full generation with a different generated plan as the benchmark.** "different generated plans are not controlled performance comparisons"; "Do not treat structured verdict/quote/overlap/returned-candidate count as semantic accuracy."
3. **Increase budgets / add books as the assumed solution.** "DO NOT just increase budget or claim 17calls success." "add books/increase budget as assumed solution" is on the do-not-repeat list. The real budget-related fix was the opposite: lower the campus floor 10→6.
4. **Treat timeouts as absence of catalog sources.** "call timeouts absence of catalog sources" — explicitly forbidden in the same memory.
5. **Candidate-level grading.** Reverted: "no_supported_evidence 19->47".
6. **Extra model keys (`reason_alt` / `reason_short`) tolerated only after the fact.** The fix was tolerance (`9d86d862`), not re-prompting the model; don't assume the model obeys the schema.
7. **`wb/hy4free` as the application's generation model.** "empty content, deterministic fail-fast"; use the configured DeepSeek/Mistral model only; no `ai_config` changes.
8. **Per-cell evidence/coverage panels in the UI.** Removed as noise (`486f1fc8`, `e221e3d2`); backend metadata must stay (apply validation reads it). The surviving UX is the clarification card, not panels.
9. **"Empty = fillable" and "targetKeys = every possible target" heuristics.** Both were the roots of D1 and W4; replaced by `writableFields` / `namedSections` facts.
10. **Editing watched source files during a live job.** "job … LOST when agent edited watched evaluator prompt during generation, restarting user's node --watch" — freeze sources before any run.
11. **Chasing the 38 baseline backend failures.** They are identical on main; explicitly out of scope.
12. **Progressive acquisition / changing the provenance gate as an unmeasured fix.** "Progressive acquisition remains unproven; its recall/wait/fallback tradeoffs are unevaluated"; chunk passage evidence is excluded by design (`topic-citation-planner.js:170-175`), so changing it is a policy decision requiring evidence.

---

## 2. Current architecture map — how a week gets a citation, and every fail-closed exit

### 2.1 Write path (where a week's `references` cell comes from)

1. **Model prompt explicitly leaves it empty.** `backend/src/modules/ai/llm/prompts.js:456`:
   > "For newly generated instructional rows, return an empty string in the weekly references field. The server fills that cell with full citations from topic-level evidence after the instructional content is final. Never draft weekly citations from memory."
   This is the primary reason a freshly generated plan has empty cells before the citation stage.

2. **Entry point:** `generate-chunked.js:940-961` merges chunks then calls `planSectionReferenceCitations(mergedResult, structure, {…})`; the single-call/operations path calls the same finalizer (`reference-postprocess.js:761`, exported `:1737`).

3. **Loop selection:** `reference-postprocess.js:765-781` — only confirmed `learning_plan` loops with both topic and references column roles; `if (planLoops.length === 0) return null;`.

4. **Membership:** `reference-postprocess.js:785` `const sourceMembership = allowsIndependentWeeklySources(structure) ? "weekly" : "bibliography";` — weekly sources need not appear in Section VI.

5. **Planner call:** `reference-postprocess.js:883-925` → `planWeeklyCitations(working[loop.name], columns, { citationScope: "week", … })`; named weeks restrict rows via `writableRowIndices` (`:889-896`).

6. **Cell write:** `topic-citation-planner.js:1154`:
   > `for (const mapping of mappings) planRows[mapping.rowIndex][referencesField] = mapping.renderedCitations.join("\n");`
   A mapping with **zero** rendered citations writes `""` — i.e., an empty cell. That is the direct mechanism of an empty cell.

7. **Row binding:** `reference-postprocess.js:931-959` writes `row.referenceMapping = mapping` and lifts sources; `topic-citation-state.js:12-83` validates bindings at apply (409 on stale/uncited changes).

8. **Merge into saved contents:** `request-strategy.js:1030-1093` — `mergeMissingGeneratedContent` honors `writableFields` (`:1071-1085`) so only the requested columns/rows can change; `reference-postprocess.js:993` `Object.assign(result, working)`.

9. **Final scrub:** `reference-postprocess.js:984` `dropPlaceholderReferenceCells(working, planLoops, currentContents)` turns whole-cell `"N/A"` into `""` (`:740-758`) — deliberate (CARE weeks).

### 2.2 Fail-closed exits (a week's cell can remain/restore empty)

| # | Location | Condition → effect | Class |
|---|---|---|---|
| F1 | `prompts.js:456` | Model writes `""` for new instructional rows → server must supply evidence | by design |
| F2 | `topic-citation-planner.js:1035-1040` | No support + no available/usable candidate → gap `no_supported_evidence` / `no_usable_candidates` → mapping has no citations → cell `""` | by design (evidence) |
| F3 | `topic-citation-planner.js:1035-1040` | `sawUnavailable` → `provider_unavailable`; `budgetExhausted` → `budget_exhausted_call_limit`/`_time_limit`; `componentRetrieval.truncated` → `search_truncated`; `shortlistTruncated` → `shortlist_truncated`; `policyBlocked` → `bibliography_constraint`; `catalogAssisted` no-proposal → `no_proposal` | by design (transport/policy/budget) |
| F4 | `topic-citation-planner.js:967` | `topic.decompositionPending` → `ambiguous_topic`, status `unavailable` | by design |
| F5 | `reference-postprocess.js:973` (mixed bibliography) / `:972` | Weekly citation cannot be rendered in bibliography → 422 | guard rejection |
| F6 | `reference-postprocess.js:1414-1427` | New line not prior and not an eligible selected book → 422 exclusive refusal | guard rejection (identity/scope) |
| F7 | `reference-postprocess.js:1454-1489` | Unresolved identity / duplicate / not in bibliography / repeated or unlisted web → 422 exactness | guard rejection |
| F8 | `reference-postprocess.js:1509` | Assessment scope not stated before academic citations → 422 | guard rejection |
| F9 | `reference-postprocess.js:1644-1692` | `effectiveMatchedCount !== expectedSourceCount` → count/evidence refusal; zero-match now → `unsupported_selection` clarification with original cell restored (`:1670-1690`) | by design (fail-closed) |
| F10 | `reference-postprocess.js:775-847` | Any drift in plan/context/citation cells after assignment → 422 "Regenerate the linked sections" | guard rejection (staleness) |
| F11 | `topic-citation-state.js:20,42,46,50-56` | Apply-time stale/missing binding → 409 | guard rejection (apply) |
| F12 | `prompts.js:518-520`, `reference-postprocess.js:740-758` | CARE week → N/A → `""` | by design (policy) |
| F13 | `request-strategy.js:1071-1085` | Column/row allow-list leaves all non-target cells untouched (D1/W4) | by design (scope) |

**Transport vs generation:** `provider_unavailable`/`budget_exhausted_*`/`no_proposal` are *transport or
orchestration* outcomes; `no_supported_evidence`, `bibliography_constraint`, `no_usable_candidates`
are *generation/evidence* outcomes. The current clone contains only the latter class (§3).

---

## 3. Live census (SELECT-only)

### 3.1 Drafts and learning-plan rows

Query guarded with `SELECT current_database()` → `syllabus_catalog_prod_clone_20261103`.
Cell "empty" = `btrim(regexp_replace(references, '<[^>]*>', '', 'g')) = ''`; literal `N/A`/`NA`
counted separately.

| Draft | Course | Status / archived | LP rows | rows with refs | empty rows | literal N/A |
|---|---|---|---:|---:|---:|---:|
| `cmwhd5bsz0000nysekudhr3ec` (IT 1211, Networking 2) | `cmutw3abm…` | DRAFT / **archived=true** | 10 | **8** | **2** | 0 |
| `cmwox7n08000hlasezq433nj4` (new, 2026-11-20) | `cmu5o0akv…` | DRAFT / active | 1 | 0 | 1 | 0 |

*Note:* the larger fixture set referenced by the memories (imported BSCS/BLIS/ITA-315 drafts,
`cmweqs6rl…`, ~100 proposals) is **not present** in this clone's current `syllabus` table — it has
been reset/rebuilt. All conclusions below are based on what is actually in the clone now plus the
retained transcripts/memories/code.

### 3.2 The two empty cells in the IT 1211 draft, row-by-row

| Row | Week | refs | `_referenceMapping.status` | gap reason | Classification |
|---|---|---|---|---|---|
| 1 | Week 1 (5 hrs: 2 Lec, 3 Lab) — "Course Orientation and Overview of Networking 2 / VMGO re-orientation and CCS objectives / Course requirements, grading system, and classroom policies…" | EMPTY | `unsupported` | `no_supported_evidence` | **(a) by-design no evidence** — administrative/orientation content; Stage-1 Hypothesis A showed these components are institutional, not textbook-supported |
| 5 | Week 10 — "CARE WEEK" | EMPTY | (no mapping) | — | **(a) by-design no evidence / policy** — CARE week exempt (`prompts.js:454-456`, `cd90499f`) |
| 2,3,4,6,7,8,9,10 | Weeks 2-4, 5-8, 9, 11-12, 13-14, 15-16, 17-18, 19 | filled | `complete` | — | populated |

This is **8/10 = 80%** coverage — exactly the real-syllabus benchmark (BSCS 8/10, ITA-315 8/11,
Capstone 8/10; mind `real-syllabus-reference-counts-basis-2026-11-08`).

### 3.3 Proposal / reason-code breakdown (stored `syllabus_ai_update.groups[].metadata`)

15 proposal rows (4 APPLIED, 8 PROPOSED, 3 REJECTED); gap reasons aggregated from all stored
`referenceMapping.gaps`:

| Reason code | Count | Class |
|---|---:|---|
| `no_supported_evidence` | 14 | (a) by-design no evidence |
| `search_truncated` | 1 (legacy, `prop_e40ee2892…`, REJECTED, 2026-11-15) | historical contaminated label; current code splits this into `shortlist_truncated` / path truncation / budget reasons (`topic-citation-planner.js:1039`) |
| `provider_unavailable` | 0 | none currently stored |
| `no_proposal` | 0 | none currently stored |
| `total_limit_exceeded` / `campus_minimum_unmet_or_unresolved` | 0 | none currently stored (base mismatch fixed in current code) |

Representative stored mapping: `prop_9898441592f…` (PROPOSED, 2026-11-20) has
`r0:unsupported[no_supported_evidence] r4:unsupported[no_supported_evidence] r8:unsupported[no_supported_evidence] r10:unsupported[no_supported_evidence]`, all other rows `complete`.

### 3.4 Classification of every empty cell observed

| Class | Count | Evidence |
|---|---:|---|
| (a) by-design no evidence / CARE policy | 3 (2 in IT 1211 + 1 in new draft) | §3.2 table; `prompts.js:456`, `:518-520` |
| (b) provider/model failure | 0 live (historical only) | `provider_unavailable` ×8 on 2026-11-07 (`reason_alt` malformed decisions, since tolerated) |
| (c) guard rejection | 0 stored as empty cells; historical runs ended 422 with **no proposal** and unchanged drafts | `reference-postprocess.js:1414-1489`; agent `96d740cc` "Changed cells: none… draft contents untouched" |
| (d) write/merge bug | 0 remaining (D1, split-fragment `group.changes`, N/A placeholder all fixed) | `request-strategy.js:1071-1085`; `a5eb0a25`; `5db641d6` |
| (e) UI/render bug | 0 remaining for emptiness (panels removed intentionally; clarification card is the surviving UX) | `486f1fc8`, `e41a1d23` |
| (f) unknown | 0 | — |

---

## 4. Verdict

**Mostly by-design (fail-closed), not a bug.** Proof cells/cases:

1. **Week 1 (Orientation) of IT 1211** — empty, `status=unsupported`, `reason=no_supported_evidence`.
   This is institutional content (VMGO, classroom policies, grading system). It is the exact class that
   Stage-1 Hypothesis A identified as context-poor/non-textbook; the assessor correctly found no
   supporting evidence edge. The pipeline *must* leave it empty rather than fabricate.
2. **Week 10 "CARE WEEK" of IT 1211** — empty, no mapping at all. CARE rows are intentionally bare by
   `prompts.js:518-520` and commit `cd90499f`; filling them would violate the real-template contract.
3. **Week 4 "Basic Device Operations and Cisco Configuration"** (historical, strongest-evidence empty
   row) — still refused: "0 complete, 0 partial, 1 without support, 1 uncovered component(s)…
   `total_limit_exceeded`" (agent `96d740cc`). The parent later confirmed the same class for
   F2-BSCS/F2-BLIS: "the assessor genuinely found no topic-support evidence for the selected books…
   DESIGNED fail-closed behavior, NOT a defect."
4. **The 8/10 live coverage rate matches real syllabi** (8/10 BSCS, 8/11 ITA-315) — emptiness at this
   rate is normal, not a regression.
5. No storage contains an unclassified `provider_unavailable`/`no_proposal` empty cell; the one
   `search_truncated` is a rejected historical artifact whose taxonomy is fixed in current source.

**What is NOT a bug:** an empty cell that is a *refusal outcome*. The current code deliberately keeps
the original cell (`reference-postprocess.js:1674-1679`) and raises a structured
`unsupported_selection` question so the instructor can exclude / move / include-anyway.
**What WOULD be a bug (not observed now):** a cell emptied by a write path without a corresponding
gap/binding, or a populated cell lost to a merge — the historical D1/split/N-A bugs. None reproduce
in the current clone.

---

## 5. Better solution plan (design only, ranked)

All options are **design proposals**; none were implemented in this review. "Already tried" status is
explicit.

| Rank | Option | Effort | Risk | Already tried? | Design / why |
|---|---|---|---|---|---|
| 1 | **Per-cell reason surfacing via the surviving clarification card** (show `gap.reason` text + row/week in the `unsupported_selection` card; keep backend `referenceMapping` for apply) | S (≈1 file, ~20 lines + tests) | Low | **Partly**: §49/§50 card exists; the *old* per-cell panels were **removed as noise** (`486f1fc8`). Do **not** re-add panels. | Extend the existing card copy only. Gives the instructor the exact "why" (no_supported_evidence vs provider_unavailable vs budget) without re-introducing removed UI. Honest, no evidence weakening. |
| 2 | **Smallest high-confidence diagnostic first** (read-only per-cell evidence census): for each empty cell, emit week/topic classification, stored gap reason, and offline catalog candidate counts with evidence bases | XS | None | Not tried as a targeted diagnostic (only broad benchmarks) | Resolves class (a) vs (b)/(c) conclusively before any code change; see §6. |
| 3 | **Core-text reuse as an opt-in clarification action** — when a week has no evidence, propose reusing an already-verified source cited in a neighbouring week, but **run it through the same assessor** with the week's topic evidence before insertion | M | Medium (semantic false-support risk; strict quote/identity gates must stay) | **Not tried** (include_anyway bypasses evidence; cross-week reuse exists but only when the same book independently wins). Real syllabi reuse core texts heavily (16/16 run; Capstone 4 distinct across 8/10 rows), so this is evidence-based. | Keep it opt-in via the card; never auto-fill. Test that F2-BLIS-style zero-evidence cases still fail. |
| 4 | **Evidence-recall improvement for orientation/general rows** — broaden candidate pool for non-textbook rows with explicit institutional-evidence contract (uploaded guide/authorised web), not book catalog | L | High (needs policy + fixed-input synthetic benchmark; chunk passage evidence is excluded by design `topic-citation-planner.js:170-175`) | **Tried indirectly and failed**: candidate-level grading reverted (19→47); progressive acquisition unproven; retrieval changes were gated behind Stage-C benchmark. | Only after option 2 produces a recall audit. Do not change budgets or the provenance gate. |
| 5 | **Quota/policy tuning** | XS | Low, but weakens evidence-first | **Tried**: KOHA_MIN_CITES 10→6 worked; further lowering / auto-include is the deferred `include_anyway` decision (§29 precedent against "selected ⇒ evidence-trusted"). | Only as opt-in (already shipped as `a598804f`). Do not make automatic. |
| 6 | **Fix a specific write path** | S | Low | **All historical write bugs already fixed** (D1 `writableFields`, split-fragment `group.changes`, N/A scrub, canonical storage). | Only pursue if §6 diagnostic finds a cell with no gap/binding — none exist now. |

**Explicitly rejected options (do not propose again):** prompt-checklist expansion; full-generation
re-runs as benchmarks; budget increases; treating timeouts as empty catalog; candidate-level grading;
per-cell evidence panels in the UI; swapping the generation model; changing `ai_config`, migrations,
or the provenance gate without a fixed-input benchmark.

---

## 6. Recommended next step + proving test matrix

### 6.1 Recommended next step (smallest, highest confidence)

**Run a read-only, fixed-input per-cell evidence census on the clone** (SELECT-only; no generation,
no apply, no config change). For each empty `references` cell, print:
`week text | row topic classification (care/instructional/assessment) | _referenceMapping.status |
gap.reason(s) | count of catalog candidates with retained chunks/evidence for that component`.
This conclusively separates class (a) from (b)/(c) and gives the baseline needed before any
policy change. It uses only the data already in the clone (§3) and the offline replay design already
described in the Stage-2 plan ("fixed-input synthetic retrieval benchmark", explicitly **not** a
reconstruction of a historical query sequence). **No generation replay is required** for this step;
if one is later deemed strictly necessary, use a TEST fixture only, proposal-only observation, no
apply, and say so.

### 6.2 Test matrix (proves the diagnosis without repeating failed approaches)

Use the two clone drafts as fixtures; stub the assessor at the existing `callModel` seam with
fixed responses (the test-only adapter design from Stage 2: responses pass through the normal parser
and validators; no provider, no budget change, no `ai_config` change).

| Case | Fixture row | Input | Expected terminal state | Expected cell | What it proves |
|---|---|---|---|---|---|
| T1 CARE week | IT1211 row 5 "Week 10" | add selected book to CARE week | no citation planned / clarification or no-op | `""` (stays empty) | by-design policy, not a bug |
| T2 Orientation/no-evidence | IT1211 row 1 | add selected book, assessor returns unsupported | `unsupported_selection` card with reason text | original cell restored | class (a), fail-closed |
| T3 Instructional + evidence | IT1211 row 2-4 (already `complete`) | restyle / already-satisfied | `ALREADY_SATISFIED` outcome or 1 valid insert | unchanged or 1 selected citation | §63 outcome works; no false failure |
| T4 Provider failure simulation | any instructional row | stub returns malformed/abort | gap `provider_unavailable` / `budget_exhausted_*`; **no cell write** | original cell | transport vs generation separation; F3 taxonomy |
| T5 Guard rejection | populated week | emit unselected book with exclusive ON | 422 with exact refusal text | byte-identical draft | F6/F7 guards still work |
| T6 Partial fulfillment | 2 selected books, 1 supported | mixed assessor verdicts | partial proposal + structured follow-up | only supported citation | `a3d8ab26` path intact |
| T7 include_anyway opt-in | T2 fixture, choose "include anyway" | override answer | new citation written only for chosen book | 1 selected citation | opt-in policy, not automatic |
| T8 Scope/merge | imported empty-ref draft shape | reference-add prompt | `fillFieldKeys` contains only `references`; non-reference cells byte-identical | no out-of-scope writes | D1 fix still holds |
| T9 Post-scope apply | any proposal with binding | accept after unrelated edit | 409/410 surfaced in UI, pending cleared | no partial apply | A-list fixes intact |

**Gates:** do not modify the 38 baseline failing tests; do not change `ai_config`, budgets, prompts,
Koha sync, or migrations; keep all proposals PROPOSED (no apply). Pass criteria: every empty cell in
the clone maps to exactly one row in §3.4 with a reason-code witness, and no T-case produces an
unexplained empty cell.

---

## 7. Sources consulted (all read-only)

- zcode SQLite `~/.zcode/cli/db/db.sqlite` (session `sess_9724e123…`; 3,833 messages / 37,942 text parts) and rollout JSONL; agent `output.txt` reports for `f560…`, `44c4…`, `a516…`, `1865…`, `070b…`, `4617…`, `96d7…`.
- Mind memories (space `projects/syllabus-system`) listed in the brief plus `topic-citations-attempts-outcomes-do-not-repeat-2026-11-05`, `instructor-book-selection-session6/7`, `book-selection-a-list-closed-2026-11-16`, `book-selection-workflow-coverage-2026-11-15`, `untested-scenarios-live-run-section36-2026-11-17`.
- Current source file:lines cited in §1.2, §2, §5.
- Live DB SELECTs: `syllabus`, `syllabus_ai_update.groups[].metadata` (gap reasons), `courses`, guarded with `current_database()`.
- Repo plan docs (`AI_REFERENCE_PIPELINE_FIX_PLAN.md`, `REFERENCE_FORMATTING_PLAN.md`, `PLAN_GAP_MATRIX.md`, `SAM_TOOL_DRIVEN_AI_PLAN.md`, `AI_ROUTING_ARCHITECTURE_AND_PLAN.md`) for historical intent only.
