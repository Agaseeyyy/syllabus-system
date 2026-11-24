# §107 — "Empty cells remain" instruction names every affected section (2026-11-25)

## Scope and verified evidence (not re-derived)

- Base HEAD `a144c3f0` (feature worktree `fix/web-citation-markup` and parent checkout `main`, both verified).
- One revertible code+tests commit **`9e5f2614`** on `fix/empty-warning-all-sections`.
- Defect: `frontend/src/modules/syllabus/utils/copilot-warnings.ts` `emptyCellStats` counted empties per loop but kept only `firstLabel` (first loop in template order with ≥1 empty AI-editable cell). The `empty_fields` action instruction named that one section only, while `detail` reported all sections.
- Live case (draft `cmwuwfhjm0001imsegpb8olj8`, Web System and Technologies 3): **35 empty cells across 2 sections** = Course Outcomes ×7 (Course Indicators column) + Learning Plan ×28. The emitted instruction named only Course Outcomes; the 28 Learning Plan cells were silently omitted. Logic dates to `b70d700a`, unchanged since.

## Fix

- `emptyCellStats` now collects `labels: string[]` for every loop with ≥1 empty cell, in template order. `sections` is derived as `labels.length`; `firstLabel` is kept as `labels[0] ?? null` so the pre-existing shape/guard is unchanged (verified: file-local helper, single caller).
- New bounded helper `describeSectionList` (reuses existing `describeList` for ≤3). Instruction phrasing rule:

  | Affected sections | Instruction names |
  | --- | --- |
  | 1 | `Course Outcomes` |
  | 2 | `Course Outcomes and Learning Plan` |
  | 3 | `Course Outcomes, Learning Plan and Grading System` |
  | 4+ | `Course Outcomes, Learning Plan, Grading System and N other section(s)` |

  Cap documented: first three labels in template order, then `and N other section(s)` (singular/plural). Keeps the prompt bounded; no section is ever dropped from the count, only from the prose list. A single section keeps the original wording byte-exact.
- Unchanged: `detail` string, action label `Fill empty cells`, `id: "empty_fields"`, warning ordering, schedule/topic-SDG/references warnings, backend, schema, `ai_config`, templates and user drafts. Pure frontend utility change.

## Topic-SDG decision (note only, not changed)

- `topicSdgStats` (same file, `:119-152`) has the **identical** `firstLabel` pattern and its instruction at `:207` (`Add applicable SDGs to every topic in the ${sdg.firstLabel} …`) would likewise name only the first affected section when multiple topic loops are unmapped.
- **Not changed in this commit**: no live multi-section topic-SDG case is in evidence, and the directive was to keep the code change scoped to the verified defect. Single-section behavior remains byte-identical. Treated as a known residual, not a regression.

## Gates (focused only)

- `npx vitest run test/copilot-warnings.test.ts` → **1 file, 22/22 tests** (17 pre-existing + 5 new: single-section regression, live 7+28 two-section case with detail/action/id assertions, three sections, 4+-section cap, zero-empty sections omitted).
- `npx tsc --noEmit` → exit 0. `npx eslint src/modules/syllabus/utils/copilot-warnings.ts test/copilot-warnings.test.ts` → exit 0.
- No full suite, no browser runs. Topic-SDG tests untouched and green in the same file run.

## Deploy / convergence

- `git ls-remote Agaseeyyy` before push: `HEAD` and `refs/heads/main` both `a144c3f0` (our base) — no divergence.
- `fix/empty-warning-all-sections` newly pushed; `Agaseeyyy/main` fast-forwarded `a144c3f0..9e5f2614`. **No force push.**
- Parent checkout `main` fast-forwarded `a144c3f0..9e5f2614` (regular FF merge; user's commits preserved). Backend `:5000` **not restarted** (frontend-only change); one health check `/api/v1/book-lookup/healthz` → HTTP **200**. CI/CD deploys main.
- No migration, no `ai_config`, no user-draft writes, no applies.

## Caveats

- Verification is deterministic unit-level only; no live browser run was made for this contained, same-day fix. The live 7+28 case is mirrored as a fixture, not replayed against the draft.
- Only consumer of the changed string is the copilot warning action presented to the model; no other caller reads `emptyCellStats` output.
- The first-three cap means a draft with 4+ affected sections gets a summarized tail (`N other sections`) in the prose instruction; `detail` still reports the exact count.

## Rollback

- `git revert 9e5f2614` restores the single-label instruction and removes `describeSectionList` plus the five new tests. Documentation commits may stay. No backend/data rollback is needed.
