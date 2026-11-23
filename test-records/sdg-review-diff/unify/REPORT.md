# SDG-only review cell — unified normal field display (2026-11-23)

## User feedback

> why the diff for this sdg is different from the others unify the design approach
> also no need for unchange or something like that, it just add extra UI layer when
> u can just display it normally

## Change (single revertible code commit `68e87edc`)

`frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`
- SDG-only change (core topic equal after `removeMarkedSdgAnnotation`, suggested
  carries `data-sdg-focus`) now renders the full suggested value through the
  existing `FieldText` — one normal field, with the existing Accept/Reject
  buttons and reviewed accept/reject display. No `Current`/`Suggested`, no
  `Topic text unchanged`, no `SDG focus added/updated`, no custom wrapper blocks,
  no `line-through`.
- Removed `extractMarkedSdgFooter` (and its parse5 import), `DiffRowBlock`
  `tone="neutral"` and the `label` override. Standard `current`/`suggested`
  blocks and all generic diff paths are unchanged.
- Presentation-only: suggested/apply value, proposals, backend, `ai_config`,
  migrations untouched. Per-cell logic applies to every SDG-only cell, not
  just the first row.

`frontend/test/ai-field-diff.test.tsx` — 12 tests (was 7): added footer renders
as one normal field (no special labels/lines, footer visible, Accept/Reject
present), three cells all render identically, changed footer renders normally,
reword + footer keeps standard Current/Suggested, equal core+footer stays
neutral, reviewed accept/reject shows the right content, non-SDG diff unchanged.

## Gates (focused only, per new policy)

- `npx vitest run test/ai-field-diff.test.tsx test/ai-operation-review.test.tsx`
  → **2 files passed, 24/24 tests passed** (12 + 12).
- `npx tsc --noEmit` → exit **0**.
- `npx eslint src/modules/syllabus/components/editor/section-ai-diff-parts.tsx
  test/ai-field-diff.test.tsx` → exit **0**.
- Full vitest suite, browser matrix, VPS/SSH re-verification: **not run**.

## Browser evidence

**Not captured.** No fresh, unexpired proposal is available for the user's
draft (the previous real proposal expired), and `:3000` serves the separate
parent `main` checkout; generating a new proposal would be a write action and
is outside this read-only follow-up. Component tests cover the behavior;
per the policy this is sufficient.

## Deploy / convergence

See `DEPLOY-VERIFY.md`. Frontend-only fast-forward push; automatic CI/CD.
No force push, no `ai_config`, no migration, no applies to user drafts.

## Rollback

`git revert 68e87edc` (docs/evidence commits may stay).
