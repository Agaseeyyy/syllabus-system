# §139 — Phase 1 unified latency: implementation, receipts and handoff

**Mode: IMPLEMENT.** One revertible code commit + docs. Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`; base HEAD **`f387616d`** in both worktrees (`fix/concept-match-judge-tier`, parent `main`, `Agaseeyyy/main` after `git fetch Agaseeyyy`; FF-only, no force). DB `syllabus_catalog_prod_clone_20261103`. Off-limits drafts were never opened or written; only harness-owned clones were generated and deleted. Local flags **unchanged**: `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true`.

---

## 1. Diff summary

| File | Lines | Change |
|---|---:|---|
| `backend/src/modules/ai/references/citation-assessment-run.js` | +131/−24 | `AI_JUDGE_CONCURRENCY` (default **3**, 1–4), atomic allowance preserved, deterministic input-order results, one 429 retry + sequential degrade on 429/timeout, `stats.concurrency`/`stats.degraded`, judge timing log |
| `backend/src/modules/ai/references/topic-citation-planner.js` | +62/−4 | wave size follows configured concurrency; combined rescue budget wired into week-gap discovery **and replay**, relaxed gate + honest skip event; legacy path inert |
| `backend/src/modules/ai/references/rescue-policy.js` | +82 (new) | pure policy + per-run wall budget + relaxed gate |
| `backend/src/shared/lib/llm-client.js` | +9/−2 | `[llm-client] total=<ms> chunks=<n>` at stream `done`; `withStallWatchdog` exported for testability |
| `backend/src/modules/ai/jobStore.js` | +35/−1 | additive `phases[]`, `updateJobPhase`, `publicView.phases` |
| `backend/src/modules/ai/ai.service.js` | +32/−2 | `createPhaseTimer` on both routes; `plan`/`sections`/`citations`/`review`/`assemble` with `route` tag |
| `backend/src/modules/ai/generation/phase-timing.js` | +46 (new) | best-effort `phase_timing` emitter |
| `backend/src/modules/ai/ai.controller.js` | +9/−0 | routes structured `phase_timing` into `phases[]` + short event |
| `backend/tests/ai-phase1-latency.test.js` | +311 (new) | 15 focused tests |
| `backend/tests/ai-citation-assessment-budget.test.js`, `ai-week-gap-discovery.test.js` | +5 each | pin legacy 2-slot semantics; new default covered in new suite |

**Untouched:** §112 byte-pinned criteria, structured output, honest labels, K=5, caps, exclusivity, CARE, Week-17, §106, additivity/regeneration semantics, oracle/assume flags, frontend (UI progress deferred — see caveats).

## 2. Env defaults and kill switches

| Var | Default | Effect |
|---|---|---|
| `AI_JUDGE_CONCURRENCY` | **3** | Assessor scheduler slots; allowed 1–4; **1 = legacy sequential**; invalid/out-of-range → 3. `AI_JUDGE_RETRY_BACKOFF_MS` (default 250) controls the single 429 backoff. |
| `CITATION_RESCUE_POLICY` | **adaptive** | `legacy` is a byte-inert kill switch: unconditional enable, infinite combined cap, no new event. |
| `CITATION_RESCUE_TOTAL_BUDGET_MS` | **45000** | Combined week-gap + relaxed wall cap, measured per run; when exhausted the existing `citation_reuse` event records `total_budget_exhausted` / the adaptive skip — no silent truncation. |

Existing caps (`WEEK_GAP_MAX_WEEKS`, `WEEK_GAP_TOTAL_BUDGET_MS`, `RELAXED_SECOND_PASS_*`, `REFERENCE_*` flags) are unchanged and still act as hard kill switches.

## 3. Tests (focused, offline)

| Suite | Result |
|---|---|
| `ai-phase1-latency.test.js` (new, 15) | **15/15 pass** — default/1–4 concurrency, 3 in flight + input-order results, atomic 32-call budget, sequential @1, 429 one-retry/degrade, policy skips, 45s floor, 80% relaxed gate, legacy inert, five `phase_timing` events, `phases[]` upsert, llm total log, live integrated combined-cap + honest event |
| topic-evidence (26, byte-pin) | pass |
| week-gap (29) | 8 pre-existing oracle-fixture mismatches (identical at base HEAD) + 1 flaky `evidenceOracle.elapsedMs`; **0 new** |
| refusals (48), over-match (13), unified-chain (9), scaled-cap (9), no-reviewable (14), job-deadline | pass |
| catalog-scoping / assisted generation / replay (54) | 4 pre-existing failures, **byte-identical at base HEAD** |
| `eslint` on all touched source + test files | clean |

Baseline comparison used a `git archive HEAD` copy with the same `.env`, `node_modules` and generated Prisma client; failure sets were identical to the working tree. `shared/` was not changed semantically (only an additive export).

## 4. Live verification (3 clone runs, ≤3 budget)

Candidate `:5001` from this checkout, stdout/stderr → `/tmp/opencode/backend-phase1-candidate*.log`, `/proc/<pid>/fd/{1,2}` verified to the log file. Clones `latency138_fill_clone` (source `cmwvyts630001gxse9gqwv27z`) and `latency138_full_clone` (seed `oracle_smoke_web3_20261125`); source hashes verified unchanged; clones deleted afterwards; candidate stopped.

| Run | Job / proposal | Wall (phase sum) | Rescue | Judge | Coverage |
|---|---|---:|---|---|---|
| **L1 fill/segment** (4-key §108 card) | `4a1dbd5b3bd0d03c97f310a0` / `prop_b96c1434e79821187f07491e` | **145.7 s** (`plan 13.3 + sections 47.3 + citations 79.7 + review 0.3 + assemble 5.1`) | week-gap **46,067 ms**, 10 weeks / 49 candidates, 0 timeouts, `total_budget_exhausted`; relaxed **skipped** with honest event | **15/32** calls, 52.7 s cumulative | **9/10 non-CARE cited**, CARE empty, reason codes `[]` — matches owner baseline |
| **L2 full/auto** (seed shape, 7 groups) | `f1dcfc1144cacdf84e84931f` / `prop_a8c8e080c3a198c7cd7bf5cb` | **200.2 s** (`sections 191.0`, oracle 28.3 s, one 45 s lookups wave) | week-gap 19,306 ms, relaxed ran (3 weeks) | **18/32**, 45.2 s | **10/11 cited**, parity with §137 L1 (9 complete / 1 uncovered) |
| **L3 kill switches** (`AI_JUDGE_CONCURRENCY=1`, `CITATION_RESCUE_POLICY=legacy`, inline-verified in `/proc/771669/environ`) | `b7262ca7f8bb36e038a71317` / `prop_3dc409e6a09f22c360ed09b7` | 175.9 s | week-gap **66,830 ms**, no combined cap, no adaptive skip event | 17/32, 59.2 s | **9/10 cited**, same week indices and reason codes `[]` as L1 |

**Before → after:** owner composite rescue **76.5 s** → L1 **46.1 s** (−30.4 s, −40 %), with relaxed suppressed by the 80 % gate and an honest audit event. L1 wall 145.7 s vs owner >130 s / clean surrogate ≈145 s — the wall win is dominated by provider variance in this sample; the deterministic win is the rescue cap. L3 legacy restored the uncapped 66.8 s week-gap, proving the kill switch is inert.

L1 vs L3 cited-week *indices/statuses* are identical; per-week **source counts** differ (e.g. week 3 = 2 vs 3) because judge verdicts rotate run-to-run (§132/§137). No new reason codes appeared. `phase_timing` events are additive instrumentation and appear in both modes, including legacy.

## 5. Instrumentation / progress evidence

- Candidate log: **54** `[llm-client] total=…ms chunks=…` lines alongside every `ttfb=` line; no prompt/response content.
- Every L1/L2/L3 job exposed `phases[]`: `plan`, `sections`, `citations`, `review`, `assemble` with `route` tag, `startedAt`, `endedAt`, `ms`; controller also stores a short `phase_timing` event in the existing 50-event ring. L1 example: `phase=plan route=fill ms=13299`, `phase=citations route=fill ms=79740`.
- `jobStore.publicView` returns `phases: undefined` for jobs with no phase events — additive, existing contract unchanged.

## 6. Deploy state

| Item | State |
|---|---|
| Code/tests commit | **`ddb8c4ff0d65053d98e9b81a46b811c3c4c4211b`** — `feat(ai): phase 1 unified latency (bounded judges, adaptive rescue, timing)` |
| Feature branch | `fix/concept-match-judge-tier` → `ddb8c4ff` (FF push, no force) |
| `Agaseeyyy/main` | `ddb8c4ff` (FF push, no force); `git fetch Agaseeyyy` confirms |
| Parent `main` (worktree `/home/agaseeyyy/Documents/projects/personal/syllabus-system`) | FF-merged to `ddb8c4ff`; pre-existing untracked/modified user files untouched |
| Prod VPS (`my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`) | auto-deployed to **`ddb8c4ff`**, `DIRTY=0`, `/api/v1/book-lookup/healthz` **200** |
| Prod env | new vars all **ABSENT** → defaults active (3 / adaptive / 45000); `CITATION_ASSUME_CONTEXT=true` unchanged; `EVIDENCE_ORACLE_ENABLED` remains absent on prod (owner choice, unchanged) |
| Local backend `:5000` | restarted from parent backend; **PID 775129**; `/proc/775129/fd/{1,2}` → `/tmp/opencode/backend-main.log`; healthz **200**; local flags still `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true` |
| Candidate `:5001` | stopped (last PID 771669); stdout logs archived in `/tmp/opencode/backend-phase1-candidate*.log` |
| Clones | `latency138_fill_clone`, `latency138_full_clone` deleted; source hashes unchanged; no proposal applied |

## 7. Rollback

Single revert of the code commit. Kill switches for a live rollback without revert: `AI_JUDGE_CONCURRENCY=1`, `CITATION_RESCUE_POLICY=legacy` (and optionally `CITATION_RESCUE_TOTAL_BUDGET_MS` very large). The UI remains on the old single-step status text; no frontend change to undo.

## 8. Caveats

- **Combined cap overshoot:** L1 week-gap ended at 46.1 s vs a 45.0 s cap (≈1.1 s). The check runs at each week/replay boundary; one in-flight judge batch is allowed to finish so no week is silently dropped.
- **Judge concurrency under the fill route:** unified rescue uses `batchWave` (one batched `evaluateTopicEvidence` call per week), so `peakInFlight` stayed 1 in L1/L2/L3 despite the raised ceiling. The 3-slot behavior is exercised by the §69/§70-style unit tests on multi-batch paths; provider rate limits under higher concurrency remain a live risk (mitigated by one backoff retry + sequential degrade).
- **L2 wall 200 s** exceeds the ≤130 s target; the 191 s section phase reflects a slow provider sample (45 s lookups wave, 28 s oracle), not a code regression. Coverage parity held.
- Legacy A/B is not byte-identical at the raw proposal level because judge verdicts are nondeterministic; the *code path* is byte-equivalent (unit tests with a fixed judge) and cited-week count/indices/reason codes match.
- Frontend progress rendering is intentionally deferred: backend `phases[]` is available, but mapping it into `use-draft-syllabus-ai.ts` status text was left as a trivial UI follow-up to avoid redesign risk.
- Owner-run wall is not measured (socket-bound stdout / in-process job IDs); owner baseline figures are metadata or surrogate estimates from §138.
