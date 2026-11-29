# §140 — Phase 2 unified latency: shared section executor + A/B fill split

**Mode: IMPLEMENT + live A/B.** One revertible commit + docs. Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`; verified base **`205ea2bd`** in both worktrees and `Agaseeyyy/main` after `git fetch Agaseeyyy` (FF-only, never force). DB `syllabus_catalog_prod_clone_20261103`. Off-limits drafts were only used as *clone sources* (hashes verified unchanged); no proposal applied. Local production flags untouched: `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true`; candidate used inline `EVIDENCE_ORACLE_ENABLED=false`.

## 1. Numbers first

| Check | Result |
|---|---:|
| New focused tests | **16/16 pass**; one §140 wiring test added to the existing pipeline suite (43 pass / 3 pre-existing fail) |
| Existing suites | **zero new failures** vs base HEAD (`ai-topic-evidence 26/26`, `unified-chain 9/9`, `refusals 48/48`, `scaled-cap 9/9`, `no-reviewable 14/14`, `phase1 15/15`, `job-deadline 5/5`, `chunk-retry 3/3`, `catalog-scoping 5/5`); week-gap 7 vs 8 baseline failures (one pre-existing flaky passed), catalog replay 2 vs 2, all failure names identical |
| eslint | clean on all touched files |
| **Fill A/B (same clone, same §108 payload, oracle off)** | split **OFF** `147.9 s` phase sum / `151.0 s` poll wall vs split **ON** `141.3 s` / `142.7 s` → **−6.6 s (−4.4 %)** overall, but **sections phase 40.5 s → 42.0 s (+1.5 s)**; the win is citation-phase variance (−9.2 s), not splitting |
| Coverage A/B | **9/10 non-CARE weeks cited in both**; identical week status/source-presence parity; 4 groups with identical targets, row counts (CO 7, LP 12), non-empty cells (13/14, 117/120), zero duplicate paragraphs |
| Full/auto L1/L4 | **both attempts failed downstream of generation** on provider-output guards (invalid book id; book-limit guard). No wall measurement; section/log evidence captured. 0 `parallel_strike`, 0 × 429 in all candidate logs |
| Verdict | **Keep `AI_SECTION_SPLIT` default OFF.** Split is byte-safe and coverage-preserving but shows no section-latency win and changes scalar-section markup/length (CAM 7,003→8,158 chars; CQI 1,016→1,457 chars, `<p>` list → `<ol>`) |

## 2. Diff summary

| File | Change |
|---|---|
| `backend/src/modules/ai/generation/run-section-passes.js` | **new** — bounded section executor (input-order results, all-settled, one 429/timeout retry + sequential degrade, `parallelStrike` diagnostic, per-section `phases[]`, dynamic slot gate, `deps`) |
| `backend/src/modules/ai/generation/generate-chunked.js` | wave loop replaced by the executor; tier-1 parallel gate also requires `concurrency > 1`; legacy sequential branch at 1; existing `degraded` event, tool-race guard and chunk grouping unchanged |
| `backend/src/modules/ai/ai.service.js` | prompt args captured for per-section variants; `runSplitSectionGeneration` seam; fill/segment single call optionally split behind `AI_SECTION_SPLIT`; isolated per-pass schema/prompt/document-context/lookup budget/tool texts; folded back into the unchanged downstream contract |
| `backend/tests/ai-phase2-section-passes.test.js` | **new** — 16 tests: executor ordering / concurrency / all-settled / 429 / TTFB / progress / legacy / fail-fast / deps, split authorization / order / settle / limit, full-auto wiring at 1 and 2 |
| `backend/tests/ai-update-generation-pipeline.test.js` | +1 test: split fill issues one authorized pass per section, preserves group shape and additivity |
| `test-records/latency-phase2/` | docs, `MEASUREMENTS.json`, clone/run/analyze/cleanup harnesses, all receipts |

**Untouched:** §112 criteria, structured output, labels, judge concurrency/reset policy from §139, caps, CARE, Week-17, §106, additivity/regeneration semantics, oracle/assume flags, `AI_CONCURRENCY`, `phases[]` shape.

## 3. Env defaults and kill switches

| Var | Default | Effect |
|---|---|---|
| `AI_SECTION_CONCURRENCY` | **2** | Bounded section/chunk wave size; allowed 1–3; **1 = byte-inert legacy sequential** (no parallel flag, no TTFB override, no strike/retry); invalid/out-of-range → 2 |
| `AI_SECTION_SPLIT` | **false (OFF)** | Fill/segment monolithic call is split into one authorized pass per section only for `true|1|yes|on`; enable only after A/B verification (this A/B says keep OFF) |
| `AI_SECTION_RETRY_BACKOFF_MS` | **250** | Single backoff before the one executor-level 429/timeout retry; `0` = immediate |

Existing kill switches unchanged: `AI_JUDGE_CONCURRENCY=3` (1 = legacy), `CITATION_RESCUE_POLICY=adaptive` (`legacy` inert), `CITATION_RESCUE_TOTAL_BUDGET_MS=45000`, `WEEK_GAP_MAX_WEEKS`, `REFERENCE_RELAXED_SECOND_PASS`, `AI_CONCURRENCY=2`. For concurrency 3, set `AI_CONCURRENCY>=3` so the shared queue limiter does not become the effective ceiling on the single-call path.

## 4. Executor contract

`runSectionPasses(passes, { concurrency, onProgress, onEvent, onSettle, signal, settle, parallelStrike, degradeOnTtfb, retryBackoffMs, route })`
`passes = [{ id, label, run: () => Promise<value>, deps?: string[] }]`
returns `[{ id, index, status: "fulfilled"|"rejected", value?, reason?, ms }]` **in input order**.

- **Bounded queue** — `min(concurrency,3)` workers over a dynamic slot gate; no pass receives injected shared state (caller supplies snapshots, budgets, collectors).
- **All-settled** — a failed pass never cancels siblings; `settle:"fail-fast"` is supported and still reports unstarted passes as `rejected` (no holes/drops).
- **429/timeouts** — one backoff retry, then permanent degrade of remaining work to one slot; a still-failing pass is reported as `rejected`, never silently dropped. `parallelStrike.hit` is flipped and a `parallel_strike` event + console warning are emitted (parallel only).
- **Progress** — each section emits a `section.<id>` `phase_timing` entry (`startedAt`, `endedAt`, `ms`, `status`, `route`), folded into the additive `jobStore.phases[]` by the existing controller. `onSettle` fires in completion order so full/auto keeps live accumulation and `onPartial`.

## 5. Live verification (4 clone runs, cap respected)

Candidate `:5001` with stdout/stderr redirected to `/tmp/opencode/backend-phase2-candidate{1,2,3}.log`; `/proc/<pid>/environ` and `fd/{1,2}` verified each restart. Clones `latency140_fill_clone` / `latency140_full_clone`; source hashes before/after unchanged; clones deleted (receipt `cleanup-receipt.json`); candidate stopped; `:5000` left running.

| Run | Job / proposal | Wall | Sections | Citations | Coverage | Outcome |
|---|---|---:|---:|---:|---|---|
| **L1** full/auto, 9-group source, c=2, split off | `e7ff3468…` / — | 126.0 s (poll) | outcomes 13.5 s, LP 56.2 s; 44 LLM calls / 197.3 s, TTFB 113.6 s | judge 42.2 s cumulative, 13/32 calls | no proposal | **FAILED** — model emitted unrecognized `bookIds.5`; provider validation guard, not an executor error |
| **L2a** fill, split **OFF**, c=2 | `f3c7c5c8…` / `prop_07b82ccd…` | **147.9 s** (poll 151.0 s) | 40.5 s | 91.2 s | 9/10 weeks, 4 groups | done |
| **L2b** fill, split **ON**, c=2 | `a0768018…` / `prop_3f410721…` | **141.3 s** (poll 142.7 s) | **42.0 s** (section entries: CAM 19.5 s, CQI 21.4 s, CO 15.6 s, LP 20.6 s) | 82.0 s | 9/10 weeks, 4 groups | done |
| **L3** legacy (c=1, split off) | — | — | — | — | — | **not run** — cap consumed; covered by unit tests + §139 L3 live receipt |
| **L4** full/auto retry, phase1 seed, c=2 | `a58d5dfb…` / — | 122.6 s (poll) | outcomes 18.4 s, LP 46.0 s; 23 calls / 110.6 s, TTFB 65.7 s | judge 49.1 s cumulative | no proposal | **FAILED** — downstream book-limit guard on provider-proposed sources |

**No provider 429 / rate-limit / `parallel_strike` line appeared in any candidate log** — the degrade path is exercised by unit tests only (one retry, peak 1 after strike, no dropped section).

### L2 A/B evidence (per section)

| Section | Split OFF | Split ON | Verdict |
|---|---|---|---|
| `course_assessment_measures` (`section_text`) | 7,003 chars, 4 paragraphs | 8,158 chars, 4 paragraphs | no truncation/duplication; longer output |
| `continuous_quality_improvement_measures` (`section_text`) | 1,016 chars, 7 `<p>` items | 1,457 chars, 1 `<ol>` | no truncation/duplication; **markup shape changed** |
| `course_outcomes` (`section_rows`) | 7 rows, 13/14 cells | 7 rows, 13/14 cells | identical shape |
| `learning_plan` (`section_rows`) | 12 rows, 117/120 cells, 16 citation lines | 12 rows, 117/120 cells, 17 citation lines | identical shape and coverage |
| Review order / group shape | 4 groups in template order | 4 groups in template order | parity |

**Decision:** split stays **OFF** by default. It is safe (coverage, authorization, group shape, additivity preserved) but the only measured effect on the generation phase is **+1.5 s**, and scalar-section formatting varies with independent calls. A future A/B with more samples could revisit the flag; no code change is needed to flip it.

## 6. Deploy state

| Item | State |
|---|---|
| Code/tests commit | one revertible commit on `fix/concept-match-judge-tier` (hash recorded by `git log -1`) |
| Feature / `Agaseeyyy/main` | FF push, no force; parent `main` FF-merged |
| Local `:5000` | restarted from parent with stdout/stderr → `/tmp/opencode/backend-main.log`; healthz 200; `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true` unchanged |
| Prod VPS | auto-deploy confirmed via git log + `/api/v1/book-lookup/healthz` 200; new vars absent → defaults (2 / off / 250) |
| Candidate / clones | candidate stopped; clones deleted; no off-limits draft written; no proposal applied |

## 7. Rollback

Single revert of the code commit. Live kill switches requiring no redeploy: `AI_SECTION_CONCURRENCY=1` (legacy sequential wave), `AI_SECTION_SPLIT=false` (monolithic fill), optionally `AI_SECTION_RETRY_BACKOFF_MS` large. Judge/rescue flags from §139 are untouched.

## 8. Caveats

- Full/auto has **no successful wall receipt** in this phase: both attempts died in downstream citation guards on provider-proposed sources. §139 L2 remains the best full/auto baseline (200.2 s with oracle on, 7 groups, slow-provider sample). The executor itself emitted no strike/429 and both logs show normal chunk completion.
- L3 legacy live parity was not run; unit tests plus §139 L3 (which restored the uncapped 66.8 s week-gap with identical cited-week indices) are the evidence.
- The L2 A/B is a single pair; judge verdicts rotate run-to-run (§132/§137), so the −9.2 s citation-phase delta is provider variance, not a split effect.
- Per-section `phase_timing` entries are additive to `jobStore.phases[]`; the UI still renders the single opaque step. Mapping `phases[]` into `use-draft-syllabus-ai.ts` remains a trivial UI follow-up (deferred from §139).
- The executor's 429/degrade path is verified offline with a synthetic error; no live 429 occurred, so provider relay behavior under a real rate limit remains a measured risk (the judge scheduler in §139 has the same one-retry + sequential degrade policy).
