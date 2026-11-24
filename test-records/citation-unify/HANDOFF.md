# §114 — Handoff (next free section; §108–§113 taken)

## What shipped

One revertible code commit `58f4f36f` on `fix/concept-match-judge-tier` + this docs record. The §108 fill-empty card now reaches the same rescue chain as assisted full/auto, the non-assisted scoped week add and §103 empty-instruction runs: **§66 week-gap (K=5 + §102 evidence bundle) → legacy component sweep → §113 relaxed pass**. Section-regeneration (replacement) and selected/exclusive-book runs keep their existing paths; capability gates are unchanged.

## Files

- `backend/src/modules/ai/ai.service.js` — fill facet flag (`:1853-1865`)
- `backend/src/modules/ai/generation/reference-postprocess.js` — shared empty-row scope + `unifiedRescue` (`:978,1086-1097,1150-1159`)
- `backend/src/modules/ai/references/topic-citation-planner.js` — scaled chain, batching, cap-at-acceptance, honest gap reason (`:71-80,635-641,843-845,859-871,1154-1175,1325,1771-1778`)
- `backend/tests/ai-citation-unified-chain.test.js` — 9 focused tests

## Gate table / evidence

`PHASE-0-TRACE.md` (before) and `REPORT.md §1` (before→after), `REPORT.md §4` (U1–U6 live matrix with job/proposal ids and verbatim per-week citations).

## Rollback

- Primary: `git revert 58f4f36f` — removes the unified flag, scaling, batching, cap-at-acceptance and honest-reason refinement, plus the 9 tests. Docs commits may stay.
- Instant kill switch (default-on): set `CITATION_UNIFIED_CHAIN=false` and restart the backend. The §66 defaults (3 weeks / 20 s / wave-of-2) return; §102/§113, §112 criteria and the 32-call cap are untouched.
- `WEEK_GAP_MAX_WEEKS=0` independently disables the whole week-gap/relaxed phase, as before §66.

## Deploy — completed and verified

1. `git fetch Agaseeyyy` before each commit and before push; fetched tip `4ba79453` each time, nothing to integrate. Path-scoped `git add` only.
2. Feature branch and `Agaseeyyy/main` pushed clean FF `4ba79453..def252da`, **no force**; `ls-remote` confirms both at `def252da`.
3. Local parent `main` regular (non-FF) merge → `bdd8e540`; pre-existing user changes untouched. Worktree `def252da` / remote `def252da` / parent `bdd8e540` (extra merge commit).
4. `:5001` candidate (PID 153196) stopped. `:5000` PID `115140` verified via `lsof`, killed, restarted from the **parent** backend dir as PID **158815**; `/proc/158815/fd/{1,2}` both → `/tmp/opencode/backend-main.log`; ONE `/api/v1/book-lookup/healthz` → **200**.
5. No migrations, no `ai_config`, schema or template writes; no applies; no user-draft writes.

## Demo guidance

- **Best evidence of the fix:** run the §108 card exactly as U1b — `mode:"segment"`, `auto:false`, `includeKeys:["course_outcomes","learning_plan"]`, instruction `Fill every empty cell in Course Outcomes and Learning Plan without changing existing content.` Expect `citationDiagnostics`, a `Week-gap targeted discovery … 10 still-empty week(s)` event, three `Relaxed second-pass discovery …` events, 7 cited weeks, CARE untouched, ≤3 cites/week.
- **Do not demo U5 as a refusal** (see `REPORT.md` C1). **Do not promise 11/11** on `cmwv2rcwh…` (C2).
- Additivity is proven by U3 (IT 101 populated clone, 13/13 cells byte-identical) and test 8.

## Out of scope / follow-ups

- (W3) full-regenerate + add ownership conflict (`ai.service.js:1251-1256`) — unchanged, still blocked by clarification.
- (W1) "every week" wording still routes variably between fill-missing and section-regeneration; no classifier change made.
- Gap-reason label for judged-but-capacity-limited weeks (`shortlist_truncated` vs `no_supported_evidence`) — deferred (C3).
