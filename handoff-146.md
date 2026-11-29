# Handoff §146 — Live Citation Progress

## State

- Branch `fix/concept-match-judge-tier` at `2708e3a1` + code commit `8192dd8f`, docs commit `61d2e8ae` (this file and `test-records/citation-progress/REPORT.md`), plus a deploy-state docs follow-up. All FF.
- `Agaseeyyy/main` and parent `main` = `61d2e8ae`; local `:5000` PID 980357 healthy; prod healthz 200 after auto-deploy.
- `main` and `Agaseeyyy/main` were confirmed equal to `2708e3a1` before work; all updates are FF-only.
- Parent backend on `:5000` (PID 951101) was never modified; candidate backend on `:5001` used for live proof and is stopped.
- Clones `citation_progress_L1/L2` were deleted; seed `cmwvyts630001gxse9gqwv27z` hash unchanged.

## What shipped

Observability only, on the existing job-progress/2 s polling channel:

- `backend/src/modules/ai/references/citation-progress.js` — state machine; `AI_CITATION_PROGRESS` default true, read per call; 1 s emit bound; ordered-prefix contract; all calls try/catch-wrapped.
- `ai.service.js` creates one reporter for the single-call path and threads it as `onProgress` through `baseCitationArgs`; chunked/full call sites untouched.
- `reference-postprocess.js` forwards it into `planWeeklyCitations` options.
- `topic-citation-planner.js` stages real week labels from its own requirements, advances weeks on §143 waves/round endings, and closes with `Finalizing references`.
- Frontend unchanged: `ProcessingStepProgress` already renders all steps with checkmarks before `activeStep` and one spinner at `activeStep`.

## Proof

- 9 / 11 / 10 distinct live progress states (target ≥3); real week labels `Week 1` … `Weeks 17 – 18`; stage states `Planning citations` and `Searching catalog` observed in every run; `Finalizing references` captured in L2.
- Kill switch false: 3 states total, only the legacy `section` spinner — byte-identical old behavior.
- Coverage 9/10 complete with empty CARE and 14/32 judge calls, matching pre-change runs; wall 103.2 s on the repeat vs. 112.7–140.4 s baseline range.
- Zero new test failures; eslint clean. The 5 `ai-week-gap-discovery` failures are pre-existing under `CITATION_ASSUME_CONTEXT=true` (identical on clean HEAD) and pass with that flag off on both trees.

## Exact undo

`git revert <code-commit>`; or set `AI_CITATION_PROGRESS=false` and restart the backend for an immediate byte-identical legacy path.

## Watch list

- If a week list is large, the banner grows vertically (all steps rendered by design). No redesign was in scope.
- During provider slowness, a 1000 ms rate limit can defer a stage/week transition by up to one poll interval; the finalizing emit is forced.
- Do not reintroduce async citations or an SSE transport — this fix deliberately rides the job-progress channel only.

Full evidence: `test-records/citation-progress/REPORT.md` and the `*-progress.json`, `*-job.json`, `*-events.json`, `*-summary.json`, `cleanup.json` artifacts there.
