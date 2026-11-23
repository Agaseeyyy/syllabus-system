# SDG-only review cell — standard diff restored (2026-11-23)

## User feedback

Screenshot of Grid view: the Content Area showed only the resulting cell (topic
text + `SDG Focus` footer) plus Accept/Reject buttons — "there is no diff now
showing here only accept and reject button". Earlier feedback still applies:
"unify the design approach also no need for unchange or something like that, it
just add extra UI layer when u can just display it normally".

So: they DO want the normal two-block `Current` / `Suggested` diff, but WITHOUT
the custom `Topic text unchanged` / `SDG focus added` labels and WITHOUT
striking through unchanged topic text.

## Change (single revertible code commit `c9916c8a95852c18cea095b21d4ff7b071efb24b`)

`frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`
- SDG-only detection kept (`coreUnchanged` after `removeMarkedSdgAnnotation`
  plus `hasMarkedSdgAnnotation(suggested)`). The §90 early-return that rendered
  a single `FieldText` was removed.
- SDG-only cells now use the standard two-block layout again: `Current` block
  rendered with a **neutral** tone (`border-border bg-muted/25 text-foreground`,
  label `text-muted-foreground`, no `line-through` / destructive color) and
  `Suggested` block with the existing success tone. Labels stay exactly
  `Current` and `Suggested`; no custom labels are added.
- Reused `DiffRowBlock`; added an optional `neutral = false` prop used only for
  the SDG-only `Current` block. No component fork and no new card.
- Per-field `Accept field` / `Reject field` controls, disabled hints and the
  reviewed accept/reject display (accepted → suggested, rejected → current)
  are unchanged. Applies to every SDG-only cell, not just the first row.
- Genuine reword + footer, formatting changes, insertions and non-SDG diffs
  keep the standard destructive `Current` block exactly as before.
- Presentation-only: no backend, proposal-data, apply-value, `ai_config` or
  migration change.

`frontend/test/ai-field-diff.test.tsx` — 12 tests: `assertSdgOnlyDiff` now
asserts `Current`/`Suggested`, footer visible, no custom labels, no
`line-through`, Accept/Reject present; added footer, every cell, reword + footer
(still destructive), changed footer, equal core+footer (no diff), reviewed
accept/reject, non-SDG diff unchanged.

## Tests / gates (focused only)

- `npx vitest run test/ai-field-diff.test.tsx test/ai-operation-review.test.tsx`
  → **2 files passed, 24/24 tests passed** (12 + 12).
- `npx tsc --noEmit` → exit **0**.
- `npx eslint src/modules/syllabus/components/editor/section-ai-diff-parts.tsx
  test/ai-field-diff.test.tsx` → exit **0**.
- Full vitest suite, browser matrix, VPS/SSH re-verification: **not run**.

## Browser evidence

Not captured. No fresh, unexpired proposal is available for the user's draft
and `:3000` serves the separate parent `main` checkout; generating one would be
a write action. Component tests cover the behavior; per policy this is enough.
One health check after CI/CD (see `DEPLOY-VERIFY.md`).

## Deploy / convergence

Frontend-only fast-forward push of the code commit plus docs/evidence commits;
automatic CI/CD. No force push, no `ai_config`, no migration, no applies.
See `DEPLOY-VERIFY.md` for verbatim ref and health-check output.

## Rollback

`git revert c9916c8a95852c18cea095b21d4ff7b071efb24b`; docs/evidence commits
may stay.
