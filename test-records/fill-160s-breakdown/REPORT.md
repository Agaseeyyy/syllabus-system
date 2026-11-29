# Fill-empty 160 s challenge — exact-run phase breakdown (read-only)

**No code/config/`.env` change, no restart, no draft writes/applies, no user-draft access.** DB `syllabus_catalog_prod_clone_20261103` (read-only queries), job read via read-only `GET /api/v1/ai/generate-syllabus/:jobId`. All user drafts in the §141 off-limits list were untouched. Head verified after `git fetch Agaseeyyy`: both worktrees + `Agaseeyyy/main` = `f208fa2b`.

> **Timezone rule used throughout:** `syllabus_ai_update."createdAt"` is `timestamp without time zone` and Prisma writes the **UTC** wall clock into it. My `psql` session is `Asia/Singapore` (+08, same as PHT) and does not shift a timezone-less value on display. Therefore raw `16:41:16.85` = **00:41:16 PHT, 26 Nov 2026**. This matches the fresh `/tmp/opencode/backend-main.log` (last write 00:42:26 PHT) and closes the apparent "no run in the last 4 hours" gap.

## 1. Identified run(s)

| Role | Draft | Proposal | Job | Created (PHT) | Shape | Status |
|---|---|---|---|---|---|---|
| **Exact logged run (measured)** | `cmwvyts630001gxse9gqwv27z` | `prop_180a199e9e1f18feac813e15` (request `4f95a722-…`) | `49da64ef279b6215aa58aa58` | **2026-11-26 00:41:16** (raw UTC `16:41:16.85`) | **4 groups**, all `REGENERATE` / `freshGeneration=true`: CAM, CQI (`section_text`), CO, LP (`section_rows`); LP group carries `weekGapDiscovery`, `relaxedSecondPass`-skip, `assumeContext`, `referenceReview`, `searchStats` | `PROPOSED` |
| Baseline behind the "76.5 s" (not in fresh log) | `cmwvyts630001gxse9gqwv27z` | `prop_e0ea4f108c7461c177e8e62c` (request `c5c689b7-…`) | not persisted | 2026-11-25 **21:15:12** (raw `13:15:12.06`) | 4 groups, `weekGapDiscovery` + `relaxedSecondPass` + `assumeContext` | `PROPOSED` |

Instruction is not persisted in `syllabus_ai_update`. From `frontend/src/modules/syllabus/utils/copilot-warnings.ts` + log line 24 (`fillMissingRequested:true`, `fillMissingKeys:[course_outcomes, learning_plan]`, `includeKeys:[CAM,CQI,CO,LP]`, `requestedConcepts:["ASSESSME","MEASURES"]`): the run is the **"Fill every empty cell … without changing existing content"** action, inferred wording "Fill every empty cell in Course Outcomes, Learning Plan, IX. COURSE ASSESSMENT MEASURES and 1 other section …". Label **INFERRED**, not measured.

**Owner's "160 s" does not match the exact run.** Measured job wall is **191.1 s** (00:38:07.762 → 00:41:18.868 PHT); phase sum 190.831 s. The only documented ~160 figure is §137's *estimate for the 9 sequential section passes* (`est 130–160 s`), i.e. a phase estimate, not a total. Baseline run `prop_e0ea4f10` has no wall measurement at all (§138: socket-bound stdout, job ID unpersisted, "est >130 s"). Both are labelled below.

## 2. Log freshness / provenance

- `/tmp/opencode/backend-main.log`: birth 11-24 23:56, **mtime 2026-11-26 00:42:26 PHT**, 227 lines / 18,044 bytes.
- PID **846911** (`node server.js`), started **00:10:53 PHT**, PPID 1; `cwd=/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`; `exe=n22.23.1`; `/proc/846911/fd/{1,2} -> /tmp/opencode/backend-main.log` (opened 00:11). Fresh.
- Log contains exactly one `POST /api/v1/ai/generate-syllabus` (line 18, 202 in 509 ms) → job `49da64ef…`; final `GET …/49da64ef… 200, 640790 bytes` (line 215). My read-only GET returned **640,790 bytes**, byte-identical size — exact-run confirmation.
- No `phase_timing`/`phases[]` text lines in stdout by design: `phase-timing.js` emits job events, and `ai.controller.js:77-81` maps them into `jobStore.phases[]` + the event ring. They are recovered from the live job object below.

## 3. Phase table — exact run (all MEASURED from `phases[]` / job events)

| Phase | Seconds | % of 191.1 s | Evidence |
|---|---:|---:|---|
| Wall (first event → `done`) | **191.106** | 100 | 16:38:07.762Z → 16:41:18.868Z |
| `plan` (route=fill) | 12.449 | 6.5 | phases[] / `phase_timing` |
| `sections` (monolithic fill call, route=fill) | **74.150** | 38.8 | log: chunk attempt 0 **failed 38.5 s** (invalid JSON, `outputTokens=5727`), attempt 1 **succeeded 35.1 s** |
| `citations` (route=fill) | **102.035** | 53.4 | phases[]; contains week-gap, oracle, judges |
| ├ week-gap discovery | **48.338** | 25.3 | `weekGapDiagnostics`, 10 weeks / 49 candidates / 0 timeouts, `skippedReason=total_budget_exhausted` |
| ├ relaxed second pass | **0.000** | 0 | adaptive event 16:40:25.390Z: skipped at ≥80 % of cap after week-gap 48,338 ms of 45,000 ms |
| ├ evidence oracle | **24.148** | 12.6 | `evidence_oracle_diagnostics`: enabled, 3 weeks, **6 fetches**, 0 cache hits, **0 lines**; `EVIDENCE_ORACLE_ENABLED=true` locally |
| ├ judge assessment | **36.713 cumulative** | (overlaps) | `citation_timing`: 15/32 calls, **peak 1 in flight** |
| ├ discovery batches | 8,477 ms wall | (overlaps) | `citation_timing` (8 requests / 24.674 s path: title 8.393, vector 14.547) |
| ├ assume-context | 3 weeks / 4 sources accepted | (overlaps) | `citation_reuse` 16:41:16.624Z; `CITATION_ASSUME_CONTEXT=true` |
| `review` | 0.239 | 0.1 | phases[] |
| `assemble` | 1.958 | 1.0 | phases[] |
| UI poll lag | ≤2 | (outside job) | §137 measured frontend 2 s sleep before each poll; no exact-run poll timestamp |

**Rescue total (week-gap + relaxed) = 48.338 s + 0 = 48.3 s.** Compare: **76.5 s** pre-cap (baseline `prop_e0ea4f10`, measured from metadata) and **46.1 s** post-cap clone (§139 L1). Delta vs baseline: **−28.2 s**; vs clone: **+2.3 s**. The cap **FIRED**: 45,000 ms budget, week-gap ended at 48,338 ms (≈3.3 s overshoot — one in-flight batch finishes at a week boundary), `total_budget_exhausted`, relaxed honestly skipped with an audit event. No silent truncation.

## 4. Deploy check — YES, deployed code

- `git fetch Agaseeyyy` (just run): `HEAD`, `main`, `fix/concept-match-judge-tier`, worktree `/home/agaseeyyy/Documents/projects/personal/syllabus-system`, and `remotes/Agaseeyyy/main` **all `f208fa2b`**.
- Cap commit `ddb8c4ff` (2026-11-25 22:17 PHT), phase-2 `82662442` (23:07), final `f208fa2b` (2026-11-26 00:09:41) all precede backend restart 00:10:53 and job start 00:38:07.
- PID 846911 cwd is the parent worktree backend at `f208fa2b`; `src/modules/ai/references/rescue-policy.js` exists there (quoted defaults: `DEFAULT_TOTAL_BUDGET_MS = 45000`, `RELAXED_TRIGGER_FRACTION = 0.8`).
- Run itself carries post-deploy fingerprints: adaptive rescue event, `total_budget_exhausted`, `phases[]`/`phase_timing`, and 27 `[llm-client] total=…` stdout lines (instrumentation added in `ddb8c4ff`). **Not a pre-deploy run.**

## 5. Reconciliation — direct answer

**No, total wall did not drop by ~30 s.** The 76.5 → 46.1 s figure was always a **rescue-phase-only** delta on a clone against a baseline whose wall was *estimated*, not a total-wall promise. In this exact run the cap worked: rescue fell 76.5 → **48.3 s** (−28 s). But total wall was **191.1 s** (owner-reported 160 s is unverified; closest source is §137's 130–160 s *section-pass* estimate), because the saved rescue time was consumed elsewhere:

1. **Oracle 24.1 s** — 6 fetches, 0 lines retrieved — inside `citations`; this is ~86 % of the 28 s rescue saving and was absent from the §137 baseline (≤0.4 s, 0 fetches). Flag is local-only `EVIDENCE_ORACLE_ENABLED=true`; §139 notes prod does not set it.
2. **Sections 74.2 s**, of which **38.5 s** was a discarded invalid-JSON attempt (monolithic fill call, `outputTokens=5727`, parse error at position 21544) before the 35.1 s success. Provider/parse variance, not the rescue path.
3. **Judge 36.7 s cumulative, peak 1 in flight** — fill route batches one assessment call per week, so `AI_JUDGE_CONCURRENCY=3` does not widen it.
4. `plan` 12.4 s + `review`/`assemble` 2.2 s + ≤2 s poll lag are small and stable.

So the phase mix is: **citations 53 %** (week-gap 25 %, oracle 13 %, judges overlapping), **sections 39 %**, plan 7 %, tail ~1 %. A 28 s rescue win against a 191 s wall is a **15 % total** lever at best, and the oracle nearly cancels it.

## 6. Recommended next step

Cap is not the problem — it fired and delivered ~28 s. Attack in this order:

1. **Oracle 24.1 s** (12.6 % of wall, 0 useful lines): run fill with `EVIDENCE_ORACLE_ENABLED` unset locally (prod already has it absent) → deterministic **~24 s** saving with no verdict change (oracle contributed 0 lines; §139 clone already proved parity). Measure against this run's 191.1 s.
2. **Invalid-JSON retry 38.5 s** (20 % of wall): constrain/shorten the monolithic fill output (structured output or lower `maxOutputTokens` with chunked fill) to remove the failed attempt → up to **~38 s** on unlucky samples.
3. **Judge 36.7 s / 15 calls, peak 1**: raise per-week batch concurrency on the fill route (the global `AI_JUDGE_CONCURRENCY=3` is unused there); realistic **~15–20 s**, keep the 32-call/4-min budget.
4. Section concurrency (`AI_SECTION_CONCURRENCY`) does **not** apply to this monolithic fill route; do not count its §141 A/B numbers here.

Expected if 1+2 land: 191.1 → ~130–135 s, with the rescue cap already contributing its 28 s. Re-run on a clone and compare `phases[]` before changing defaults.

## 7. Artifacts

- `job-49da64ef-trimmed.json` — phases, all 22 job events, week-gap diagnostics header, proposal 4-group shape (trimmed from the 640,790-byte read-only GET).
- `REPORT.md` — this file.
- `handoff-142.md` (repo root) — one-paragraph handoff.
