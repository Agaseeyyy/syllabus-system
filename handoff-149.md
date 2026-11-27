# Handoff §149 — causal ablation of the full/auto book-exclusivity leak

**Result: §148 RC1 confirmed and sharpened. 3 live clone runs; no production-code change; all instrumentation reverted with the worktree.**

## State

- Base/HEAD `d19b5181`; `fix/concept-match-judge-tier` = `Agaseeyyy/main` = parent `main` (0/0 after `git fetch Agaseeyyy`).
- Clone backend `:5001` stopped; instrumented git worktree deleted; 4 DB clones deleted; source draft `cmwyup06w0002x9senft5wi4n` hash `857b905f…6a0f1` unchanged; no proposal applied; parent `:5000` PID 8973 untouched; keys masked.
- Main-repo `backend/src` clean of ablation edits. Pre-existing `frontend/next.config.ts` + two log-file modifications left as found.

## Numbers

| Run | Job / proposal | Non-selected in final proposal |
|---|---|---|
| R1 (§148) | `a01d982a6850ec8a793a0c72` / `prop_d333dd953577472e40953b79` | 8 |
| A stage trace, rescue on | `e466db2503fc179ba8d98bcc` / `prop_759cccbb9c9bb2b9476a898f` | 6 |
| B rescue off | `da8b0a77714fb85dbe050ab4` / `prop_710ae9b11ee7f323a927bc06` | **0** |
| C rescue on + boundary probe | `4f803a14cb85b4c64e8f1cc0` / `prop_523ccbf9fafa68c6608302bb` | 6 |

- S1 raw model output: **0 citation lines in all 3 runs** (reference section and all LP cells empty).
- S2 main planner: A 3 selected / 0 non-selected; B 3 / 0; C 4 / 0.
- S3 week-gap: A first introduced 7 non-selected from a 62/62 non-selected pool; C first introduced 6 from 62/62. S4 relaxed (C only): +1 from a 255/255 non-selected pool.
- S5 fresh boundary: A saw 22 new lines with **no** `exclusiveBooks`/selected ids; C, when given them, flagged **14 new non-selected lines** (`wouldReject:true`) but still persisted 6 because reject was off — same as production.

## Verdict

- **Introducer:** rescue only. S3 is necessary (B: disabling it drops 6 → 0); S4 is an additional, run-dependent contributor (+1 in C, absent in A). Model and main discovery/planner are clean.
- **Boundary:** unguarded today, but would have caught every line (C). It is a persistence backstop failure, not the source.
- **RC1 status:** confirmed; sharpened from "full/auto bypasses the boundary" to "rescue introduces; unguarded boundary permits persistence".
- **Fix targets (not implemented):** (1) rescue exclusivity filter + `selectedBooks` pass at `topic-citation-planner.js:1371/1606`, `reference-postprocess.js:1150` — stops introduction; (2) exclusive output check in `persistFreshGenerationProposal` / call site `ai.service.js:1827` — fail-closed backstop with named-line 422. Both justified, distinct roles.

## Unproven / next

- Client UI POST body and sessionStorage value for the user's 10:48 run; exact row/field behind the user's 422; stage mix under other instructions; production deployment state; exact 422 field name for a shipped guard.
- Full receipts: `test-records/book-exclusivity-ablation/REPORT.md`.
