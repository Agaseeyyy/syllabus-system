# LIVE CITATION PROGRESS — §146 record

Numbers-first. English. Observability only: no SSE, no async citations, no decision/cap/output change.

## Result

| Metric | Value |
|---|---|
| Distinct citation progress states (live, flag default on) | **9 / 11 / 10** across three §108 fill runs (target ≥3) |
| Real week steps surfaced | 14 in-scope weeks (`Week 1` … `Week 19`), deduped, ordered |
| Emitted states per run | 1 phase-open + 2 stage transitions + 5–7 week/wave states + 1 finalizing + 1 legacy end reset |
| Update bound | 1000 ms minimum between repeated emits; 1 forced emit per stage transition and phase close; 1 per week-gap round/wave |
| `done` prefix / `total === steps.length` / one active step | held by every observed and unit-tested state |
| Kill switch `AI_CITATION_PROGRESS=false` | live run: **3** states total (`null`, `section` spinner, `section` done) — zero citation states |
| Wall time vs. pre-change baseline | baseline 112.7–140.4 s; change 103.2 / 125.7 / 165.1 s (repeat 103.2 s within baseline; 165.1 s was provider variance) |
| Citations phase vs. baseline | baseline 62.5–77.2 s; change 60.9 / 65.4 / 90.3 s |
| Coverage | 9/10 complete, 1 unavailable, CARE empty — identical to baseline (10 mappings, 12 week rows) |
| Judge calls | 14/32 (baseline 14–16/32); §143 waves of 4 × 10 staged weeks, peak 2 in flight |
| New test failures | **0** (5 pre-existing env-driven week-gap failures, identical on clean HEAD) |
| eslint | clean on all changed files |

## Threading path (file:line)

1. `backend/src/modules/ai/ai.service.js:56` imports `createCitationProgressReporter`.
2. `:2076` creates one reporter per single-call run (null when disabled / no `onProgress`).
3. `:2095` adds it to the single-call `baseCitationArgs` as `onProgress` — no key at all when disabled.
4. `:2171` opens the phase (`start()`) before the assisted/legacy planner runs.
5. `backend/src/modules/ai/generation/reference-postprocess.js:978` accepts `onProgress`; `:1166` passes it into `planWeeklyCitations` options.
6. `backend/src/modules/ai/references/topic-citation-planner.js:508` receives it; `:557-567` stages real week steps and closes planning; `:1470` / `:1519` mark week-gap weeks done (skip/complete, one per round); `:2042` finalizes all weeks; `:2394` closes the phase.
7. `backend/src/modules/ai/references/citation-progress.js` owns the state machine. The controller already writes `onProgress` into `jobStore` (`ai.controller.js:61`), the UI already polls the job every 2 s (`use-draft-syllabus-ai.ts:478`) and renders all steps via `ProcessingStepProgress` (`ai-copilot-panel.tsx:379`). Frontend untouched.

Chunked/full call sites do **not** pass a reporter, so they keep their existing per-chunk progress with zero cross-chunk thrash.

## Status contract

- `steps = ["section", "Planning citations", "Searching catalog", ...realWeekLabels, "Finalizing references"]`
- `done` is always an ordered prefix of `steps`; `current = steps[done.length]` (or `null` at the end); `total === steps.length`.
- Week labels come from the planner's own `weekGapWeekRef(requirement)` (`weekText`, e.g. `Week 2 – 3`), deduped; weeks excluded by the CARE/classification gate are marked done at staging because no work will happen for them; week-gap weeks are marked done when judged, skipped or budget-exhausted; all in-scope weeks are done before finalization.
- Every reporter call is wrapped in `try/catch`; a throwing `onProgress` cannot change a plan or fail a run. No timers, no post-return emits.

## Live progress sequence (candidate :5001, §108 fill, clone L1)

Timestamps are `+ms` from submit. Step list is the 16-step set:
`section | Planning citations | Searching catalog | Week 1 | Week 2 – 3 | Week 4 | Week 5 – 6 | Week 7 – 8 | Week 9 | Week 10 - 11 | Week 12 | Week 13 – 14 | Week 15 – 16 | Weeks 17 – 18 | Week 19 | Finalizing references`.

| +ms | state |
|---|---|
| 11,283 | `section` spinner (legacy generation state) — 4 steps not yet staged |
| 61,340 | `current="Planning citations"`, `done=["section"]`, 4-step stage list |
| 63,422 | `current="Searching catalog"`, `done=["section","Planning citations"]`, 16 steps |
| 89,421 | `current="Week 1"`, done prefix length 3/16 |
| 94,688 | `current="Week 10 - 11"`, done prefix 9/16 |
| 95,736 | `current="Week 13 – 14"`, done prefix 11/16 |
| 99,851 | `current="Weeks 17 – 18"`, done prefix 13/16 |
| 122,591 | legacy end reset `{steps:["section"],done:["section"],current:null,total:1}` |

L2 (165.1 s run) additionally captured `current="Finalizing references"`, done prefix 15/16 at +160,749 ms, immediately before the end reset. L2 repeat (103.2 s) captured the same stage/week sequence. Full JSON: `L1-progress.json`, `L2-progress.json`, `L2-repeat-progress.json`.

## Update bounds

- `MIN_EMIT_INTERVAL_MS = 1000` (reporter:21/52). Only phase-open, planning→searching transition and phase-close force an emit; the two transitions are ~2 s apart in live data (e.g. 61,340 → 63,422 ms).
- One `weekDone` per week-gap round; waves are consumed in input order so the prefix never jumps backwards.
- Identical or already-suppressed states are deduped by `(steps, done.length)` key.
- No emits after `finish()`; the only later progress write is the pre-existing end-of-service `section` reset.

## Kill-switch proof

- Unit: `AI_CITATION_PROGRESS=false` ⇒ `createCitationProgressReporter()` returns `null`; `planSectionReferenceCitations` passes `onProgress: null`; zero calls; the `section` progress object is untouched.
- Live (candidate restarted with `AI_CITATION_PROGRESS=false`, clone L1): `L1-off-progress.json` has exactly 3 states — `null` at +783 ms, `{steps:["section"],done:[],current:"section",total:1}` at +10,699 ms, and `{steps:["section"],done:["section"],current:null,total:1}` at +102,041 ms. No citation step, week label or extra state appeared.
- Flag is read per call (reporter:25), never cached across runs; default true when unset.

## Tests

| Suite | Result |
|---|---|
| `tests/ai-citation-progress.test.js` (new, 9 tests) | 9/9 pass |
| `ai-topic-evidence-evaluation`, `ai-citation-selection-refusals`, `ai-citation-overmatch-fix`, `ai-citation-unified-chain`, `ai-scaled-citation-cap`, `ai-no-reviewable-changes-fix`, `ai-phase1-latency`, `ai-decline-citation-cascade`, `syllabus-apply-stored-defaults` | pass |
| `ai-week-gap-discovery` | 5 failures with `CITATION_ASSUME_CONTEXT=true` — identical on clean HEAD `2708e3a1`; 0 failures on both trees with the flag off (env-driven, not a regression) |
| `npx eslint` on all 5 changed backend files + new test | clean |

New tests cover: prefix/total/current invariant, real week labels + dedup + skipped weeks, bounded emit count, no post-finish emits, throwing callback, threading through `planSectionReferenceCitations` → planner, kill switch, byte-identical output on/off with a fixed fixture, and a real offline planner emitting the row's actual week label.

## Wall / coverage parity

| | baseline (pre-change, latency-phase1b) | this change |
|---|---|---|
| Wall (ms) | 140,353 / 112,653 / 126,055 | 125,730 / 165,107 / **103,156** (L2 repeat) |
| Citations phase (ms) | 77,228 / 62,506 / 71,484 | 60,894 / 90,335 / 65,415 |
| Judge calls | 14 / 16 / 16 of 32 | 14 / 14 / 14 of 32 |
| §143 wave size | 3 / 3 / 1 | 4 (`AI_JUDGE_CONCURRENCY=4`), peak 2 in flight |
| Coverage | 9 complete + 1 uncovered, 10 mappings | 9 complete + 1 unavailable, 10 mappings, CARE empty |
| Oracle | absent | absent |

165.1 s exceeded the baseline max by 17 %, so the required L2 repeat was run: 103.2 s, within baseline variance; citations phase 65.4 s. No L3 needed.

## Environment / safety

- Repo branch `fix/concept-match-judge-tier`, HEAD `2708e3a1` (revert); fetch confirmed `main` = `Agaseeyyy/main` = HEAD; FF-only throughout.
- Candidate server on `:5001` only (stopped after verification); parent `:5000` PID 951101 untouched, healthz 200 throughout.
- Flags kept: `CITATION_ASSUME_CONTEXT=true`, `AI_JUDGE_CONCURRENCY=4`; oracle, `AI_ASYNC_CITATIONS`, `AI_ASSISTED_FILL` absent. `AI_CITATION_PROGRESS` unset for the fix runs; set false only for the kill-switch run.
- DB `syllabus_catalog_prod_clone_20261103`; only clones `citation_progress_L1/L2` created; both deleted (`cleanup.json`); seed hash `d22cea1c…` unchanged; no user draft, schema, migration or `ai_config` touched.
- No proposal applied. No key/credential written to artifacts; cookie jar lives in `/tmp/opencode`.

## Deploy state

| Step | State |
|---|---|
| Code+tests commit | `8192dd8f` — `feat(ai): report live citation phases on the job-progress channel` |
| Docs commit | `61d2e8ae` — `docs(record): §146 live citation progress report, handoff and live receipts` |
| FF push feature | `Agaseeyyy/fix/concept-match-judge-tier`: `2708e3a1 → 61d2e8ae` |
| FF push `Agaseeyyy/main` | `2708e3a1 → 61d2e8ae` |
| FF-merge parent | `/home/agaseeyyy/Documents/projects/personal/syllabus-system` `main` = `61d2e8ae`, tracking `Agaseeyyy/main` |
| Local `:5000` | restarted from parent code with the verified `setsid nohup … & disown` pattern; PID 980357; `GET /api/v1/book-lookup/healthz` = 200 |
| Prod auto-deploy | push to `Agaseeyyy/main` triggered deploy; `https://cspc-sam.agatech.dev/api/v1/book-lookup/healthz` = 200 (first probe 502 during rollout, second 200) `{"ok":true,"status":"healthy"}` |
| Candidate servers | `:5001` stopped; only parent `:5000` remains |

## Exact undo

1. Code: `git revert <code-commit>` on the branch, then FF push/merge as appropriate.
2. Runtime, without redeploy: set `AI_CITATION_PROGRESS=false` and restart the backend — byte-identical legacy `section` spinner returns.

## Caveats

- The 14-week step list is intentionally verbose: `ProcessingStepProgress` lists every step, no redesign was made. Each row truncates long labels.
- `current` is a field in the job contract but the panel derives its active index from `done.length`; both are kept consistent, so one spinner is always at the first unfinished step.
- Week granularity is honest but coarse for the early search rounds: individual weeks advance when their final verdict is known (usually the §143 replay), not on each catalog query. Stage steps cover the earlier work.
- Live progress was verified via 1 s polling of the existing job endpoint; no screenshot was captured. The UI component was reviewed and reused unchanged.
