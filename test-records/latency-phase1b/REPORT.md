# §143 — Phase 1b latency: oracle off, week-level judge waves, section JSON repair

**Numbers first.** Owner §142 run **191.1 s** → clone L1 **140.4 s** (−50.8 s / −26.6 %) and L2 **112.7 s** (−78.5 s / −41.0 %). Citations **102.0 s → 77.2 / 62.5 s**; week-gap **48.3 → 41.4 / 43.1 s**; judge calls **15/32 → 7–9/32** in the week-level wave, peak in flight **1 → 2**; oracle **24.1 s / 6 fetches / 0 lines → absent**; invalid-JSON retries **1 → 0**. Coverage **9/10 non-CARE**, CARE empty, reason codes unchanged (`shortlist_truncated` only). Head after `git fetch Agaseeyyy`: feature = `Agaseeyyy/main` = parent `main` = code commit **`6c7cd709`**. DB `syllabus_catalog_prod_clone_20261103`; clones only; off-limits drafts never opened or written; no proposal applied. English.

## 1. Change set (one revertible code commit + this docs commit)

| File | Lines | Change |
|---|---:|---|
| `backend/src/modules/ai/references/topic-citation-planner.js` | +46/−15 | week-gap replay now drains `gapRounds` in bounded waves of `AI_JUDGE_CONCURRENCY` (1 = exact legacy sequence); `weekConcurrency`/`weekBatchElapsedMs` diagnostics + one `citation_timing` event |
| `backend/src/modules/ai/llm/parse-validate.js` | +103/−15 | scoped JSON-envelope repair (escape interior quotes) **after** control-char sanitization, before the strict `AI_INVALID_JSON` path; kill switch `AI_SECTION_JSON_REPAIR=false` |
| `backend/tests/ai-week-level-judge-concurrency.test.js` | +177 | peak in flight, atomic 2-call budget, input order, 429 retry+degrade, `=1` legacy |
| `backend/tests/ai-section-json-repair.test.js` | +94 | root-cause cases, zod still strict, kill switch, non-document rejection |
| `test-records/latency-phase1b/` | docs/artifacts | harness, three job/proposal receipts, `summary.json`, `cleanup.json` |

`git show --stat 6c7cd709`. Untouched: §112 byte-pinned criteria, verdict classes, K/32-call/4-min caps, §139/§140 rescue budget + 80 % gate, additivity, CARE, structured assessor output, frontend. `shared/` untouched.

### Week-level contract

- The **outer** loop was the serialiser (verbatim from `HEAD^`, `topic-citation-planner.js:1440`):
  ```js
  for (const round of gapRounds) {
    signal?.throwIfAborted();
    if (rescueBudget.remainingMs <= 0) { weekGapDiscovery.skippedReason = "total_budget_exhausted"; /* … */ break; }
    if (assessmentExhausted()) { /* …honest per-week gap… */ break; }
    const fixed = new Map([[round.item.topic.annotationKey, { stageKey: round.stageKey, book: round.books[0], books: round.books, limit: round.limit }]]);
    await reviewRetainedRound({ stageTags: [round.stageKey], round: "weekgap", replacementByItem: fixed,
      eligibleExtra: new Set([round.item]), batchWave: batchedWeekGap });
  ```
  Inside `reviewRetainedRound` (§113) `const waveSize = batchWave ? item.queue.length : Math.min(judgeConcurrency(), item.queue.length);` only widened **within one week**; because the caller awaited one whole week at a time, the scheduler saw one week's cases and stayed at `peakInFlight=1` (§142 measured, §139 caveat).
- New: `gapRounds` are admitted in waves of `judgeConcurrency()` (default 3, allowed 1–4). Each week keeps its isolated `stageKey`, `fixed` map and `eligibleExtra`; `Promise.allSettled` results are consumed **in input order**, so diagnostics, the first rejection and `skippedReason` stay deterministic. The shared scheduler still reserves all **32 calls / 4 minutes atomically**; on 429/timeout it retries once and degrades its slots to 1, and every queued week resolves to an honest verdict — nothing is dropped. The combined 45 s rescue cap and ≥80 % relaxed skip are checked at each wave boundary, so at most one in-flight wave can overshoot.
- Transparency: `weekGapDiscovery.weekConcurrency`, `.weekBatchElapsedMs`, and a `citation_timing` event: `Week-level judge batches (§143): 10 staged week(s) replayed in waves of up to 3 in 19042ms; assessor peak 2 in flight, 7/32 calls. …`
- `AI_JUDGE_CONCURRENCY=1` → one week per wave, scheduler peak 1 (proved live in L3).

### Task C root cause and fix

Raw diagnostic from `/tmp/opencode/backend-main.log` (owner run, lines 64–66):

```text
[ai/parse-validate] JSON parse error: Expected ',' or '}' after property value in JSON at position 21544 (line 1 column 21545)
[ai/llm-call] invalid JSON: finishReason=stop outputTokens=5727 maxOutputTokens=16000
[ai/llm-call] chunk attempt 0 failed in 38.5s (busy=false): AI returned invalid JSON
```

`finishReason=stop`, output 5,727 of 16,000 tokens → **not truncation, not a schema rejection**: a malformed JSON envelope (unescaped `"` inside a long HTML/rubric string terminates the JSON string early). No `maxOutputTokens` change was made (that would not address this cause and could dilute quality). Fix: after the existing control-char sanitization, a bounded (≤500 k chars) state-machine repair escapes only interior quotes, re-parses, and still runs the **same** zod schema; a failed repair falls through to the original `AI_INVALID_JSON` retry ladder (still bounded to one retry). The repair is logged with only a quote count and the original parse error — no payload is logged. `AI_SECTION_JSON_REPAIR=false` restores the strict pre-fix path. No live invalid-JSON attempt occurred in L1–L3, so the repair itself is unit-proven; the live win is that no blind retry was paid in these samples.

### Task A — oracle

Removed `EVIDENCE_ORACLE_ENABLED` from `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/.env` (symlinked into all worktrees); `CITATION_ASSUME_CONTEXT=true` retained. Backend `:5000` restarted via `setsid node server.js > /tmp/opencode/backend-main.log 2>&1 &`; PID **884247**, cwd parent `backend/`, `/proc/884247/fd/{1,2}` → that log, healthz **200**. Prod check: `EVIDENCE_ORACLE_ENABLED` lines **0**, `CITATION_ASSUME_CONTEXT` lines **1**, healthz **200**. Existing oracle-off byte-identity suite passes.

## 2. Tests

Focused offline suites run with `CITATION_ASSUME_CONTEXT=false EVIDENCE_ORACLE_ENABLED=false` (dotenv otherwise loads the owner's `.env`): **202/202 pass, 0 new failures**. `npx eslint` clean on all four changed source/test files.

| Suite | Result |
|---|---:|
| `ai-section-json-repair` (new, 8) | 8/8 |
| `ai-week-level-judge-concurrency` (new, 5) | 5/5 |
| `ai-topic-evidence-evaluation` (byte-pin) | pass |
| `ai-week-gap-discovery` | pass |
| `ai-citation-selection-refusals` / `ai-citation-overmatch-fix` | pass |
| `ai-citation-unified-chain` / `ai-scaled-citation-cap` / `ai-no-reviewable-changes-fix` | pass |
| `ai-phase1-latency` (§139/§140) | pass |
| `ai-evidence-oracle-integration` / `ai-evidence-oracle` (oracle-off unchanged) | pass |

Caveat reproduced: with the owner's flags loaded from `.env`, five legacy week-gap golden fixtures fail **identically on clean HEAD** (verified in a detached `ca726850` worktree with the same `.env`); they are flag-fixture mismatches, not regressions.

## 3. Live receipts — three clone runs, same §108 fill shape

Instruction (verbatim from §139/§142): “Fill every empty cell in Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section without changing existing content.” `mode=segment, auto=false`, four `includeKeys`, clone of seed `cmwvyts630001gxse9gqwv27z`; seed hash unchanged (`d22cea1c…`), all three clones deleted (`cleanup.json`). No key/credential appears in any artifact (credentials come from env only).

| Metric (s / count) | §142 owner | L1 `:5000` | L2 `:5000` | L3 `:5001`, `AI_JUDGE_CONCURRENCY=1` |
|---|---:|---:|---:|---:|
| Job | `49da64ef…` | `fae3d60e…` | `ab0bcb1a…` | `29bf81af…` |
| Proposal | `prop_180a19…` | `prop_fee983…` | `prop_2a1d2e…` | `prop_1584b3…` |
| **Wall** | **191.106** | **140.353** | **112.653** | **126.055** |
| plan / sections / citations / review / assemble | 12.4 / 74.2 / 102.0 / 0.2 / 2.0 | 12.4 / 43.6 / 77.2 / 0.3 / 3.1 | 9.5 / 36.7 / 62.5 / 0.2 / 3.2 | 13.1 / 34.1 / 71.5 / 0.3 / 4.8 |
| week-gap | 48.338 | 41.412 | 43.138 | 45.079 |
| relaxed pass | skipped (≥80 %) | skipped | skipped | skipped |
| oracle | 24.148 (6 fetch, 0 lines) | **absent (0 events)** | **absent** | **absent** |
| week-level wave | n/a (peak 1) | 3 / week, 19.0 s, peak 2, **7/32** | 3 / week, 21.1 s, peak 2, **9/32** | **1 / week, 21.9 s, peak 1, 8/32** |
| overall assessment | 15/32, 36.7 s cum., peak 1 | 14/32, 52 s cum., peak 2 | 16/32, 39 s cum., peak 2 | 16/32, 46 s cum., peak 1 |
| invalid-JSON retries | **1** (38.5 s discarded) | **0** | **0** | **0** |
| coverage / CARE | 9/10 non-CARE, CARE empty | 9/10, CARE empty | 9/10, CARE empty | 9/10, CARE empty |
| gap reasons | `no_supported_evidence`/`shortlist_truncated` | `shortlist_truncated` | `shortlist_truncated` | `shortlist_truncated` |

L1 vs L2 wall differs **19.7 %** (provider variance mainly in `sections`: 43.6 vs 36.7 s), which is why the variance repeat was used. Cited-week indices are byte-identical across L1/L2/L3 (`0,1,2,3,4,6,7,8,9,10`; row 5 = CARE absent; row 0 = retrieval `shortlist_truncated`). Judge verdicts rotate run-to-run, so per-week source counts are not byte-identical (§139 caveat). `weekGap` overshoot of the 45 s cap in L3 was 1.1 s (one in-flight wave), same honest event vocabulary. Full machine-readable receipts: `summary.json`, `L{1,2,3}-{job,proposal,events,summary,backend}.json/log`.

## 4. Deploy state

| Check | State |
|---|---|
| Code commit | `6c7cd709392fe1c232369e6fa26573d9ee11c413` |
| FF pushes | `ca726850..6c7cd709` to `Agaseeyyy/fix/concept-match-judge-tier` **and** `Agaseeyyy/main`; no force |
| Refs after `git fetch Agaseeyyy` | feature = remote main = parent `main` = `6c7cd709` |
| Parent checkout | FF-merged; pre-existing user modifications/untracked files untouched |
| Prod VPS | auto-deployed `6c7cd709`, `DIRTY=0`, `https://cspc-sam.agatech.dev/api/v1/book-lookup/healthz` **200** |
| Prod flags | assume **1** line, oracle **0** lines — unchanged |
| Local `:5000` | PID **884247**, fds → `/tmp/opencode/backend-main.log`, healthz **200**; assume `true`, oracle **absent** |
| Candidate `:5001` | PID 887283 started with `AI_JUDGE_CONCURRENCY=1` (verified in `/proc/887283/environ`); **stopped**, port free |
| Clones | 3 created, 3 deleted, seed unchanged |

## 5. Exact undo

1. **Code:** `git revert 6c7cd709` then FF-push to `fix/concept-match-judge-tier` + `main`; parent FF-pull; prod auto-deploys; restart local backend from parent `backend/` with `setsid node server.js > /tmp/opencode/backend-main.log 2>&1 &` and verify healthz 200. (Docs commit can stay.)
2. **No-revert live kill switches:** `AI_JUDGE_CONCURRENCY=1` (sequential week waves / scheduler peak 1) and `AI_SECTION_JSON_REPAIR=false` (strict invalid-JSON path). Both default off-fix only when explicitly set.
3. **Oracle undo:** re-add `EVIDENCE_ORACLE_ENABLED=true` to `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/.env` and restart `:5000` as above. Prod remains untouched.

## 6. Caveats

- No live invalid-JSON slip occurred in the three runs, so the repair is unit-proven only; the 38.5 s saving in L1/L2 is absence of a retry in those samples, not a guaranteed per-run saving.
- Peak was **2**, not 3, in L1/L2: the scheduler batches up to 10 cases/call and the wave admits 10 cases/week, so 10 weeks × 10 cases produce ~7–9 calls with at most 2 simultaneously in flight. The 3-slot ceiling is verified by unit tests and is not a target to max out.
- `citations` cumulative judge *request* time can exceed the owner run's while wall time drops (52 s vs 36.7 s in L1) — more parallel calls overlap; the reported judge/wave wall and call count are the latency signals.
- Week-level waves can overshoot the combined rescue cap by one wave (≤ one judge call), as before at week boundaries; the adaptive skip event reports it honestly.
- Candidate and local logs contain only `[llm-client]` timings and diagnostics — no prompt, payload or credential text.
