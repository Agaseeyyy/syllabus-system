# Handoff §142 — fill-empty 160 s challenge: exact-run phase breakdown

**Read-only analysis + docs/artifacts only.** No code/config/`.env` change, no restart, no apply, no user-draft write; off-limits drafts untouched. Head verified after `git fetch Agaseeyyy`: both worktrees + `Agaseeyyy/main` = `f208fa2b`. Full numbers: `test-records/fill-160s-breakdown/REPORT.md`, `job-49da64ef-trimmed.json`.

## Identified run

- **Exact logged run: draft `cmwvyts630001gxse9gqwv27z`, proposal `prop_180a199e9e1f18feac813e15` (request `4f95a722-…`), job `49da64ef279b6215aa58aa58`, 4 groups** (CAM/CQI `section_text`, CO/LP `section_rows`, all `freshGeneration=true`), `PROPOSED`, created **00:41:16 PHT 26-Nov** (DB raw UTC `16:41:16.85`, timezone-less column). Instruction inferred from `copilot-warnings.ts` + log `fillMissingRequested:true`: "Fill every empty cell … without changing existing content" (**INFERRED**, not persisted).
- The log is fresh (mtime 00:42:26 PHT; PID 846911, started 00:10:53, cwd parent backend, fd1/2 → `/tmp/opencode/backend-main.log`); its single generation POST/GET pair is this job, and a read-only GET returned the same **640,790-byte** job object. `phase_timing`/rescue events are in `jobStore.phases[]`/event ring, not stdout — recovered via that GET.
- The **76.5 s baseline** is a different run: `prop_e0ea4f108c7461c177e8e62c`, 21:15:12 PHT 25-Nov, 4 groups, wall never measured (socket-bound stdout, job unpersisted).

## Phase table — measured (seconds / % of 191.1 s wall)

| Phase | s | % |
|---|---:|---:|
| Wall 00:38:07.762 → 00:41:18.868 PHT | **191.106** | 100 |
| `plan` | 12.449 | 6.5 |
| `sections` (monolithic fill; attempt 0 failed 38.5 s invalid JSON, attempt 1 succeeded 35.1 s) | 74.150 | 38.8 |
| `citations` | **102.035** | 53.4 |
| ├ week-gap (10 weeks/49 candidates/0 timeouts, `total_budget_exhausted`) | 48.338 | 25.3 |
| ├ relaxed second pass | 0 (adaptive skip at 16:40:25Z) | 0 |
| ├ oracle (3 weeks, 6 fetches, 0 lines, 0 cache hits) | 24.148 | 12.6 |
| ├ judge (15/32 calls, 36.713 s cumulative, peak 1) | overlaps | — |
| `review` + `assemble` | 0.239 + 1.958 | 1.1 |
| UI poll lag ≤2 s (§137) outside job | est | — |

## Direct answers

- **Did the cap apply? YES.** 45,000 ms budget; week-gap ended 48,338 ms (+3.3 s in-flight overshoot), `total_budget_exhausted`, relaxed skipped by the ≥80 % gate with an honest `citation_reuse` event. Rescue **48.3 s** vs 76.5 s pre-cap (**−28.2 s**) and 46.1 s clone (+2.3 s).
- **Was it deployed code? YES.** Cap `ddb8c4ff` (22:17), phase-2 `82662442` (23:07), `f208fa2b` (00:09:41) all precede the 00:10:53 restart and 00:38 job; PID 846911 cwd is the `f208fa2b` tree containing `rescue-policy.js`; the run carries `phases[]`, adaptive events and 27 `[llm-client] total=` lines.
- **Where did the 160 s go / why no 30 s total win?** The 76.5 → 46.1 s claim was a **rescue-phase clone delta**, never total wall; the baseline wall was only estimated. Here rescue really dropped ~28 s, but **oracle added 24.1 s** (0 useful lines; `EVIDENCE_ORACLE_ENABLED=true` locally, absent on prod) and **sections spent 38.5 s on a discarded invalid-JSON attempt**, so wall stayed 191.1 s (the owner's "160 s" matches §137's *section-pass* estimate 130–160 s, not a measured total). Judges 36.7 s remain serialized (peak 1) because fill batches one call per week.
- **Next:** (1) unset `EVIDENCE_ORACLE_ENABLED` locally → deterministic ~24 s; (2) constrain/shorten the monolithic fill output → up to ~38 s on bad samples; (3) parallelize per-week judge batches → ~15–20 s. `AI_SECTION_CONCURRENCY` A/B does not apply to this monolithic fill route. Expected 191 → ~130–135 s; verify on a clone before changing defaults.

## State

Docs-only commit on top of `f208fa2b`, FF-pushed to `Agaseeyyy/main` and FF-merged into parent `main`; pre-existing untracked/modified user files untouched; backend PID 846911 and prod left as found.
