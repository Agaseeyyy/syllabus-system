# Handoff §138 — Unified generation-latency architecture (read-only)

**No code/config/dist/`.env` change, no restart, no applies, no user-draft writes.** Full report + measured inputs: `test-records/unified-latency-plan/` (`REPORT.md`, `MEASUREMENTS.json`, `controlled-timeline.json`). HEAD verified at **`9ebe81fa`** in both worktrees after `git fetch Agaseeyyy` (`Agaseeyyy/main` = `9ebe81fa`; no `Agaseeyyy/feature` ref). DB `syllabus_catalog_prod_clone_20261103`. **1 of ≤2 controlled clone runs used.**

## Owner's fresh fill run (identified)

- **`prop_e0ea4f108c7461c177e8e62c`**, draft `cmwvyts630001gxse9gqwv27z`, request `c5c689b7-…`, created **21:15:12 PHT** (after `9ebe81fa` at 21:06), **PROPOSED**, **4 groups** (CAM/CQI `section_text`, CO/LP `section_rows`), all `freshGeneration=true`. Instruction (inferred from §108 generator, not persisted): *"Fill every empty cell in Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section without changing existing content."*
- **MEASURED from metadata:** week-gap **56,446 ms** (10 weeks/49 candidates/0 timeouts), relaxed **20,031 ms** (3 weeks, `total_budget_exhausted`), **combined rescue 76,477 ms ≈ 50–60 % of the >130 s wall**; discovery 4,453 ms wall/15,244 ms path, 80 evidence pairs; assume-context 4 accepted; 10 `referenceReview` entries.
- `:5000` = PID **712821**, stdout socket-bound; `/tmp/opencode/backend-main.log` ends 20:41 → **no exact-run lines**. Job IDs unpersisted. Waterfall rows marked MEASURED / MEASURED-SURROGATE / ESTIMATED.
- **Controlled surrogate (1 run):** clone `cmww5ink…`, job `c1033b209…`, candidate `:5001` with inline flags; wall **179.2 s** incl. a 33.9 s invalid-JSON retry (clean ≈145 s); week-gap 62.3 s, relaxed did not fire; TTFB n=30, sum 68.4 s. Candidate stopped, clone deleted, source draft `updatedAt` unchanged, `:5000` untouched.

## Fill vs full/auto

Fill is **~40–80 s slower despite fewer sections**: week-gap cap fully consumed (56 s) + 20 s relaxed, and a **monolithic single call** instead of chunk waves. Full/auto (§137 L1/L2) = 85.6/103.5 s with week-gap 8–26 s and chunk waves 3.3–6.5 s. Fill's `includeKeys` forces `catalogAssisted=false` and the legacy sweep; full is assisted.

## Unified design (the deliverable)

One shared layer; route-specific scope/authorization/additivity/review stays outside the boundary:
1. **`runSectionPasses(passes,{concurrency})`** helper — input-ordered results, `Promise.allSettled` settle, `parallelStrike` TTFB degrade; sections **2** default/3 max; wire into `generate-chunked.js:757-840` and `ai.service.js:1723-1863` (split behind `AI_SECTION_SPLIT`).
2. **Judge concurrency 2→3–4** via `citation-assessment-run.js:8` (`AI_JUDGE_CONCURRENCY`); keep atomic **32-call/4-min** budget and deterministic result order.
3. **Adaptive rescue policy** in new `references/rescue-policy.js`, hooked at `topic-citation-planner.js:1258-1272,1466-1488`; skip/shrink when non-LP or already-cited; combined wall cap **45 s** (from 76.5 s).
4. **Shared progress contract** `phases[]` in `jobStore.js:43-45,178`, emitted by all routes, rendered by `use-draft-syllabus-ai.ts:389` — 0 backend cost.
5. **Instrumentation**: `[llm-client] total=` (`llm-client.js:27-70`) + `phase_timing` events from every route.
6. **Rollout**: P1 judge/rescue/instrumentation/progress (kill switches `AI_JUDGE_CONCURRENCY=2`, `CITATION_RESCUE_POLICY=legacy`); P2 section executor behind `AI_SECTION_CONCURRENCY=1`; P3 memoization behind `CITATION_RESCUE_CACHE=off`.

**Expected single-run savings (estimates):** full/auto 150 → 100 s realistic (75 optimistic); fill 130–155 → 95 s realistic (70 optimistic); segment 103 → 75 s realistic (55 optimistic). Memoization adds up to ~76 s on repeat fill runs.

## State

Local flags unchanged (`CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true`). `:5000` PID 712821 left running. Candidate `:5001` (PID 735090) stopped. Clone `UL-FILL-VERIFY-20261125` deleted; harness seed/draft `cmwvyts630001…` unchanged (`updatedAt` 10:14:11.432Z). No proposal applied. Docs/artifacts only.
