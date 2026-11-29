# §137 — Generation latency waterfall (read-only profiling)

**Mode: READ-ONLY.** No source/config/DB-prod/backend changes; no restart; no applies; no user-draft writes. Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`; `git fetch Agaseeyyy` then HEAD = `3b0014c0` in both worktrees (feature, parent `main`, `Agaseeyyy/main`, `Agaseeyyy/fix/concept-match-judge-tier` all at `3b0014c0`). DB `syllabus_catalog_prod_clone_20261103`. Off-limits drafts were never opened; only `syllabus_ai_update` **metadata** was read for the owner's draft. Artifacts in this directory.

## 0. Run identification and log caveat — read this first

| Run | When (PHT) | Job / proposal | Shape | Source |
|---|---|---|---|---|
| **Owner's slow run (target)** | proposal created **20:54:02** (12:54:02Z), **after `3b0014c0` (20:35:45)** | job id **not persisted** (in-process `Map`); `prop_83c6f13b97ad071f0b477b22`, syllabus `cmwvz3p2n…` | **9 groups**, `freshGeneration=true` on all; LP group with week-gap + relaxed rescue | DB metadata only |
| L1 — surrogate, measured | 20:23:44→20:25:10 (**85.6 s**) | `41641edb…` / `prop_c7f059…` | full/auto, 1 LP group, oracle ON | `/tmp/opencode/backend-main.log` + §136 poll/events |
| L2 — surrogate, measured | 20:27:37→20:29:21 (**103.5 s**) | `336270f8…` / `prop_15077a…` | segment/auto, 1 LP group, oracle ON | same |

**Log caveat:** PID ~700348 no longer exists. Current `:5000` is PID **712821**, started 20:43, cwd parent `backend/`, `fd/1 → socket:[4047838]`, `fd/2 → socket:[4047840]` (**stdout is socket-bound, not a file**). `/tmp/opencode/backend-main.log` last write **20:41** and contains only L1/L2 and health checks — **no lines for the 20:54 owner run**. No backend was restarted. Exact-run phase timings for the target run are therefore **metadata + surrogate estimates**, marked below. §132 reached the same conclusion for the 18:16 run.

Only one proposal exists after `3b0014c0`, so the target is unambiguous; its metadata wall anchor is the 20:54 proposal creation. The owner's >150 s is consistent with 9 sequential section passes (§132: 4 passes ≈95 s residual).

## 1. Measured waterfall — L1 / L2 (log + events, oracle ON)

`ttfb` = time-to-first-token per LLM request; it is a **floor**, not full request time. Poll latency is server-side Express handling of `GET /api/v1/ai/generate-syllabus/<id>`.

| Phase | L1 wall | L2 wall | LLM calls | Notes |
|---|---:|---:|---:|---|
| POST submit + plan/scope/fresh-generation | ~0.34 s + 2 ttfb = **2.5 s** | ~0.37 s + 2 ttfb = **3.0 s** | 2 | `plan scope` + `fresh-generation exclusions narrowed`; ttfb 1386/1094 ms and 1655/1354 ms |
| 9→1 section generation + review/assembly residual | **≈83 s** | **≈101 s** | 9 of 16 each | one `progress.steps=["section"]` throughout; no `[ai/generate-chunked]` lines on this route |
| Citation discovery batches | **12,685 ms** wall (43,562 ms path across 17 requests) | **11,637 ms** wall (37,120 ms path / 15 requests) | 0 LLM (catalog/HTTP) | overlaps section generation; title 15.4 s / vector 30.8 s cumulative |
| Citation assessment / judge | **30,453 ms** cumulative request time | **35,588 ms** | **7 / 32** each | **peak 1 in flight** (serial judge); judge TTFBs ≈14.1 s / 18.2 s of the totals |
| Week-gap targeted discovery | not in L1/L2 metadata | not in L1/L2 metadata | — | §132 fill run: **60,071 ms**, 10 weeks, 49 candidates, 0 timeouts |
| Adaptive relaxed 2nd pass | none | none | — | §132: 22,527 ms when it fired |
| **Evidence oracle** | **412 ms** | **319 ms** | 0 | **0 fetches**, 0 cache hits, 0 lines; 7 / 6 weeks attempted |
| Assumed-context summary | 7 weeks / 16 sources | 6 weeks / 13 sources | 0 | zero judge calls for those claims (env-gated §115) |
| Mention adjudication | **1,242 ms** ttfb (468+774) | **1,937 ms** ttfb (530+1407) | 2 | “no usable pair” in both |
| Polls (202s + final 200) | **0.925 s** total / 18 polls | **2.849 s** total / 22 polls | 0 | one 1,800 ms poll on L2 (event-loop stall) |
| **Wall (model event → done)** | **85,615 ms** | **103,507 ms** | **16** total | done 12:25:10.012 / 12:29:20.955 |

**TTFB distribution** (16 per run): L1 min **468**, median **1,384**, mean **1,686**, max **3,803**, sum **26,982 ms**. L2 min **530**, median **1,830**, mean **2,462**, max **9,093** (one catalog subject-gate call), sum **39,394 ms**. Zero lines matching `attempt|re-ask|reask|fallback|invalid_decision|structured output rejected|retry` in either run — **0 retries, 0 re-asks, 0 fallbacks**.

### Text timeline (L1, measured)

```
20:23:44.4  POST 202 (339ms) ─ model event
20:23:44–46 plan scope / fresh-generation        2 LLM ttfb 1.39s + 1.09s
20:23:46–25:07 section + citation chain (≈83s)
            ├─ 1 LP section pass, sequential
            ├─ discovery batches 12.7s wall / 43.6s path (overlapped)
            ├─ judge 7 calls, 30.5s cumulative, peak 1 in flight
            └─ week1 orientation repair (log marker), instruction-bleed scrub
20:25:07.05 oracle 7wk 412ms, 0 fetches → assumed-context 7wk/16 sources
20:25:07.92 citation_timing + citation_plan (9 complete, 1 uncovered)
20:25:08–10.0 assembly + mention adjudication (2 ttfb, 1.24s)
20:25:10.0  done → final poll 20:25:11.1 (+1.1s UI visibility)
```

## 2. Owner run waterfall — metadata (measured phases) + estimates

`prop_83c6f13…`, 9 groups. Per-group `authorization`: group_1–3 `section_text` (`suggested_additional_references`, `course_assessment_measures`, `continuous_quality_improvement_measures`); group_4–9 `section_rows` (`course_outcomes`, `course_outline`, `alignment_assessment_tasks`, `learning_plan`, `course_requirements`, `grading_system`). All 9: `freshGeneration=true`, `citationRequest` present, mode allows instructor-selected sources only (`CSPC_LIBRARY`, `OPEN_ALEX`, `OAPEN`). Only group_7 (LP) carries citation diagnostics.

| Phase | Wall | LLM calls | Status / basis |
|---|---:|---:|---|
| Submit + plan/scope/fresh-generation | est **3–5 s** | 2–3 | surrogate ttfb 1.4–1.7 s |
| **9 sequential section passes + review/assembly** | **est 130–160 s** | est 14–20 | **dominant**; §132 4 passes ≈95 s; no chunked markers on this route; no per-section progress |
| Citation discovery | est **12–30 s** (overlapped) | 0 LLM | L1/L2 11.6–12.7 s wall; 37–44 s cumulative path |
| **Week-gap targeted discovery** | **11,549 ms — MEASURED** | unknown (batches) | **ran**: `enabled=true`, 2 weeks, 10 candidates, **0 timeouts**, `skippedReason=null` |
| **Adaptive relaxed 2nd pass** | **12,720 ms — MEASURED** | unknown | **ran**: `enabled=true`, 1 week, 5 candidates, `skippedReason=null` |
| Judge / assessment | est **30–36 s** cumulative, **peak 1 in flight** | unrecorded (≤32/4 min) | surrogates 7/32; week-gap judged 5+4, relaxed judged 5; 12 LP `referenceReview` entries all `needs_review` |
| **Evidence oracle** | est **≤0.4 s**, **0 fetches expected** | 0 | local flag `true`; **no oracle key in proposal metadata**. Comparable L1/L2 measured 412/319 ms, 0 fetches; controlled OFF run failed before generation (below) |
| Assumed-context | not timed | 0 | `enabled=true`, **3** accepted candidates (LP group) |
| `searchStats` (LP group) | `totalMs=0`, `requests=0` | — | **no campus/backup sweep**; 44 evidence pairs, 12 proposed items, 14 week-gap candidates / 3 components, 2 repair candidates |
| Assembly + mention adjudication | est **2–3 s** | 2 | surrogate |
| Poll / UI visibility | ≤ **2 s** after done | 0 | hook sleeps 2 s before each poll |

No `oracle`, `citationTiming`, `reask`, `invalid_decision` or `fallback` keys in the proposal JSON ⇒ those events are either not persisted or did not occur. Judge call count is **not persisted**; only the 32-call allowance is known.

## 3. API vs orchestration — explicit ratio

| Metric | L1 | L2 |
|---|---:|---:|
| Wall | 85.6 s | 103.5 s |
| Sum of logged TTFBs (LLM floor) | **27.0 s = 31.5 %** | **39.4 s = 38.1 %** |
| Measured citation-assessment **request** time (TTFB + stream) | **30.5 s = 35.6 %** | **35.6 s = 34.4 %** |
| Assessment request ÷ judge-TTFB ratio | **2.17×** | **1.96×** |
| Extrapolated total LLM request time (all 16 calls × ratio) | **≈58 s = 68 %** | **≈77 s = 74 %** |
| Remainder (planning, discovery CPU, assembly, review, polling, waits) | **≈28 s = 32 %** | **≈26 s = 26 %** |

**Answer:** the APIs are the larger share (~2/3–3/4 of wall once post-TTFB stream time is included); the literal “clutter” (poll server time 0.9–2.8 s, oracle 0.3–0.4 s, assembly/adjudication 2–3 s) is **<6 s (<6 %)**. The avoidable multiplier is **serialization**: 9 sequential section passes and a judge chain with `peak 1 in flight`, not extra orchestration phases. TTFB-only accounting understates LLM share; stream time is not logged for section calls, so the 68–74 % figures are estimates marked as such.

## 4. Oracle contribution and controlled attempt

- In both measured surrogate runs the oracle **ran** (events + diagnostics) but staged 0 sources, fetched **0** URLs, retrieved **0** lines: **412 ms / 319 ms = 0.5 % / 0.3 % of wall**. No oracle-tagged source and no `oracle` key in the owner's proposal metadata ⇒ expected contribution there is also ≲0.4 s.
- **Controlled attempt (1 run of the ≤2 budget):** disposable clone `latency136_oracle_off` from harness seed `oracle_smoke_web3_20261125`, shaped identically to L1; candidate server `:5001`, inline `EVIDENCE_ORACLE_ENABLED=false` verified in `/proc/722372/environ`, `CITATION_ASSUME_CONTEXT=true`; same L1 instruction. Result: **failed at plan stage with `SECTION_CHOICE` after 2.8 s** (`OFF-job.json`, `OFF-events.json`) — an LLM plan-scope ambiguity, not an oracle effect. No valid ON/OFF wall comparison was obtainable. Server stopped; clone deleted; seed hash unchanged (`clone-off.json`). **Second controlled run intentionally not spent** because existing event diagnostics already bound oracle at <0.5 %.
- Local `.env` flags remain owner-enabled: `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true`. Nothing was edited.

## 5. Structured-output latency probe (§136 impact)

Direct assessor call, same case (Computer Hardware, 1 decision), same model, one with `response_format: json_schema` (HEAD default) and one forced off; artifacts `structured-latency.json`, secrets masked.

| Mode | TTFB | Total | Tokens (prompt/completion) | Verdict |
|---|---:|---:|---:|---|
| `json_schema` **on** | **1,803 ms** | **2,865 ms** | 1,274 / 90 | supported |
| `json_schema` **off** | **2,062 ms** | **2,334 ms** | 1,274 / 91 | supported |

ΔTTFB **−259 ms** (schema on is faster in this sample), Δtotal **+531 ms** (noise; one call each, no repeated trials). Token count identical within 1 token. **No measurable latency regression** from §136's structured output. §135 baseline: 227 decisions / 75.1 s across 24 calls ≈ **3.1 s/call**; this probe's 2.3–2.9 s for a single decision is consistent (smaller batch).

## 6. Frontend polling

`frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts:389`: `await new Promise(r => setTimeout(r, 2000))` **before every** `getSyllabusGenerationJob()` poll; no `setInterval`/`refetchInterval` elsewhere in that hook. A completed backend job is therefore visible in the UI **0–2 s later (≈1 s average)** plus a ~20–190 ms GET. My §136 harness polled at 5 s, so harness wall can overstate backend completion by up to 5 s; the owner's UI figure overstates by ≤2 s. No `done[]` per-section progress is published — the single `["section"]` step is why a 9-section run looks like one opaque wait.

## 7. Top 3 contributors

1. **9 sequential section passes** — est **130–160 s** of a ≥150 s run (§132 measured 95 s for 4 passes). Biggest and most actionable.
2. **Citation rescue chain** — owner-run week-gap **11.5 s** + relaxed **12.7 s** = **24.3 s** measured; judge **30–36 s** cumulative at peak 1 in flight. On the older fill run the week-gap cap alone consumed **60.1 s** (§132).
3. **Serial judge/discovery fan-out** — discovery path **37–44 s** cumulative over 15–17 requests (11.6–12.7 s wall), judge peak 1; provider relay concurrency ceiling already forces sequential fallback (`parallelStrike`).

Oracle (<0.4 s), retries (0), structured output (≤0.5 s noise), polling (<3 s server / ≤2 s UI) are **not** material contributors.

## 8. Ranked fixes (estimates only — no implementation)

| # | Fix | Expected saving | Blast radius |
|---:|---|---:|---|
| 1 | Route segment/fill section generation through bounded-concurrency chunked waves (2–3), keep dependency order for LP | **60–80 s** on a 9-group run (~150 → 70–90 s); measured chunk waves 3.3–6.5 s vs 95 s/4-pass residual | Medium/high: ordering, shared caches, `parallelStrike` already degrades to sequential on TTFB timeout; full regression on §114/§120 |
| 2 | Parallelize judge calls per week with bounded concurrency 3–4 (keep 32 calls/4 min) | **20–25 s**: 30–36 s cumulative → ~10–12 s | Medium: relay concurrency ceiling causes TTFB timeouts; reuse existing sequential fallback |
| 3 | Cap/adapt week-gap wall for multi-section runs (20–30 s when groups>1); keep `WEEK_GAP_MAX_WEEKS=0` kill switch | **34–40 s** on the 60 s-cap fill case; **0 s** on the owner's current 11.5 s week-gap | Low/medium; coverage trade-off |
| 4 | Skip oracle/relaxed when the draft already has citations or rescue has no empty week | **≤12.7 s** (relaxed) + ≤0.4 s (oracle); 0 on already-cited drafts | Low: env/flag gating, no verdict changes |
| 5 | Memoize week-gap discoveries and refusal reasons per draft/week/topic hash + catalog version | Up to **11.5 s** (owner) / **60 s** (fill) on repeat runs | Medium: cache invalidation on topic/book change; must not suppress new evidence |
| 6 | Publish per-section progress and an honest elapsed breakdown in the hook/UI | **0 s** backend, removes ≤2 s perceived delay and opaque wait | Low: display only |
| 7 | Disable oracle locally by default (owner choice) | **≤0.4 s measured**, 0 fetches — not worth it on current evidence | Low; purely a preference change |

## 9. Caveats

- Exact owner-run wall is **not measured**: job IDs live in an in-process `Map`, stdout of the serving backend is socket-bound, and the log ends before that run. Waterfall rows marked `est` are extrapolated from measured L1/L2 and §132.
- LLM post-TTFB stream time is not logged for section calls; the 68–74 % API share is extrapolated using the measured assessment request/TTFB ratio (1.96–2.17×), not directly observed.
- Surrogate L1/L2 (1 LP group) under-represent the owner's 9-group fan-out; section-pass estimates scale from §132's 4-pass run and are directional, not exact.
- One structured-output probe per mode; provider variance can exceed the observed ±0.5 s.
- The oracle-OFF control failed before generation; no second controlled clone run was spent. Oracle share is bounded by measured event diagnostics, not by an A/B wall comparison.
- No off-limits draft was read or written; the target proposal was inspected as `syllabus_ai_update` metadata only. Backend `:5000` (PID 712821) was left running; candidate `:5001` (PID 722372) was stopped; disposable clone deleted.
