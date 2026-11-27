# Handoff §148 — book-exclusivity leak + empty-draft LP 422 (diagnosis only)

**Result: 2 root causes proven, 1 unproven. Zero production-code changes.** Full numbers/receipts: `test-records/book-exclusivity-empty-diag/REPORT.md`.

## State

- Base `c53551f0`; `fix/concept-match-judge-tier` = `Agaseeyyy/main` = parent `main` (0/0 after `git fetch Agaseeyyy`); docs-only FF push to feature + `Agaseeyyy/main`, parent `main` FF-merged.
- Parent backend `:5000` PID 8973 healthz 200 and never used for writes; clone backend `:5001` stopped; 3 clones (`EXCLDIAG-R1/R2/R3`) deleted; source draft `cmwyup06w0002x9senft5wi4n` hash `857b905f…6a0f1` unchanged; no proposal applied; keys masked.
- Clone-only instrumentation (`reference-postprocess`/`topic-citation-planner`/`fresh-generation-proposal` logs) existed solely in `/tmp/opencode/book-diag/backend`; that tree is deleted. Production source has no diagnostic strings. Flags unchanged.

## Proven

1. **Full/auto bypasses exclusivity.** API POST with `exclusiveBooks:true` + the 4 selected ids (job `a01d982a6850ec8a793a0c72`, proposal `prop_d333dd953577472e40953b79`, 9 groups) cited **8 non-selected books** in LP cells and Section VI. Root cause: rescue pools at `topic-citation-planner.js:1371/1606` omit the `priorityBookIds` predicate applied at `:574/774/1808/1925`; `weekGapApplicable` at `:1247` is true because `selectedBooks` is never passed from `reference-postprocess.js:1150`; fresh-generation proposals (`ai.service.js:1827` → `fresh-generation-proposal.js:196`) have no exclusive output guard (the only guard is `ai.service.js:2302-2304` for ops groups).
2. **Backend exclusivity works on the LP segment path.** `exclusiveBooks:true` (job `dd208e3a76d811311fc800e7`) → only selected books; `false` (job `37d13f34564c87e543a4607f`) → 5 non-selected, matching the user's 10:48 proposal. UI code is correctly wired (`use-suggested-books.ts:11/18/65/71-79`, `use-draft-syllabus-ai.ts:349-356`, `suggested-books-panel.tsx:250-255`).
3. **422 mechanism.** `fresh-generation-proposal.js:155-172` treats all non-reference fields as core; new rows (index ≥1) with no baseline and any blank core cell throw the exact user message. Four live runs produced no blank cells; offline instrumented call reproduced the 422 at `index:1`, field `assessment_tasks`. Prior same transient: `test-records/gad-ai-live/fix/REPORT.md:90,152`.

## Unproven / next

- Never captured the user's UI POST body or sessionStorage at 10:48; do not claim UI fault. Add an effective-flag event to the job stream and do a QA UI payload capture before retesting LP-only.
- Exact user row/field behind the 422 is not recoverable from a failed run; add structured `section/index/field` logging to the guard and a bounded row-repair/retry path.
- Fix order: (1) exclusivity predicate in rescue pools + `selectedBooks` handoff; (2) exclusive output check for fresh-generation groups incl. `suggested_additional_references`; (3) repairable occupancy guard; (4) observability. Risks and details in §5 of the report.
