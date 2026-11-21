# §70 — Week-gap bounded intra-week parallelism + clean A/B (DEPLOYED)

**Date:** 2026-11-21. **Base:** `be5825f7`, DB `syllabus_catalog_prod_clone_20261103`
(verified in `backend/.env`). Backend :5000, frontend :3000. Cookies refreshed with the
`/tmp/opencode/weekgap-parallel/refresh-login.mjs` pattern (Instructor role); fresh jar before
every generation run. **Backend code only** — no prompt, policy, ranking, K cap or cap change.
TEST fixtures only; user drafts `cmwpebpk50002llsenicbemes` / `cmwox7n08000hlasezq433nj4`
verified byte-identical before and after (`updatedAt` 2026-11-20 20:07:45.03 / 16:14:06.302).

**Outcome:** the §69 top-K replay judged all staged candidates strictly serially (one awaited
`decide()` per loop turn, effective concurrency 1; 3×300 ms probe = 923 ms serial). §70 drains a
week's candidate queue in waves of up to `MAX_CONCURRENT_CITATION_CALLS` (2) concurrent
`assessNextRound` calls, awaiting each wave before the next. The **clean same-fixture A/B passed**
the time/cost gate, so the feature is **DEPLOYED** with `REFERENCE_WEEK_GAP_DISCOVERY=true` default.

---

## 1. Change (file:line)

| Location | Change |
|---|---|
| `backend/src/modules/ai/references/citation-assessment-run.js:138` | Export `MAX_CONCURRENT_CITATION_CALLS` (was module-private). |
| `…/topic-citation-planner.js:18` | Import that constant. |
| `…/topic-citation-planner.js:540-546` | Comment: the week-gap round replays top-K in bounded concurrent waves. |
| `…/topic-citation-planner.js:632-655` | **Core:** in `reviewRetainedRound`, when `round === "weekgap"`, drain each item's queue in waves of `Math.min(MAX_CONCURRENT_CITATION_CALLS, item.queue.length)` concurrent `assessNextRound` calls (`Promise.allSettled` per wave), then continue. `proposed`/`replacement` keep the original `Promise.allSettled(queued.map(assessNextRound))` path unchanged. |
| `…/topic-citation-planner.js:882-885` | Default `REFERENCE_WEEK_GAP_DISCOVERY` flipped `"false"` → `"true"` (§70 gate passed); comments updated. |

Unchanged: `decide()` assessor, evidence builder, dedup/decision cache, eligibility/policy filters,
`roundLimit` (`fixed?.limit ?? 1`), per-week isolation (`stageKey` per row), replacement and proposed
contracts, TOP_K (3), caps (3 weeks / 5 entries), prompts, ranking, and both persistence paths.
The shared scheduler still enforces 2-call / 32-call / 4-minute allowance atomically; on exhaustion
the remaining candidates stay queued and surface as `notJudged` with
`assessment_budget_exhausted` — no new throw. Flag OFF / caps 0 remains byte-identical with zero
extra calls (the week-gap path is never entered).

**Concurrency bound:** 2 — the wave size is `MAX_CONCURRENT_CITATION_CALLS`, which is the same
bound the scheduler already enforces; the week-gap caller now actually exercises it.

---

## 2. Tests and gates (verbatim)

### New unit suite — `backend/tests/ai-week-gap-discovery.test.js`
```
# tests 22
# pass 22
# fail 0
```
Was 19/19 at §69; +3 §70 tests:
- `§70: three week-gap candidates overlap in bounded waves (faster than serial, never >2 in flight)` —
  3 candidates × 150 ms stub: first two start in the same wave, the third in a later wave, at least
  one overlapping pair, peak ≤2 in flight, wall span < 3×150 ms. (Observed test duration 331 ms vs
  ~450 ms serial.)
- `§70: concurrent waves keep per-week isolation (no cross-week candidate judged)` — two week-shaped
  gaps (ethics + database), each week's `judged[] ⊆ staged[]`, no cross-fill.
- `§70: proposed round is unchanged by the week-gap parallelism (flag on/off identical without a gap)`.
The §69 dedup, mid-week budget exhaustion, fully-skipped-week, replacement-one-judgment and golden
flag-off/caps-zero byte-identity assertions all remain unchanged and pass.

### Focused suites (15 files: week-gap + catalog-assisted + citation + coordinated generation)
```
# tests 230
# pass 227
# fail 3
# duration_ms 8579.49652
```
Failures: `replay: a coordinated full generation runs the assisted path end to end`,
`same-fixture before/after: sizes, evidence shown and omitted`,
`full outline and assessment drafting consume the same completed scheduled blocks`.
`comm -23` vs `test-records/retest-r12/final2-failures.txt` → **empty (zero new)**.

### FULL backend suite — deployed default (`true`)
```
# tests 1769
# pass 1724
# fail 38
# cancelled 0
# skipped 7
# duration_ms 212404.86157
```
(pre-deployment default-`false` run: 1769 / 1724 / 38 / 7 — same 38 failures.)
- Failure-name diff vs `test-records/retest-r12/final2-failures.txt`: `comm -23` **empty (zero new)**.
- Failure-name diff vs recorded clean-HEAD `test-records/weekgap-instr/full-head-failures.txt`:
  `comm -23` **empty** and `comm -13` **empty** → **zero new / zero missing**.

### ESLint on changed files
```
backend/src/modules/ai/references/topic-citation-planner.js
  1206:28  error  Unsafe usage of ThrowStatement  no-unsafe-finally
✖ 1 problem (1 error, 0 warnings)
```
Same single error at HEAD (`git show HEAD:…planner.js` → line 1146, `throw firstRoundError` in a
`finally`) → **zero new**. `citation-assessment-run.js` and the test file are clean.

---

## 3. Clean A/B — decisive measurement (TEST fixtures only)

**Protocol:** same TEST fixture `weekgap_topk_it101_20261121` (references cleared, `updatedAt`
06:05:08.724 throughout), same draft state, mode `full`, instruction `""`, catalog-assisted, no
selected books, no applies between runs; same model/server (backend restarted only to toggle the
env flag); fresh Instructor cookie before each run; same wall-clock driver
(`/tmp/opencode/weekgap-parallel/live-run.mjs`). A = `REFERENCE_WEEK_GAP_DISCOVERY=false`,
B = `=true`. Wall-clock durations include the whole generation (drafting + planning + polling).

| run | flag | job | duration | assessment calls / model time | week-gap phase | week outcome |
|---|---|---|---|---|---|---|
| A1 | OFF | `d642745a6932a6e14b1dc2a2` | 66,380 ms | 3/32 · 4,717 ms | none | 6 complete, 5 without support |
| A2 | OFF | `a6ed374c8430842714cf08ae` | 63,469 ms | 3/32 · 6,195 ms | none | 6 complete, 5 without support |
| B1 | ON | `d7c2a75db0eb176fee13c750` | 75,477 ms | 10/32 · 13,268 ms | 12,600 ms | 3 weeks, each staged 3 / judged 3 / notJudged [] |
| B2 | ON | `7ff5e78b670961852c4e7a9e` | 64,382 ms | 8/32 · 16,307 ms | 0 ms (`no_eligible_weeks`) | **invalid for cost:** fallback never triggered — all weeks filled by proposals this run |
| B3 | ON | `f76ad5b2788eb1279794c8ca` | 58,347 ms | 10/32 · 13,309 ms | 12,864 ms | 3 weeks, each staged 3 / judged 3 / notJudged [] |
| B4 | ON | `1dbeaf3aa34b266729b5912f` | 63,309 ms | 10/32 · 12,574 ms | 11,491 ms | 3 weeks, each staged 3 / judged 3 / notJudged [] |

All six runs terminal `done`, no `error`/`reasonCode`.

### Medians and gate
```
A (flag OFF) durations: 66,380 / 63,469  -> median 64,924.5 ms
B (flag ON, valid week-gap runs B1/B3/B4): 75,477 / 58,347 / 63,309 -> median 63,309 ms
delta: -1,615.5 ms / -2.49%
GATE (|median delta| <=20% AND <=15s): PASS
```
Including invalid B2 as a fourth point gives a B median of 63,845.5 ms (−1,079 ms / −1.66%) —
still PASS. The gate is passed by both readings.

**Week-gap phase effect:** 12,600 / 12,864 / 11,491 ms (parallel, ~2 waves) vs §69's 25,670 ms
(3 serial candidates/week) — roughly halved, confirming the intended overlap. Assessment calls
10/32 vs §69's 11/32; assessment model time ~12.6–13.3 s vs §69's 25.8 s.

**Caveat (honest):** wall-clock generation is dominated by nondeterministic provider drafting —
B1 and B3 differ by 17 s on identical fixture state, and B2 produced no eligible gap week at all.
That variance is in the shared drafting path, not the week-gap feature. Paired on the feature's own
phase, the change is a clear ~50% reduction; on the required total-duration medians it is −2.5%.
Six runs = the stated `≤6` cap; a larger sample would narrow the drafting-noise band.

---

## 4. Live proof (from the valid flag-ON runs)

Diagnostics verbatim and identical across B1/B3/B4 (proposal `metadata.weekGapDiscovery` and
terminal `job.weekGapDiagnostics` JSON-equal):
```
enabled true · weeksAttempted 3 · candidatesAdded 9 · elapsedMs 12,600 / 12,864 / 11,491
timeouts 0 · skippedReason null
Week 1 (5 hrs: 2 Lec, 3 Lab)      staged 3 / judged 3 / notJudged []  verdicts unsupported×3
Weeks 6-7 (10 hrs: 4 Lec, 6 Lab)  staged 3 / judged 3 / notJudged []  verdicts unsupported×3
Week 15 (5 hrs: 2 Lec, 3 Lab)     staged 3 / judged 3 / notJudged []  verdicts supported×3
```
- **Weeks 6–7-shaped week:** present and fully replayed (`staged 3 / judged 3 / notJudged []`),
  titles `Computer fundamentals`, `Computer fundamentals`, `Operating system concepts`; all three
  were honestly refused by the same reviewer, so the cell correctly stays empty — a supported
  candidate beyond top-1 was not applicable for this week.
- **Candidate beyond top-1 fills a week:** Week 15's three candidates were all `supported` and the
  references cell carries all three (bibs 27253, 32543, 32537), verbatim:
  ```
  Crosby, Natalia. 2022. Principles of database development and management. Clanrye International. …biblionumber=27253.
  Thompson, Camila. 2023. Database systems. Murphy & Moore Publishing. …biblionumber=32543.
  Stephens, Rod. 2023. Beginning database design solutions. John Wiley and Sons, Inc. …biblionumber=32537.
  ```
  Exactly the three judged-supported books; **no duplicate bibs, no off-course book, no cross-week
  contamination** (citation set byte-identical across B1/B3/B4).

---

## 5. Deploy status

- **DEPLOYED.** Default `REFERENCE_WEEK_GAP_DISCOVERY=true`; code + records + docs committed as
  `baa8758e fix(ai): judge staged week-gap candidates with bounded parallelism` and pushed
  `be5825f7..baa8758e Agaseeyyy main`; automatic CI/CD ran. VPS verification (xpipe, `my oracle vps`):
  ```
  git log --oneline -3  ->  baa8758e fix(ai): judge staged week-gap candidates with bounded parallelism
                             be5825f7 docs: record week-gap diagnostics instrumentation (§68)
  branch               ->  main
  pm2 list             ->  id 3  syllabus-system  online  pid 1985112  uptime 23s  ↺ 40  91.3mb
  process start        ->  Sat Nov 21 01:53:49 2026 (after planner file mtime 01:53:21 UTC)
  grep deployed file   ->  weekGapEnv("REFERENCE_WEEK_GAP_DISCOVERY", "true");  (parallelism markers x2)
  book-lookup healthz  ->  200   (root /healthz 401 — auth-gated, pre-existing)
  ```
- Rollback either way: set `REFERENCE_WEEK_GAP_DISCOVERY=false` and restart, or revert the single
  feature commit.
- Environment restored: TEST fixture re-archived; local backend restarted without env override
  (code default `true`). User drafts byte-identical before/after.

## 6. ANALYZED-NOT-RUN / caveats

- Strict exclusive selected-books "fallback skipped" live variant (§69) remains unrun.
- No apply/PDF probe (fill verified from the proposal's `referenceMapping` cell, as in §69).
- `final2-failures.txt` and the recorded clean-HEAD failure list are the baselines; a fresh
  clean-HEAD worktree full run was invalid in §69 (missing hoisted `zod`) and was not repeated.
- Six generation runs is the hard cap; B2's no-gap outcome is reported, not hidden.
