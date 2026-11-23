# Baseline (pre-change) — SDG review diff fix

- Repo HEAD at start: `3615940edddc2d1fe4e63ff0ed48f17d8de5416f`
- Branch: `feature/user-book-selection`
- Date: 2026-11-23

## Frontend vitest (pre-change)
- Command: `cd frontend && npx vitest run`
- Result: **Test Files 1 failed | 46 passed (47)**; **Tests 1 failed | 287 passed (288)**
- Known failure: `test/topic-sdgs.test.tsx > Selections preselects SDGs…`
  (waitFor checkbox in Syllabus selections sheet times out). Pre-existing, unrelated.

## tsc (pre-change)
- Command: `cd frontend && npx tsc --noEmit`
- Exit: **0** (clean)

## Scope
- Presentation-only change in `frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`
- Tests added in `frontend/test/ai-field-diff.test.tsx`
- No backend / proposal-data / migration changes.
