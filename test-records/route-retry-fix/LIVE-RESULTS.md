# §80 live verification — route + retry fixes (2026-11-22)

TEST FIXTURES ONLY. Clone `cmwr92abv00017useulr8rafz`, DB
`syllabus_catalog_prod_clone_20261103`, backend :5000 (fresh `node server.js`
loaded with the patched code, pid 529643), frontend :3000. Repo code HEAD at
the time of the run is the §80 working tree on top of `66e4da2c`. No applies,
no source/config/template/`ai_config`/migration changes, no user-draft writes.
Auth refreshed with the QA dev account before every submit and poll loop.

**Budget:** 8 submissions total (R1–R6 plus one extra M7 retry R5b after a
provider transport failure in R5's *value-generation* phase). No submit-time
transport retries were used. Gaps between submissions were 5–8 s; sequential.

## Fixture safety

- Clone before: `updatedAt 2026-11-22T03:00:54.859Z`, DRAFT, unarchived, 29 content keys.
- Clone after (all runs): **identical** `updatedAt`, DRAFT, unarchived, 29 keys.
- Every job/proposal artifact is on disk (`<run>-payload/submit/poll/job/proposal/meta.json`).
- All six successful proposals are `PROPOSED`; no apply endpoint was called
  (no `-apply` artifact exists). R5 failed before a proposal was created.

## Runs

| Run | Path | Job | Proposal | Duration | Terminal | Route / op | Ops | Notes |
|---|---|---|---|---:|---|---|---:|---|
| R1 | M8 regenerate | `ed3bab486a9f78d55344187f` | `prop_20bd80c1aa0e2f9d2d623bf6` | 106,445 ms | done | `learning_plan:REGENERATE` | 0 | exact instruction; 0 `operation_ready` events; no 44-op REFINE. Slow tail is citation-assessment/judge work, not routing. |
| R2 | M8 regenerate | `cf7e9fa16e7746b89e57ada9` | `prop_d80791183780464822b626cf` | 36,176 ms | done | `learning_plan:REGENERATE` | 0 | exact instruction; no ops. |
| R3 | M8 regenerate | `9a6565abed6cf14ea8bd3674` | `prop_ec806faea89d4bc8d6fddc44` | 35,955 ms | done | `learning_plan:REGENERATE` | 0 | exact instruction; no ops. |
| R4 | M7 tone | `d58f9d30b0ab273cf43fb2c1` | `prop_4e3cb0ffd67d76cabd9c72b3` | 43,772 ms | done | `course_outcomes:REFINE` | 18 | `operation_ready: 18 operation(s) validated in Course Outcomes.` No `INVALID_PLAN`, no planner timeout. |
| R5 | M7 tone | `3a67afc2a05fa10528ecab05` | — | 55,937 ms | failed | — | 0 | `INVALID_GENERATION` from **value generation**, not planning: `No output generated … (provider: Cannot connect to API: other side closed)` after `authorized` + one `repair` event. Planner phase had already succeeded. Distinct from the §80 planner path; under the 60 s phase cap. |
| R5b | M7 tone (retry) | `eb30d1b8e40833ad14c18fa4` | `prop_7cfd1371694c37942224e135` | 28,564 ms | done | `course_outcomes:REFINE` | 18 | fresh `requestId`; valid proposal; no `INVALID_PLAN`. |
| R6 | regression | `b204cf25492e889e39f6f599` | `prop_04d6081f250329985a4be35d` | 16,123 ms | done | `learning_plan:REFINE` | 1 | exact bounded Week 6–7 instruction + selected Case Studies book. `operation_ready: 1 operation(s)`, 2 evidence pairs, honest evidence-gate refusal (`requested_addition_count_unmet`) — same behavior as prior M4 evidence-gate variance; route unchanged. |

## Verdicts

- **R1–R3 M8 (3/3):** the exact instruction `Regenerate the Learning Plan.`
  always produced a single `learning_plan:REGENERATE` group with **0 bounded
  operations** and no `citation_plan`-less 44-op REFINE outlier. The prior
  W1-r1 / W2-r3 route outlier did not recur in 3 fresh submissions.
- **R4/R5b M7 (2 valid):** the exact tone instruction produced valid 18-op
  proposals in 43.8 s and 28.6 s. No `INVALID_PLAN` occurred in this batch, so
  the live cap path was exercised by unit tests (hung planner/reviewer →
  `INVALID_PLAN`, `planner_timeout`, §78 prompt) rather than by a live failure.
  R5's failure was a provider transport drop in value generation after the
  planner completed — a different loop (`MAX_REPAIR_ATTEMPTS` in
  `update-run.js`), and it still returned in 55.9 s, not 60–168 s.
- **R6 regression:** bounded Week 6–7 citation edit stayed `learning_plan:REFINE`
  with one operation; no route or scope change. The selected book was honestly
  refused by the evidence gate (judge variance), consistent with prior runs.

## Caveats

- Single shared LLM endpoint; per-run latency (especially R1's 106 s) is
  dominated by citation assessment and provider variance, not by routing.
- Judge verdicts are model-dependent; R6's citation refusal is not a fabricated
  citation and matches prior M4-r2/r3 behavior.
- M5 remains a prompt-only clarification; no new UI card was introduced.
- No browser capture in this batch; job/proposal JSON and meta files are the
  inspectable evidence.
