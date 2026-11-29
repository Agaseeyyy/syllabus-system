# Handoff §125 — roll back the import mapper, keep the source fix

**Full report:** `test-records/import-mapper-rollback/REPORT.md` (+ proof, gate logs and
receipts in the same folder).

## Result

- Rollback is **one revertible code commit**, `61b26a5d`, based on converged `974086ef`
  (both worktrees, parent and both remote refs verified after `git fetch Agaseeyyy`).
- `backend/src/modules/syllabus/import/mapper.js` restored byte-for-byte from `afb80380^`:
  `git diff afb80380^ -- <file>` is empty. Gone: inline scalar references, the grounding
  gate remnants, prompt hardening, `temperature: 0` / `maxRetries: 0` and `IMPORT_TRACE_DIR`.
  Back to `temperature: 0.1`, implicit retries, pre-§122 prompt.
- Deleted `syllabus-import-scalar-parity.test.js` and `syllabus-import-trace.test.js`.
  `syllabus-import-field-boundaries.test.js` was already at its `afb80380^` content.
- **Kept** `83d01dff`: `reuseLatestContents: false` at `syllabus-import.service.js:188`
  and `:363`, guard at `course-metadata.js:191`; its semantic-fields test passes.

## Gates / live

- Focused 8-suite import batch: 75 tests, 71 pass, 4 fail — the **same** 4 failures on
  untouched `974086ef`, so zero new failures; eslint 0.
- Live throwaway imports with prior rubric/CQI content on the target courses: local Web-3
  (`cmwvkn33h0001uise6716nikf`) and prod IT 213 (`cmwvkoxzt0001xe8k79qbp9u8`) both stored
  rubric `""` and CQI `""`; both drafts deleted (HTTP 200), DB counts back to 40 and 1.

## Deploy

- Clean FF push of `61b26a5d` to the feature branch and `Agaseeyyy/main` (no force);
  parent `main` FF-merged, pre-existing user work preserved.
- Local backend restarted from parent `backend/` as PID **462474**, fds →
  `/tmp/opencode/backend-main.log`, healthz 200. Prod auto-deployed `61b26a5d`, clean tree,
  healthz 200. Both live trees verified to run the rolled-back mapper with the reuse opt-out
  active.

## Rollback

`git revert 61b26a5d` restores the mapper and the two deleted test files. Docs commits may
stay.

## Caveat

The rollback restores `temperature: 0.1`, implicit retries, no trace diagnostic, and the old
silently-emptying behaviour for inline scalar references. Provider variance remains; the
content divergence itself is still fixed by `83d01dff`.
