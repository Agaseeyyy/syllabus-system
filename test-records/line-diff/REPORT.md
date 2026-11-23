# General line-level review diff (2026-11-23)

## User feedback

The SDG-only spot fix (§92) highlighted only the marked footer, but the general
case still showed a whole-cell strikethrough. For the prompt
`add 2 more learning outcomes in the week 1` the review struck through the
entire learning-outcomes list in `Current` and rendered it fully green in
`Suggested`, including the two unchanged outcomes. Requirement: "the only shown
as diff is the line that really changed" — GitHub/IDE style.

## Change (one revertible code commit `1b054907`)

New frontend-only component
`frontend/src/modules/syllabus/components/editor/inline-rich-text-diff.tsx`:

1. **Unit extraction** (parse5): `<ol>`/`<ul>` become one list unit whose flat
   `<li>` children are separate line units; each top-level `p`/`div`/heading/
   blockquote/etc. is one block unit; root inline content is one unit; plain
   text splits on `\n`. Lists keep their wrapper attributes (`start`, `type`,
   `data-list-style`, …) and inline HTML/formatting is preserved.
2. **Alignment**: LCS over signatures of `tagKind + normalized text` via
   `comparableAiFieldContent` (whitespace-collapsed, NFC). Lists pair by tag so
   a changed item count does not break the wrapper pairing; list items align by
   text. `reviewFormatting=true` keeps formatting markers in the signature.
3. **Rendering**: one unified view. Matched units render once from the
   suggested side. Added units get a green tint; removed units get a red tint
   plus `line-through`; a changed line renders old red immediately followed by
   new green. Lists render one wrapper with unchanged/added/removed items in
   aligned order. `data-diff-line` marks each line for tests.
4. **Fallback**: returns `null` for tables / nested lists / ambiguous nesting,
   so `AiFieldDiff` keeps the legacy two-block `Current` / `Suggested` diff.
   Plain text uses the line diff, not the fallback.
5. **Display-only**: no backend, proposal-data, apply-value, `ai_config` or
   migration change.

`frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`:
- `AiFieldDiff` calls `renderInlineRichTextDiff` and renders its result above
  the unchanged `Accept field` / `Reject field` controls; keeps `code` badge and
  the reviewed accept/reject states (accepted -> suggested, rejected -> current).
- Removed the SDG-only branch and the `hasMarkedSdgAnnotation` /
  `removeMarkedSdgAnnotation` imports. The SDG footer is now just an added
  paragraph handled by the general diff; its `data-sdg-focus` attribute is
  preserved verbatim.
- No `Current`/`Suggested` labels, no duplicate whole-cell copies, no
  `Topic text unchanged` / `SDG focus added` labels in the line-diff path.

Tests:
- New `frontend/test/inline-rich-text-diff.test.tsx` (10 tests): 2->4 item
  ordered list, reword + add, delete, SDG footer, table fallback, plain-text
  line change, equal content, formatting toggle, reviewed states, callbacks.
- Updated `ai-field-diff.test.tsx`, `ai-operation-review.test.tsx`,
  `rich-text-ai-diff.test.tsx` to assert line-level markers instead of the
  removed whole-cell labels; all semantic assertions (native list structure,
  unchanged content once, callbacks, disabled hints) retained.

## Tests / gates (focused only)

- Required focused suite — `npx vitest run test/ai-field-diff.test.tsx
  test/inline-rich-text-diff.test.tsx test/ai-operation-review.test.tsx
  test/rich-text-ai-diff.test.tsx test/ai-proposal-review.test.ts`:
  **5 files passed, 51/51 tests passed**.
- All tests rendering `AiFieldDiff` (adds
  `rich-text-structure-review-regressions.test.tsx`, `ai-schedule-review.test.tsx`,
  `planned-scalar-review.test.tsx`): **8 files passed, 59/59 tests passed**.
- `npx tsc --noEmit` -> exit **0**.
- `npx eslint` on all six changed frontend files -> exit **0**.
- Full vitest suite, browser matrix and VPS/SSH re-verification: **not run**
  (no shared/backend file changed).

## Browser evidence

Not captured. No fresh unexpired proposal is available and `:3000` serves the
separate parent `main` checkout; generating one would be a write action.
Component tests cover the behavior. One health check after CI/CD only.

## Deploy / convergence

Frontend-only fast-forward push; automatic CI/CD. No force push, no
`ai_config`, no migration, no applies. Verbatim ref and health-check output in
`DEPLOY-VERIFY.md`.

## Rollback

`git revert 1b054907`; docs/evidence commits may stay.
