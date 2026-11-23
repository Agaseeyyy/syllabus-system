# SDG-only review cell — single cell, footer marked (2026-11-23)

## User feedback sequence

1. Two full `Current` / `Suggested` blocks with unchanged topic text struck
   through: "why others became a diff too even tho there text didnt change at
   all".
2. Custom `Topic text unchanged` + `SDG focus added` blocks: "unify the design
   approach also no need for unchange or something like that, it just add extra
   UI layer when u can just display it normally".
3. Single plain display (§90): "there is no diff now showing here only accept
   and reject button" — the change had no visual marker.
4. Two blocks with neutral current (§91): "now it is showing both" — they do not
   want two copies of the cell.

Target: one normal cell, topic text once, the added/updated SDG footer visibly
marked as the change. No duplicate text, no `Current` / `Suggested` labels, no
`Topic text unchanged` / `SDG focus added` labels, no extra cards.

## Change (one revertible code commit `df70bfba`)

`frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`
- SDG-only detection kept (`coreUnchanged` after `removeMarkedSdgAnnotation`
  plus `hasMarkedSdgAnnotation(suggested)`).
- SDG-only branch now returns a single neutral cell containing the full
  suggested value via `FieldText`, so the topic text renders exactly once.
- The `[data-sdg-focus]` footer is highlighted in place through a Tailwind
  arbitrary selector on the wrapper: `[&_[data-sdg-focus]]:rounded`,
  `:bg-success/10`, `:px-2`, `:py-1`, `:ring-1`, `:ring-success/40`. The footer
  element itself is not mutated and the apply value is untouched.
- Wrapper carries `data-sdg-only-diff="true"` as a test/UI marker.
- `Accept field` / `Reject field`, disabled hints and reviewed accept/reject
  states (accepted -> suggested, rejected -> current) are unchanged. Applies to
  every SDG-only cell, not just the first row.
- Removed the now-unused `neutral` prop from `DiffRowBlock`; genuine text
  changes, reword + footer, formatting changes, insertions and non-SDG diffs
  keep the standard destructive `Current` / `Suggested` diff exactly as before.
- Presentation-only: no backend, proposal-data, apply-value, `ai_config` or
  migration change.

`frontend/test/ai-field-diff.test.tsx` — 12 tests. `assertSdgOnlyDiff` now
asserts no `Current` / `Suggested` / custom labels, no `.line-through`, a single
topic-text occurrence, and a `[data-sdg-focus]` element inside the marked
wrapper; covers added footer, every cell, reword + footer (still destructive),
changed footer, equal core + footer (no diff), reviewed accept/reject and
non-SDG diff unchanged.

## Tests / gates (focused only)

- `npx vitest run test/ai-field-diff.test.tsx test/ai-operation-review.test.tsx`
  -> **2 files passed, 24/24 tests passed** (12 + 12).
- `npx tsc --noEmit` -> exit **0**.
- `npx eslint src/modules/syllabus/components/editor/section-ai-diff-parts.tsx
  test/ai-field-diff.test.tsx` -> exit **0**.
- Tailwind v4 CSS check: all six `[&_[data-sdg-focus]]:*` arbitrary variants
  generate real rules against `src/app/globals.css` (success color resolves via
  `@theme inline`).
- Full vitest suite, browser matrix, VPS/SSH re-verification: **not run**.

## Browser evidence

Not captured. No fresh, unexpired proposal is available and `:3000` serves the
separate parent `main` checkout; generating one would be a write action.
Component tests plus the CSS-generation check cover the behavior. One health
check after CI/CD (see `DEPLOY-VERIFY.md`).

## Deploy / convergence

Frontend-only fast-forward push of the code commit plus docs/evidence commits;
automatic CI/CD. No force push, no `ai_config`, no migration, no applies.
Verbatim ref and health-check output in `DEPLOY-VERIFY.md`.

## Rollback

`git revert df70bfba`; docs/evidence commits may stay.
