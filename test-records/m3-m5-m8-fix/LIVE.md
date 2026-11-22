# Live verification — TEST FIXTURE ONLY (2026-11-22)

Fixture draft `cmwqta2ul000330set2w3n4lm` (live DB snapshot with current `updatedAt` 2026-11-21T20:00:13.165Z; static matrix snapshot's `updatedAt` was stale, so the live snapshot is used as the baseline). DB `syllabus_catalog_prod_clone_20261103`. No proposal was applied; user drafts untouched. Backend restarted from THIS worktree (`.../syllabus-system-book-selection/backend`, verified via `/proc/<pid>/cwd`) so the new code was live; frontend :3000 unchanged. Runs used: **6 of 8** (L1-L6).

## L1 — M3 replay (PASS)
- job `bd5e48a2d6639aa070c87714`, proposal `prop_062326cb65561b620d98dec6`
- Instruction: `Add reference citations for Weeks 6-7 in the Learning Plan.` (segment `learning_plan`, no books)
- `citation_plan: 1 complete, 0 partial, 0 without support, 0 uncovered`; no `clarification`, `requiresClarification:false`
- Mapping row 3 (Weeks 6-7): source `cmu1poagp0c6lf18kcsys135p` / **Case studies in needs assessment**, status `complete`, `method: semantic_judgment`, citation rendered in the cell. No zero-match question was produced, so the old "selected book" mislabel could not surface.

## L2 — M5 replay (PASS)
- job `aa225c72025fe9033d7d94dd`
- Instruction: `Improve the academic tone of the course outcomes and add references for Weeks 6-7 in the Learning Plan.` (segment `course_outcomes` + `learning_plan`, no books)
- Terminal `failed` with `reasonCode: INVALID_PLAN`, **`requiresClarification: true`**, actionable prompt: "The combined request could not be validated for course_outcomes and learning_plan. No content changed. Try one section at a time, or rephrase the instruction."
- `clarificationKind: null` — prompt-only clarification (minimal UI path). No `clarificationAction`; raw model prose never exposed.

## L3 — M8 replay (PASS)
- job `43d9ee6055e63bb2beefa34c`, proposal `prop_98042d7dd2dccbe0b644080f`
- Instruction: `Regenerate the Learning Plan.` (segment `learning_plan`, no books)
- 13 rows in / 13 rows out; all `time_frame`s present in the same order.
- **0 `_rowId` changes** (baseline ids preserved on all existing rows); 0 populated core cells blanked; Week 17 `content_area` (417 chars) and `desired_learning_outcomes` (372 chars) preserved byte-identically, `_sdgMapping` preserved.
- `referenceMapping` has 10 entries (Weeks 10/17/19 legitimately absent: empty references before and after). Every mapping `rowId` equals `changes[mapping.rowIndex]._rowId`.
- References changed on 9 rows (legitimate regeneration); blank references stayed blank where empty. Full diff: `L3-M8-rowdiff.json`.

## L4 — M4 regression (PASS)
- job `d137a3be77122d179590525b`, proposal `prop_28c63e0cf19028d2ae40d0f2`
- Case Studies selected (exclusive), instruction `add reference citation for week 6-7 in the learning plan.`
- `1 complete`, source **Case studies in needs assessment**, no clarification.

## L5 — M9 regression (PASS)
- job `d87ab263f9adca40def5b20b`, proposal `prop_4310750b315953ee4004dd85`
- Full mode, no books, same instruction. `1 complete`, source **Evaluating research** (judge variance: a different verified book than the earlier matrix run; still a supported bounded citation). No clarification.
- The poll cookie expired mid-run (401); the job was re-polled with a refreshed session, not resubmitted.

## L6 — M10 guard control (PASS)
- job `a983991410925300139314aa`
- Full-mode section-only conflict still yields `requiresClarification: true` with `clarificationKind: full_mode_conflict` and the original message. M5's change did not alter this structured path.

## Artifacts
`L*-payload.json`, `L*-submit.json`, `L*-poll-latest.json`, `L*-job.json`, `L*-proposal.json`, `L3-M8-rowdiff.json`, `cookies.txt`, `fixture-live-draft.json`, `live-run.cjs`, `refresh-login.mjs`.

## Caveats
- M5 is prompt-only: the terminal exposes an actionable clarification prompt, but no new `invalid_plan` card/button. Clients that understand only structured cards still show the plain-text ask; no UI change was required.
- Judge variance: L1/L4/L5 verdicts (which book is supported) come from the live model and are not byte-deterministic; tests assert structure/honesty, not a specific book.
- No screenshots were captured: terminal payloads and the row-diff JSON are the stronger, inspectable evidence for this headless verification.
