# §96 — Line-level review diff font size (2026-11-23)

## User feedback

Screenshot of a fresh-section review: the green added text in Desired Learning
Outcomes / Content Area / Resources / Activities rendered visibly larger than
the normal `FieldText`. User: "what i meant is the font sizze".

## Cause (verified)

`FieldText` (`section-ai-diff-parts.tsx`) wraps HTML content in
`rich-text-content text-xs ...` with paragraph/list spacing. The new
`renderInlineRichTextDiff` (`inline-rich-text-diff.tsx`) returned a bare
fragment: `renderUnit` for blocks had no `text-xs`, and only the list wrapper
carried it. Block units therefore inherited the review card's larger font.

## Change (one revertible frontend code commit `82652a44`)

- `inline-rich-text-diff.tsx`: export a single shared
  `RICH_TEXT_TYPOGRAPHY_CLASS` (the exact `FieldText` contract) and wrap the
  whole inline-diff output in a `<div className={RICH_TEXT_TYPOGRAPHY_CLASS}>`.
  Block and list units now inherit `text-xs` and the `[&_p]` / `[&_ul]` /
  `[&_ol]` spacing; the list wrapper keeps only its marker classes (no
  duplicate `text-xs`).
- `section-ai-diff-parts.tsx`: `FieldText` now uses the same shared constant, so
  the normal text and the diff can not drift apart.
- No change to the diff algorithm, highlighting tones, labels, accept/reject
  controls, `code` badge, the whole-cell `DiffRowBlock` fallback, backend, data,
  `ai_config`, or migrations.

## Tests / gates (focused only)

- `npx vitest run test/inline-rich-text-diff.test.tsx test/ai-field-diff.test.tsx
  test/ai-operation-review.test.tsx`: **3 files passed, 36/36 tests passed**,
  including two new assertions that the block/list output sits inside a
  `rich-text-content text-xs` container carrying the shared spacing classes.
- `npx tsc --noEmit`: exit **0**.
- `npx eslint` on the three changed frontend files: exit **0**.
- Full vitest suite, browser matrix and VPS/SSH re-verification: **not run**
  (frontend typography only).

## Deploy / convergence

Frontend-only fast-forward push of the code commit plus docs/evidence commits;
automatic CI/CD. No force push, no `ai_config`, no migration, no applies.
Verbatim ref and health-check output in `DEPLOY-VERIFY.md`. One health check only
(backend healthz 200, frontend 200).

## Rollback

`git revert 82652a44`; docs/evidence commits may stay.
