# §56 verification — suggestion-preview text-align (2026-11-19)

DB (verified from `backend/.env`): `syllabus_catalog_prod_clone_20261103`.
Backend :5000 (401 health = up), frontend :3000 (200 = up).
Read-only browser checks only: NO Accept / Reject / Apply / dismiss was clicked at any point.

## Target preview

- Draft (real id; brief had transcription typos): `cmwnaaw9n0003spse1hgwyl3y` — IT 101 Introduction to Computing, 2027-2028 / 1st Semester / 2nd Year.
- Proposal: `prop_bd0eec24e56ad9cb58d2c450`, status PROPOSED, 9 groups; target group `course_assessment_measures` stores 4 tables / 24 `<th>` with `style="text-align:center"` (§54 normalizer output). Stored data was never wrong.
- URL: `http://localhost:3000/instructors/syllabi-list/cmwnaaw9n0003spse1hgwyl3y?mode=edit&section=sec-vars-ix-course-assessment-measures`

## Computed text-align — named cells (4 rubric tables, 24 named cells total)

| Cell (per table) | Instances | Before (inline style / computed) | After (inline style / computed) | Inner suggestion `<p>` after |
|---|---|---|---|---|
| Criteria | 4 | none / `justify` | `text-align: center; --field-text-align: center;` / `center` | `center` |
| Rating | 4 | none / `justify` | same / `center` | `center` |
| 20 | 4 | none / `justify` | same / `center` | `center` |
| 15 | 4 | none / `justify` | same / `center` | `center` |
| 10 | 4 | none / `justify` | same / `center` | `center` |
| 5 | 4 | none / `justify` | same / `center` | `center` |

- 24/24 rubric `<th>` cells compute `center`; 24/24 nested `p.rich-text-content` suggestion texts compute `center`.
- `Review 9` still present; PROPOSED suggestion chrome untouched.
- Screenshot (after): `preview-centered-final.png` — Criteria / Rating / 20 / 15 / 10 / 5 visibly centered.
- Screenshot (before, archived): `test-records/center-check/center-check-preview-rubric.png`.

## §54 regression check

- Exact §54 draft id `cmweqphg30001u9seyysrzc3i` is **absent** from this clone: `SELECT ... FROM syllabus WHERE id LIKE 'cmweqphg3%'` → 0 rows; the DB now contains only 2 syllabi (`cmwhd5bsz...`, IT 1211 Networking 2; and the IT 101 draft above). A live editor regression on that exact id is therefore not possible in this environment.
- Static regression evidence: archived `test-records/center-check/it101-rubric-editor.png` shows the accepted editor with Criteria / Rating / 20 / 15 / 10 / 5 centered.
- Code-path confirmation: the accepted-editor path (`click-to-edit-field.tsx:61-64,149` → `cleanHtmlForDisplay` → `normalizeContentTypography`, `shared/utils/rich-text.ts:51-70`) strips only font-size / font-family / color and retains `text-align`; it does not consume `richTextTableAttributes`, so this change cannot affect it.

## DB counts (SELECT only)

| Snapshot | PROPOSED | REJECTED |
|---|---|---|
| Before fix | 1 | 3 |
| After fix | 1 | 3 |

## Gates (verbatim)

- `pnpm exec tsc --noEmit` → `TSC_EXIT=0`, 0 lines of output.
- `pnpm exec vitest run test/rich-text-ai-diff.test.tsx test/rich-text-structure-review-regressions.test.tsx test/ai-field-diff.test.tsx` → `VITEST_EXIT=0`; `Test Files 3 passed (3)`, `Tests 13 passed (13)`.
- `pnpm exec eslint src/modules/syllabus/components/editor/rich-text-structure-diff.tsx src/modules/syllabus/components/editor/rich-text-ai-diff.tsx test/rich-text-ai-diff.test.tsx` → `ESLINT_EXIT=0`, 0 lines of output (zero errors, zero warnings).
- Backend suites N/A this round: no backend file touched.
