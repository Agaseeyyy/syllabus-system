# §125 — Roll back the import mapper, keep the source fix (2026-11-25)

## 0. Why

§124 proved the prod/local CQI/CAM divergence was **not** in the LLM request: with the
pre-§122 prompt and no grounding gate, every raw response left the rubric/CQI fields empty.
The fabricated text in final drafts came from `course-metadata.js:186-190`, which refilled
empty fields from `meta.latestContents` (a prior syllabus for the same course).
`83d01dff` stops that refill during imports and is the operative fix — live verification
showed parity with CQI/CAM `""` in both environments.

The mapper-side mitigations from `afb80380` / `1378cf19` / `baa0f194` / `97d88eb9`
(inline scalar refs, grounding gate, prompt hardening, `temperature: 0` / `maxRetries: 0`,
`IMPORT_TRACE_DIR`) are therefore unnecessary. The owner asked for the mapper to return to
its pre-`afb80380` state. The §122–§124 records are retained as historical evidence; this
report records what was undone and why.

| Item | Value |
|---|---|
| Base (both worktrees, parent, both remote refs, verified after `git fetch Agaseeyyy`) | `974086ef` |
| Commit A — code rollback | `61b26a5d` `revert(import): roll back mapper-side divergence mitigations` |
| Kept | `83d01dff` (reuse opt-out) |
| Docs | this record, `handoff-125.md`, `## §125` in `handoff.md` |

No `ai_config`, schema, migration, template or user-draft change. No API key printed.

## 1. Commit A — diff summary

`backend/src/modules/syllabus/import/mapper.js` restored **byte-for-byte** from
`git show afb80380^:...` (115 insertions removed, 7 restored). Removed:

- inline scalar reference merging (`inlineScalarReferences` + the local `rawReferences` merge);
- `IMPORT_TRACE_DIR` tracing (`fs`/`path`/`crypto`, `redactTrace`, `stableSorted`, `traceHash`,
  `writeImportTrace`, `describeModel`, the per-attempt trace block);
- `temperature: 0` and `maxRetries: 0` pinning — restored to `temperature: 0.1` and the
  pre-§122 `...(maxRetries === undefined ? {} : { maxRetries })`;
- prompt text is back to pre-§122 (verified by the empty diff).

Deleted tests: `backend/tests/syllabus-import-scalar-parity.test.js` (added by `afb80380`),
`backend/tests/syllabus-import-trace.test.js` (added by `baa0f194`).
`backend/tests/syllabus-import-field-boundaries.test.js` was already at its `afb80380^`
content (§124's `97d88eb9` had reverted the gate fixture); no edit was needed.
Net: 3 files, 7 insertions / 294 deletions.

## 2. Grep / diff proof

`git diff afb80380^ -- backend/src/modules/syllabus/import/mapper.js` → **empty**
(`proof/mapper-vs-pre-afb80380.diff` is a 0-byte file). Same check for
`syllabus-import-field-boundaries.test.js` → empty.

Precise symbol scan of the restored mapper → **none**:
`GROUNDED_USER_ROLES`, `GROUNDED_TOKEN_OVERLAP_MIN`, `isGroundedUserScalar`, `sourceTokens`,
`dropUngroundedUserScalars`, `inlineScalarReferences`, `IMPORT_TRACE_DIR`, `temperature: 0,`,
`maxRetries: 0`, `redactTrace`, `writeImportTrace`, `traceHash`, `stableSorted`, `describeModel`.
The only `rawReferences` occurrences are the **pre-existing parameter** of
`normalizeSourceBlockReferences` at lines 406–411; the post-`afb80380` local variable and
inline merge are gone. `temperature: 0.1` is at line 536.

## 3. Kept source fix — `83d01dff` intact

`git show 83d01dff --stat`: 3 files, 28 insertions / 2 deletions —
`syllabus-import.service.js`, `course-metadata.js`, `syllabus-import-semantic-fields.test.js`
(full quote in `proof/reuse-fix-intact.txt`). `git diff 83d01dff --` those three files is empty.

Current call sites:

- `backend/src/modules/syllabus/services/syllabus-import.service.js:188` —
  `reuseLatestContents: false` (analyze phase)
- `backend/src/modules/syllabus/services/syllabus-import.service.js:363` —
  `{ ..., boldCourseTitle: true, reuseLatestContents: false }` (create-draft phase)
- `backend/src/modules/templates/structure/course-metadata.js:191` —
  `if (overwrite && isEmpty && options.reuseLatestContents !== false && meta?.latestContents?.[v.name])`

Its test passes in the focused batch:
`ok 47 - imports do not backfill authored sections from a prior syllabus draft`
(`syllabus-import-semantic-fields.test.js`).

## 4. Gates

| Gate | Result |
|---|---|
| 8-suite import batch (field-boundaries, semantic-fields, placement, template-bindings, cover-title, imported-formatting, imported-list-spacing, imported-lists) | 75 tests, **71 pass, 4 fail** |
| Same batch on untouched base `974086ef` (throwaway git worktree) | 75 tests, **71 pass, 4 fail** — identical failure set → **0 new failures** |
| `83d01dff` semantic-fields test | pass |
| `npx eslint` on changed files | exit **0** |
| Full suite | not run (rollback only; no shared contract change) |

The 4 pre-existing failures, reproduced on the clean base:
`source list metadata becomes editable list nodes with no literal marker`,
`tests/imported-lists.test.js` (module `../src/modules/templates/docx/paragraph-lists` no
longer exists), `creation emphasizes only the cover title, independent of variable names`,
`prerequisites binding renders combined Pre/Co with a slash, or None`.
Logs: `gates/focused-tests.log`, `gates/baseline-974086ef.log`, `gates/eslint.log`.

## 5. Live receipts (throwaway drafts, all deleted)

Same DOCX as §124 (md5 `f92775511a0f3b60e69bc400d209db66`). Fields named by template
variable: `course_assessment_measures` = rubric/CAM, `continuous_quality_improvement_measures` = CQI.

| Env | Prior syllabus with content | Throwaway draft | Result | Deleted | DB count |
|---|---|---|---|---|---|
| local `:5000` (PID 462474) | `sbfix_web3_clone2_20261125` (DRAFT), Web-3 course `cmud81jig…`, rubric 6817 / CQI 1028 | `cmwvkn33h0001uise6716nikf` | rubric `""` (0), CQI `""` (0) | HTTP 200 | Web-3 40 → 40; row 0 |
| prod IT 213 (SSH loopback) | `cmwpqz4vo0007ln8knh3imanz` (APPROVED), `cmuoxfgy…`, rubric 8623 / CQI 1094 | `cmwvkoxzt0001xe8k79qbp9u8` | rubric `""` (0), CQI `""` (0) | HTTP 200 | IT213 1 → 1; row 0 |

This proves the reuse opt-out, not the mapper, is the operative fix: both target courses had
substantial prior rubric/CQI content and both imports stored empty fields with the rolled-back
mapper. Other fields: 25/27 byte-identical to the §124 post-fix receipts in each environment;
`grading_system` and `learning_plan` differ in row shape/count (provider run-to-run variance,
also seen at temperature 0 in §124). Full receipts: `receipts/*.json`; proof:
`proof/live-verification.txt`.

## 6. Deploy convergence

| Check | Value |
|---|---|
| Feature branch / `Agaseeyyy/main` | `61b26a5d` after clean FF pushes (no force) |
| Parent `main` | `61b26a5d` after FF merge; pre-existing user work preserved |
| Local backend | old PID 448780 stopped; new PID 462474 (PPID 1), cwd parent `backend`, fds 1/2 → `/tmp/opencode/backend-main.log`, `IMPORT_TRACE_DIR` unset, healthz **200** |
| Prod | HEAD `61b26a5d`, clean tree (0 entries), PM2 daemon 1252647 / backend node PID 2156450 on :5000, healthz **200** |
| Live trees | local cwd and prod tree both have the rolled-back mapper and the two `reuseLatestContents: false` call sites; prod `.env` has 0 `IMPORT_TRACE_DIR` lines |

## 7. Caveats

- The mapper returns to `temperature: 0.1` and implicit SDK retries (§124's determinism
  pinning is gone); provider output remains run-to-run variable, so field completeness and
  inline-vs-top-level reference shape can vary between imports.
- No `IMPORT_TRACE_DIR` diagnostic remains, so a future divergence investigation has no
  built-in request/response dump.
- The inline-scalar-reference handling is gone: if the model expresses a scalar as an inline
  `{sourceBlocks:[…]}` / `{sourceCell:"…"}` object instead of the top-level map, that scalar
  is silently emptied again (the §122 model-shape variance). §124 showed this is not the
  CQI/CAM divergence cause, but the robustness is lost by this rollback.
- The deterministic CQI/CAM grounding gate and prompt hardening stay removed (as in §124).
- Public Next.js proxy still cuts long imports at ~30 s; both verifications used the direct
  backend. Off-limits drafts were never touched.

## 8. Rollback

Single revert of Commit A: `git revert 61b26a5d` restores `mapper.js` to `974086ef` and
recreates the two deleted test files. Docs commits may stay.

## 9. Artifact index

`proof/baseline-refs.txt`, `proof/mapper-vs-pre-afb80380.diff` (empty),
`proof/reuse-fix-intact.txt`, `proof/live-verification.txt`, `proof/deploy.txt`,
`gates/focused-tests.log`, `gates/baseline-974086ef.log`, `gates/eslint.log`,
`receipts/local-rollback.json`, `receipts/prod-rollback.json`.
