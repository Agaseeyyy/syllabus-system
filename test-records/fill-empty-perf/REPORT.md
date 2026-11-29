# §132 — Why “Fill empty cells” takes ~155 s and why citations still look missing (read-only diagnosis)

**Mode: READ-ONLY.** No source/config/`ai_config`/schema/template change; no backend restart; no applies; no writes to any user draft. **0 controlled generation runs** (DB + proposal metadata + existing artifacts were sufficient; the ≤2 clone budget was not used). Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`, HEAD `e6b83573` (`Agaseeyyy/main` = feature, verified in both worktrees after `git fetch Agaseeyyy`). DB `syllabus_catalog_prod_clone_20261103`. Backend `:5000` PID **631761** left running. Scratch dumps: `/tmp/opencode/fill-empty-perf/`.

---

## 0. Identified runs (deterministic, not guessed)

The instruction is **byte-generated** by `frontend/src/modules/syllabus/utils/copilot-warnings.ts:46-51,216` from template labels. For template `cmw3bfkv70003d7seat5iemp1` the labels are `Course Outcomes`, `Learning Plan`, `IX. COURSE ASSESSMENT MEASURES`, `Continuous Quality Improvement Measures` → `describeSectionList` emits exactly `Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section`. This pins the owner's verbatim string to the 4-key `empty_fields` action.

| Role | Draft (clone) | Proposal | Job / request | Time (UTC/PHT) | Groups |
|---|---|---|---|---|---|
| **Observed §108 fill-empty run (~155 s)** | `cmwvyts630001gxse9gqwv27z` (created 10:13:12Z, 12-row LP) | **`prop_f5c71217599baed6ee58b53b`** — **PROPOSED** | request `ff210991-2f09-4430-ab13-3fbb7bd8ef25` | created **10:16:49.427Z / 18:16:49 PHT**; base state last applied 10:14:11.432Z → ≈**155 s** elapsed | 4: `course_assessment_measures` (7,603 chars), `continuous_quality_improvement_measures` (1,162), `course_outcomes` (7 rows), `learning_plan` (12 rows; `authorization.mode=section_rows`, `references` authorized) |
| Preceding applied schedule-fit | same draft | `prop_746c4595e2174d79e9a97325` — APPLIED | `2d70dd05-…` | 10:13:50.818Z | 2 (`scheduleBundle`, `scheduleFit`) |
| **Full/auto comparison candidates** (empty draft `cmwvz3p2n0002gxsea1ptvodo`, created 10:20:55.344Z, 1 blank LP row, still empty) | — | `prop_1e59ec728b39207b5808ad4a` — PROPOSED | `d302c7d6-…` | 10:23:54.269Z | 9 (all sections) |
| | — | `prop_a5dee28605fe6902054c1e5a` — PROPOSED | `13769dc3-…` | 10:28:49.003Z | 9 |
| | — | `prop_4f2ff17967c34a586c7d612b` — PROPOSED | `b7caa313-…` | 10:30:41.557Z | 9 |

The three 9-group proposals are the only full/Auto-shaped runs on an empty syllabus tonight; their mode is **inferred** from 9-group scope + empty draft (the table stores no `mode`/`instruction`). Structural reference for the 100–110 s figure: `test-records/fullmode-history/evidence/RESULTS-PHASE1.md` — full/Auto blank on an empty draft `E1` 78.9 s, `E4` 128.9 s, `E5` 93.8 s. **No URL is needed**; the draft is not ambiguous.

**Critical log caveat:** `/tmp/opencode/backend-main.log` is *stale* (last write 18:03:28, 59 lines, only oracle-smoke field-lock traffic). The live backend PID 631761 has `/proc/631761/fd/{1,2}` → **sockets**, so no per-phase lines were persisted for tonight's runs. Exact-run phase timing below is reconstructed from proposal metadata (`weekGapDiscovery`, `searchStats`, `relaxedSecondPass`, `assumeContext`) plus verbatim lines from *structurally identical* runs (§118 W1–W3, auto-mode-fix L3/L5). Job IDs for tonight's runs are **not recoverable** (jobStore is an in-process `Map`, no persistence/list endpoint).

---

## 1. Task A — phase timing (fill vs full)

### 1.1 Fill-empty run — `prop_f5c712…` (4 groups, ≈155 s wall)

| Phase | Evidence / number | Time |
|---|---|---|
| Request classify + scope | `strategy:"regenerate_sections"`, `fillMissingRequested:true`, `includeKeys:[4 keys]` (2-key analogue verbatim below); `preservesGeneratedContent=true` ⇒ single-call path | not persisted (<1 s) |
| Section generation — 4 sequential group passes | CAM 7,603 chars, CQI 1,162 chars, CO 7 rows, LP 12 rows; **no `[ai/generate-chunked]` lines** on this route (`ai.service.js:1606-1617` gates chunking off when `fillMissingRequested`) | ≈95 s residual (155 − 60.1), not individually timed |
| Citation discovery — legacy sweep | `searchStats.pathMetrics.totalMs=18626` (cumulative path time: chunks 18,103 / vector 12,849 / contents 13,825 / subjects 7,619 / title 6,320 / description 3,924), `discoveryWallMs=5381`, `requests=7`, `candidates=44`, `evidencePairs=70`, `campusQueries=4`, `backupQueries=3`, `retainedCandidates=8`, `sharedCandidates=7` | 5.4 s wall / 18.6 s cumulative |
| Citation planning — §114 week-gap | `weekGapDiscovery: enabled=true, weeksAttempted=10, candidatesAdded=49, elapsedMs=60071, timeouts=0, skippedReason=null`; `weekGapCandidates=49, weekGapComponents=12` | **60,071 ms — the full 60 s cap was consumed** |
| §113 relaxed / §118 fan-out | `relaxedSecondPass=null` — **did not fire** on this run despite a `shortlist_truncated` week | 0 |
| Judge rounds | Count not persisted in the proposal. Week-gap ≤10 batched weeks; sweep components 12; §114 budget ≤27/32 calls + 4-min hard cap; `skippedReason:null` ⇒ not exhausted. Comparable LP fill runs: **24/32 (66 s), 23/32 (59 s), 21/32 (60 s)** (§118 W1–W3) | ≤32 calls; not exhausted |
| Review/diff + proposal assembly | 4 groups; `groups` JSON 200,955 bytes; only LP carries `referenceMapping` (10 entries); CARE rows excluded. No timer persisted | included in residual ≈95 s |

### 1.2 Full/auto on empty draft — 9 groups (owner ~100–110 s)

| Phase | Evidence / number | Time |
|---|---|---|
| Request classify + scope | `strategy:"regenerate_full", coverage:"whole", includeKeys:null, fillMissingRequested:false` → `wholeFullGeneration=true` → `generateFullChunked` | not persisted |
| Section generation — chunked waves | `[ai/generate-chunked] chunk outcomes (3 keys, cap 10000tok) done in 4.3s / 5.2s`; `chunk learning_plan (1 keys) done in 3.3s (0 lookups)` and `42.1s (6 lookups)`; `chunk assessment (3 keys) done in 6.1s / 6.5s`. 9 groups assembled; no per-section LLM pass outside waves | 3.3–6.5 s per non-LP chunk; LP 3.3–42.1 s |
| Citation planning — assisted `phases=[]` | week-gap `elapsedMs` **26,102 / 19,296 / 8,170** ms across the three 9-group proposals (`weeksAttempted` 3 / 3 / 1; candidates 15 / 15 / 5; timeouts 0) | 8.2–26.1 s |
| §113 relaxed | Run 2 only: `elapsedMs=22527, weeksAttempted=2, candidatesAdded=10, skippedReason="total_budget_exhausted"`; runs 1 and 3 none | 0–22.5 s |
| Legacy sweep | **Not used** (`catalogAssisted` on `phases=[]`); `weekGapCandidates=14/24/5` only | 0 |
| Judge rounds | Comparable §118 W1–W3: 24/32, 23/32, 21/32; tonight's run 2 hit `total_budget_exhausted` only after its third relaxed week | ≤32 calls |
| Review/diff + proposal assembly | 9 groups; `groups` JSON 146–165 KB | residual |

### 1.3 Verbatim lines used (all quoted from existing artifacts)

Fill/segment route (2-key analogue; exact 4-key line not logged) — `/tmp/opencode/assume-backend.log:9`:
```
[ai.service] plan scope {"strategy":"regenerate_sections","coverage":"selection","referenceAction":"none","preserveExplicit":true,"fillMissingRequested":true,"includeKeys":["course_outcomes","learning_plan"],"regenerateKeys":[],"fillMissingKeys":["course_outcomes","learning_plan"],"fillFieldKeys":{},"scopeKeys":[],"requestedConcepts":[],"sdgRequest":false}
[llm-client] ttfb=762ms
[ai.service] grade formula: no unlocked host key in scope — skipping formula placement
[llm-client] ttfb=624ms
```
Full/Auto route — `test-records/auto-mode-fix/backend-server.log:62,72,93,130,134`:
```
[ai.service] plan scope {"strategy":"regenerate_full","coverage":"whole","referenceAction":"none","preserveExplicit":false,"fillMissingRequested":false,"includeKeys":null,"fillFieldKeys":{},"scopeKeys":[]}
[ai/generate-chunked] chunk outcomes (3 keys, cap 10000tok) done in 4.3s, book lookups used: 0, tokens in/out: 49210→1452
[ai/generate-chunked] chunk learning_plan (1 keys, cap 10000tok) done in 27.5s, book lookups used: 6, tokens in/out: 100500→6076
[ai/generate-chunked] chunk learning_plan (1 keys, cap 10000tok) done in 3.5s, book lookups used: 0, tokens in/out: 54271→683
[ai/generate-chunked] chunk assessment (3 keys, cap 10000tok) done in 6.5s, book lookups used: 0, tokens in/out: 59918→2517
```
Citation phases (§118 W1 `W1-summary.json`, verbatim):
```
Week-gap targeted discovery (§66, bounded): 10 still-empty week(s) searched, 50 top-ranked candidate(s) replayed through the existing reviewer in 51395ms; 0 timeout(s). No prompt, policy or grading rule changed.
Adaptive relaxed second pass (§113): 3 still-empty week(s) given one deeper/lower-floor discovery, 10 additional judgeable candidate(s) replayed through the same reviewer in 20010ms.
Discovery batches: 1987ms wall time; assessment model calls: 48172ms cumulative request time, peak 1 in flight.
Component-level citation planning: 9 complete, 0 partial, 0 without support, 1 uncovered component(s). … Assessment calls: 24/32; elapsed 66s/240s.
```
Exact observed run's week-gap event is not in any log, but its metadata records the same phase with a **60,071 ms** elapsed and **0 timeouts**.

### 1.4 Routing-layer quote

From `test-records/legacy-sweep-check/REPORT.md:59` (verified against `generate-chunked.js:94,173,180,217,952`, `reference-postprocess.js:1091-1097,1153-1159`, `topic-citation-planner.js:438,948,1430-1431`, `ai.service.js:1606-1617,1839-1858`):

> **Key deterministic fact:** `includeKeys` ⇒ `coordinateSchedule = false` ⇒ `catalogAssisted = false`. A segment/section run can never enter the assisted layer, regardless of `withBookLookup`.

§114 gate table (`citation-unify/REPORT.md:18`): the §108 fill card with non-empty prose + `includeKeys` changed from **No / Yes(truncated) / No** to **Yes / Yes / Yes** (WG/SW/RX) via `fillMissingSegment` + `unifiedRescue`. Budget constants at HEAD: `UNIFIED_RESCUE_MAX_WEEKS=19`, `UNIFIED_RESCUE_DISCOVERY_BUDGET_MS=60000`, `CITATION_UNIFIED_CHAIN` default-on, `WEEK_GAP_MAX_WEEKS` default 3, `RELAXED_SECOND_PASS_MAX_WEEKS=8`, `RELAXED_SECOND_PASS_TOTAL_BUDGET_MS=20000`, `RELAXED_COMPOUND_MAX_UNITS=5`, `MAX_SOURCES_PER_WEEK=3`. Locally `CITATION_ASSUME_CONTEXT=true` and `EVIDENCE_ORACLE_ENABLED=true` in both `.env` files, but no oracle-tagged source or oracle event appears in any of the five proposals (§131 measured 0 natural-rate contributions).

### 1.5 Hypothesis discrimination

| Hypothesis | Verdict | Numbers |
|---|---|---|
| **(a) Fill sequential per-section vs full chunked/parallel** | **CONFIRMED — primary** | Fill: 4 groups, single-call route (`preservesGeneratedContent=true` disables `wholeFullGeneration`/`coordinatedGeneration`), residual ≈95 s after the 60 s citation phase. Full: `generate-chunked` waves of 3.3–6.5 s (one 42.1 s LP wave with 6 lookups) across 9 groups. |
| **(b) Fill LP §114 week-gap 60 s cap + relaxed/fan-out; full uses other budgets** | **CONFIRMED — largest single measurable delta** | Fill week-gap **60,071 ms = 100 % of the 60 s cap**, 10 weeks / 49 candidates / 0 timeouts. Full runs: **26,102 / 19,296 / 8,170 ms** → gap **34–52 s**. Fill relaxed = 0; §118 fan-out adds discovery calls but **zero judge calls** (one batch/week). |
| **(c) `includeKeys` → legacy sweep, more judge rounds** | **PARTIAL — real but not dominant** | Fill `searchStats`: 70 evidence pairs, 4 campus + 3 backup queries, 8 retained/1 supported, 7 shared/0 supported; judge allowance shared 32/4 min. Assisted run has `phases=[]` (no sweep). Changes *which* candidates are judged, not the 60 s wall. |
| **(d) Repeated runs redo refused weeks (no memoization)** | **NOT PROVEN / partly refuted** | No memoization exists (`jobStore` in-process Map), but refusals **rotate**: full-1 rows 7–10, full-2 rows 11–12, full-3 rows 0/4/8/9. Same weeks are *not* deterministically re-refused. |
| **(e) Review/diff or proposal assembly dominates** | **NOT SUPPORTED** | No dedicated timers; fill residual ≈95 s is consistent with generating CAM (7.6 k chars) + CQI (1.2 k) + CO (7 rows) + LP (12 rows). No review/diff timer in any artifact. |
| **(f) Retries / queueing / streaming backpressure** | **NO EVIDENCE** | `timeouts:0`, `skippedReason:null` on the fill run; no retry lines. `provider_unavailable` on 4 weeks of full-3 only — provider-side, not in the fill run. |

**Conclusion:** ~155 s ≈ **60 s week-gap cap (fully consumed)** + **≈95 s sequential 4-section generation/review/assembly through the non-assisted single-call path**; the 100–110 s full/Auto comparison avoids both because it is chunked and its week-gap stays at 8–26 s.

---

## 2. Task B — missing citations after several attempts

### 2.1 Owner's draft `cmwvyts630001…` — fill proposal `prop_f5c712…` (12 LP rows)

| Row | Week | Status | Reason | Sources | Note |
|---:|---|---|---|---:|---|
| 0 | Week 1 | `unavailable` | `shortlist_truncated` | 0 | Week-gap judged **4/4 `unsupported`**; label is capacity, verdict was honest refusal |
| 1 | Week 2 – 3 | `complete` | — | 1 | |
| 2 | Week 4 | `complete` | — | 3 | also 2 `assumeContext` entries |
| 3 | Week 5 – 6 | `complete` | — | 1 | |
| 4 | Week 7 – 8 | `complete` | — | 1 | also 1 `assumeContext` entry |
| 5 | Week 9 | — | — | 0 | **CARE — no citations expected** |
| 6 | Week 10 - 11 | `complete` | — | 2 | |
| 7 | Week 12 | `complete` | — | 1 | |
| 8 | Week 13 – 14 | `complete` | — | 3 | cap `MAX_SOURCES_PER_WEEK=3` |
| 9 | Week 15 – 16 | `complete` | — | 3 | cap |
| 10 | Weeks 17 – 18 | `complete` | — | 2 | |
| 11 | Week 19 | — | — | 0 | **CARE — no citations expected** |

Week-gap judged refusals (verbatim from `weekGapDiscovery.weeks[]`):
- Week 1: *“no course orientation, institutional VMG/VMGO, grading policies, or pre-assessment treatment.”* (React app architecture); *“no institutional vision/mission/goals, course requirements, grading system, or pre-assessment.”* (Software for computer networks and web servers); *“no course orientation, VMG/VMGO, grading policies, or pre-assessment content.”* (Building Better Interfaces for Remote Autonomous Systems); *“no institutional VMG/VMGO, course overview/requirements, grading system, or pre-assessment treatment.”* (Teachers as AI Developers).
- Week 2 – 3: 5/5 `unsupported` — *“no Node.js fundamentals, event loop, npm, or CommonJS modules … only broad web-programming field adjacency.”*
- Week 4: 5/5 `unsupported` — *“no Express.js, server creation, HTTP request/response handling, or routing … only broad web-programming field adjacency.”*

### 2.2 Recent full/Auto proposals on empty draft `cmwvz3p2n…` (13 LP rows)

| Run | Complete weeks | Empty non-CARE weeks | Reason | Sources |
|---|---|---|---|---:|
| `prop_1e59ec…` (18:23:54) | 8 | Weeks 11-12, 13-14, 15-16, Week 17 | `no_supported_evidence` | 0 each |
| `prop_a5dee…` (18:28:49) | 11 | Weeks 16-17, Week 18 | `no_supported_evidence` | 0 each |
| `prop_4f2ff…` (18:30:41) | 8 | Week 1, Week 8, Weeks 13-14, Weeks 15-16 | `provider_unavailable` | 0 each |

Week 10 and Week 19 carry `CARE WEEK` in every generated plan and have **no mapping entry** — expected-empty. The refused set **rotates** across runs (not deterministic), but every run left ≥2 non-CARE weeks empty.

### 2.3 Four honest categories

1. **No citations expected:** `course_assessment_measures` and `continuous_quality_improvement_measures` are scalar `section_text` groups — they have `citationRequest` metadata but **no `referenceMapping` at all**; they are not citation targets. CARE weeks (fill: Week 9/Week 19; full runs: Week 10/Week 19) are deliberately excluded. If the owner counts these as “missing citations”, that is a category error, not a defect.
2. **Honest refusals:** fill Week 1 (4/4 judged, reasons quoted above) and full-1 / full-2 `no_supported_evidence` weeks. Judge verdicts are nondeterministic; no specific title is guaranteed.
3. **Defects / observability gaps:**
   - Fill Week 1's terminal reason is `shortlist_truncated` even though 4 candidates were staged and judged — the §114 caveat C3 label mismatch; the verdict is only visible in `weekGapDiscovery`.
   - `relaxedSecondPass=null` on the fill run despite a `shortlist_truncated` week — a possible §113/§118 rescue non-firing; no job events survive to prove why (flag-gated; default-on at HEAD).
   - Full-3's four `provider_unavailable` weeks are provider/transport failures, not evidence refusals.
   - `assumeContext` is ON (`CITATION_ASSUME_CONTEXT=true`) and did fire on the fill run — 4 entries, `weeksAttempted:3`, `candidatesAccepted:4` — but they backfilled only **Week 4** (`express`, `routing`, `http` term matches) and **Week 7 – 8** (`templating`); **Week 1 got nothing** because no record term matched its course-orientation topic. Assume-context is a term-match backfill, not an evidence-verified rescue.
   - Pre-§114 shape (`refill-refs-diagnosis/REPORT.md`): 9/10 rows `search_truncated`, 0 sources — that specific defect is **gone** in the current proposal.
4. **Staleness (the most likely reason the draft “still has no citations”):** **all four citation-bearing proposals are `PROPOSED` and none was applied.** Draft `cmwvyts630001…` `updatedAt` is still `10:14:11.432Z` — before the 18:16:49 fill run. The only applied proposal was the 2-group schedule-fit at 10:13:50.818Z. The draft therefore still shows the old state; repeated runs do not change the saved cells until a group is accepted.

---

## 3. Task C — ranked recommendations (no implementation)

| Rank | Option | Expected saving | Effort / risk / blast radius |
|---:|---|---|---|
| 1 | **Honest “PROPOSED / not applied” surfacing** (per-section accept state, “citations are in the review, not yet in the draft”) | 0 s, but removes the dominant false “still no citations” report | Low / low — UI + copy only |
| 2 | **Memoize week-gap discoveries and refusal reasons per draft/week/topic hash + catalog version** | Up to **60 s** on repeat runs of the same draft (fill week-gap 60,071 ms) | Moderate / medium — new cache layer; invalidation on topic/book changes; must not suppress new evidence |
| 3 | **Cap/adapt week-gap wall for multi-section fill** (e.g. 20–30 s when `includeKeys.length>1`, or scale from the LP-only 3-week baseline) | **30–40 s** (60 s → 20–26 s) | Low / medium — env-gated constant; coverage trade-off (fewer weeks discovered); keep `WEEK_GAP_MAX_WEEKS=0` kill switch |
| 4 | **Parallelize independent fill sections** (CAM/CQI/CO don't depend on LP citations) | **20–40 s** of the ≈95 s residual | Moderate / medium — review/diff ordering and proposal assembly must stay deterministic |
| 5 | **Route fill-empty's LP through the assisted coordinated chunk while keeping segment semantics for the other 3 sections** | Removes the legacy sweep (70 evidence pairs, 4 campus + 3 backup queries) and its judge rounds; uncertain wall saving | High / high — touches §114/§120 reject-accept cascade; needs full regression |
| 6 | **UI per-section progress + timing and honest “no citations expected” copy for scalar/CARE weeks** | 0 s; makes 155 s explainable and prevents misreporting | Low / low — display only |

---

## 4. Caveats

- Exact-run per-section times and judge-call count are **inferred**, not verbatim: live backend stdout is socket-bound and `backend-main.log` is stale. The 155 s is derived from base-state 10:14:11.432Z → proposal 10:16:49.427Z, consistent with the owner's UI figure.
- Full/Auto mode for the three 9-group proposals is inferred from scope + empty draft; no mode/instruction is persisted in `syllabus_ai_update`.
- Week numbering differs between generated plans (12 vs 13 rows), so “same weeks refused every run” is answered on row/topic overlap, not identical labels.
- Judge verdicts are nondeterministic; 0/2 controlled clone runs were used because DB and artifact evidence were sufficient.
- No code, config, `ai_config`, schema, template or user-draft write; no applies; no restart; `:5000` PID 631761 untouched. Off-limits drafts were never submitted or modified.
