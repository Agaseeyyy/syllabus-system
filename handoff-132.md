# Handoff §132 — fill-empty latency & missing-citation diagnosis (READ-ONLY)

**Full report:** `test-records/fill-empty-perf/REPORT.md`. No code/config/`ai_config`/schema/template/draft change; no applies; no backend restart; **0 controlled generation runs** (0/2 budget used); DB `syllabus_catalog_prod_clone_20261103`.

## What was identified

- Owner's verbatim §108 instruction is generated from template labels `Course Outcomes`, `Learning Plan`, `IX. COURSE ASSESSMENT MEASURES`, `Continuous Quality Improvement Measures` (`copilot-warnings.ts:46-51,216`; template `cmw3bfkv70003d7seat5iemp1`), so the run pins to draft `cmwvyts630001gxse9gqwv27z` / proposal **`prop_f5c71217599baed6ee58b53b`** (4 groups, PROPOSED, created 2026-11-25 10:16:49.427Z ≈ 18:16:49 PHT, ≈155 s from the 10:14:11.432Z applied base). Comparison full/Auto candidates: three 9-group PROPOSED proposals on empty draft `cmwvz3p2n0002gxsea1ptvodo` (18:23/18:28/18:30 PHT).
- **Why ~155 s:** the fill route is forced non-assisted by `includeKeys` (`coordinateSchedule=false` → `catalogAssisted=false`) and `fillMissingRequested` disables `generate-chunked`, so four sections are generated sequentially; its §114 week-gap consumed the **full 60,071 ms wall cap** (10 weeks / 49 candidates / 0 timeouts), leaving ≈95 s for sequential section generation + review/assembly. Full/Auto is chunked (outcomes 4.3–5.2 s, assessment 6.1–6.5 s, LP 3.3–42.1 s with 6 lookups) and its week-gap stayed at 8,170–26,102 ms.
- **Why citations look missing:** all four citation-bearing proposals are **PROPOSED and unapplied**; the draft's `updatedAt` is still 10:14:11.432Z (before the fill run). CAM/CQI are scalar prose fields (no `referenceMapping` by design) and CARE weeks (fill: Week 9/Week 19; full: Week 10/Week 19) are expected-empty. Honest `unsupported`/`no_supported_evidence` weeks rotate across runs; fill Week 1's `shortlist_truncated` label hides 4 judged refusals; full-3 had 4 `provider_unavailable` weeks. `assumeContext` is ON but term-matched only Week 4 and Week 7–8, not Week 1. The pre-§114 9/10 `search_truncated` shape is gone.

## Evidence limits

`/tmp/opencode/backend-main.log` is stale (last write 18:03:28, oracle-smoke only); live PID 631761 logs to sockets, so no per-phase lines exist for tonight's runs. Timing is reconstructed from proposal metadata plus verbatim lines from §118 W1–W3 and auto-mode-fix L3/L5. Job IDs are unrecoverable (in-process jobStore). No URL needed — identification is deterministic.

## Recommendations (ranked, not implemented)

1. Surface PROPOSED-not-applied state per section (0 s; removes the main false alarm).
2. Memoize week-gap + refusal reasons per draft/week/topic hash (up to 60 s; medium blast radius).
3. Cap/adapt week-gap wall for multi-section fill (30–40 s; env-gated, coverage trade-off).
4. Parallelize independent fill sections (20–40 s; review-order risk).
5. Route fill-LP through assisted chunk, segment semantics for others (high risk, requires full regression).
6. UI progress/timing + honest "no citations expected" copy for scalar/CARE (0 s; low risk).

## Deploy / state

Docs only. `git fetch Agaseeyyy` clean; feature branch and `Agaseeyyy/main` at `e6b83573` before this handoff. No migration, no `ai_config`, no draft write; `:5000` PID 631761 untouched. Rollback = revert docs commit(s) only.
