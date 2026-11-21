# §57 verification — rubric title centering (2026-11-19)

DB (verified from `backend/.env`): `syllabus_catalog_prod_clone_20261103`.
Backend :5000 (401 health = up), frontend :3000 (200 = up). Read-only browser
checks only: NO Accept / Reject / Apply / dismiss was clicked at any point.
One generation replay submitted (proposal-only, never applied).

## Detection rule

For each `<table>` in a rubric-bearing field, the IMMEDIATELY-PRECEDING sibling
paragraph (skipping whitespace text nodes / HTML comments only) is a rubric
title ONLY if every non-whitespace text node under it is wrapped in `<strong>`
or `<b>`. Heading-caps prose does NOT qualify. The edit is byte-surgical on the
`<p>` opening tag: `text-align:center` is added or merged, other declarations
and all inner bytes are preserved, and a second pass is a zero-byte no-op.

## (a) In-memory proof on real user-stored proposal content (SELECT-only)

Source: `prop_bd0eec24e56ad9cb58d2c450` (PROPOSED, user's pending suggestion on
draft `cmwnaaw9n0003spse1hgwyl3y`) `course_assessment_measures`, 9417 bytes.

| Snapshot | len | table | thead | th | total center | title-center |
|---|---|---|---|---|---|---|
| Stored (before) | 9417 | 4 | 4 | 24 | 24 | 0 |
| `normalizeRubricTableAlignment` (after) | 9521 | 4 | 4 | 24 | 28 | 4 |

- All 4 `<table>…</table>` substrings byte-identical before/after.
- Cell centers unchanged (28 total − 4 title centers = 24).
- Idempotent 2nd pass: byte-identical. No DB write; proposal untouched.

## (b) One fresh segment replay (proposal-only)

- Job `e2c23e6ab7d1c3c726e2f5de`, `done` (single submission; the earlier 400 on
  the archived test draft created no job).
- Editable draft: `cmwnaaw9n0003spse1hgwyl3y` (the only non-archived draft;
  older `cmwhd5bsz...` is archived). Draft `updatedAt` unchanged after replay:
  `2026-11-19T09:11:32.747`.
- New proposal: `prop_fe672ef94c6e0256a0255a1f`, status PROPOSED, requestId
  `case-usercam-1795080493312`. PROPOSED count 1 → 2 (the only DB change).
- `course_assessment_measures` verbatim counts:
  `{"len":8424,"table":4,"thead":4,"tbody":4,"th":24,"td":90,"center":28,"titleCenter":4}`
  → table signature `{table:4,thead:4,th:24}` preserved; cell centers 24;
  title-center count 4 (≥4).
- All 4 titles centered, including the user's example:
  `COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC`.

## Preview / editor verdict

Stored titles render **left** before the frontend fix: `richTextReviewUnits`
(`shared/rich-text-review.ts`) used parse5 `serialize(node)`, which emits only
a node's children, reducing `<p style="text-align:center"><strong>TITLE</strong></p>`
to `<strong>TITLE</strong>` and dropping the wrapper/style (same bug class as
§56's cell re-emission). Minimal one-file fix: for centered bold `<p>` review
units only, use `serializeOuter(node)`. `comparableAiFieldContent` ignores
style attrs, so diff keys / review / apply (offset-based) are unaffected.

After the fix, live preview computed styles (`preview-verification.json`):

| Metric | Result |
|---|---|
| Title `<p>` with inline `text-align:center` | 4/4 |
| Title `<p>` computed `text-align` | `center` 4/4 |
| Nested `<strong>` computed `text-align` | `center` 4/4 |
| Tables / `<th>` | 4 / 24 |
| `<th>` computed `center` (§56 regression) | 24/24 |
| Nested `p.rich-text-content` computed `center` | 24/24 |
| Review chrome | `Review 1`, no apply clicked |

Screenshot: `preview-centered.png`. The accepted-editor path
(`cleanHtmlForDisplay` → `normalizeContentTypography`) strips only
font-size/font-family/color, so stored centered titles stay centered there.
Old already-stored drafts keep left titles until regenerated (documented §57).

## Gates (verbatim)

Backend:
- focused shape + wrapper: `tests 36, pass 36, fail 0`.
- focused pipeline + refusals: `tests 77, pass 75, fail 2` — both 2 names are in
  `test-records/retest-r12/final2-failures.txt` (zero new).
- full suite: `tests 1711, pass 1666, fail 38, skipped 7`; failure-name set diff
  vs `final2-failures.txt`: ZERO NEW / ZERO MISSING.
- `npx eslint src/modules/ai/references/reference-html.js tests/ai-rubric-wrapper-fixes.test.js` → exit 0.
  Full backend lint: 67 pre-existing errors; neither changed file appears.

Frontend (touched this round):
- `pnpm exec tsc --noEmit` → `TSC_EXIT=0`, 0 lines.
- `pnpm exec vitest run test/rich-text-ai-diff.test.tsx test/rich-text-structure-review-regressions.test.tsx test/ai-field-diff.test.tsx`
  → `VITEST_EXIT=0`; `Test Files 3 passed (3)`, `Tests 14 passed (14)`.
- `pnpm exec eslint src/modules/syllabus/components/editor/rich-text-structure-diff.tsx src/modules/syllabus/components/editor/rich-text-ai-diff.tsx test/rich-text-ai-diff.test.tsx`
  → exit 0, 0 lines.

Replays used: **1**.
