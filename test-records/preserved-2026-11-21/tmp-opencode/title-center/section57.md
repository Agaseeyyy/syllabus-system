
---

## 57. Rubric title paragraphs centered above generated rubric tables (2026-11-19)

**User request (verbatim):** "we should cetered title of per rubrics too e.g this text COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC"

### 57.1 Detection rule and scope decisions

- **Write-side is the source of truth.** `backend/src/modules/ai/references/reference-html.js` gained `isEntirelyBoldParagraph`, `centerOpeningTag`, and `centerRubricTitleParagraphs`, called at the end of `normalizeRubricTableAlignment` so the §51 rubric-bearing-field gate is reused unchanged. The choke point (`generation/reference-postprocess.js:57`) still runs `normalizeRubricTableAlignment(ensureTableWrappers(result[key]))` for `/rubric|assessment_measures/i` fields only; non-rubric fields remain byte-zero.
- **Rule (deliberately conservative):** for each `<table>` in a rubric-bearing field, the IMMEDIATELY-PRECEDING sibling paragraph (skipping whitespace text nodes and comments only) is a title ONLY if every non-whitespace text node is wrapped in `<strong>`/`<b>` — the model's observed convention `<p><strong>MIDTERM PROJECT RUBRIC: …</strong></p><table>`. Heading-caps-only prose does NOT qualify; arbitrary prose is never centered. Multiple tables per field are handled (4 rubrics → 4 titles).
- **Idempotent merge:** only the `<p>` opening tag's `text-align` is touched; other declarations, class attributes and all inner bytes survive. A second pass is a zero-byte no-op; an already-centered title stays byte-identical.
- **No read-time layer / no export parser change.** `templates/builder/html-parse.js` (retain-verbatim for imported/convention content) and all import paths are untouched. Export/editor of newly generated fields shows centered titles because the STORED HTML now carries them. **Old drafts already stored before this change keep left-aligned titles until that field is regenerated** — this is the documented behavior; no retroactive rewrite of stored content was performed.
- **Preview passthrough (frontend touched):** live verification showed the suggestion preview rendering the title as a bare `<strong>` with computed `justify`. Root cause: `shared/rich-text-review.ts` `richTextReviewUnits()` used parse5 `serialize(node)`, which emits only a node's children, dropping the `<p style="text-align:center">` wrapper (same bug class as §56's cell re-emission). Minimal one-file fix: for centered bold `<p>` review units only, use `serializeOuter(node)`; all other units stay byte-identical. `comparableAiFieldContent` ignores style attrs and apply is offset-based, so review keys/change detection/persistence are unaffected. `rich-text-structure-diff.tsx` needed no change: paragraphs are not rebuilt by `richTextTableAttributes` (only table container tags are) and `serializeOuter` already preserves their style there.

### 57.2 Live verification (read-only UI; no Accept/Reject/Apply/dismiss clicked)

| Snapshot | len | table | thead | th | total center | title-center |
|---|---|---|---|---|---|---|
| User's stored proposal HTML (`prop_bd0eec24e56ad9cb58d2c450`, SELECT-only, in-memory run) | 9417 | 4 | 4 | 24 | 24 | 0 |
| After `normalizeRubricTableAlignment` in memory | 9521 | 4 | 4 | 24 | 28 | 4 |
| One fresh segment replay (`prop_fe672ef94c6e0256a0255a1f`, proposal-only) | 8424 | 4 | 4 | 24 | 28 | 4 |

- Table substrings on the in-memory sample: byte-identical before/after. Cell centers remain 24 (28 total − 4 titles). Idempotent.
- Replay job `e2c23e6ab7d1c3c726e2f5de` → `done`; table signature `{table:4,thead:4,tbody:4,th:24,td:90}`, title-center count 4 (≥4). PROPOSED count 1 → 2 (the only DB change). Draft `updatedAt` unchanged: `2026-11-19T09:11:32.747`. Replays used: **1**.
- All 4 titles centered, including the verbatim example `COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC`.

Preview computed styles after the frontend passthrough: title `<p>` inline `text-align:center` 4/4, title `<p>` computed `center` 4/4, nested `<strong>` computed `center` 4/4; §56 regression: `<th>` computed `center` 24/24 and nested `p.rich-text-content` computed `center` 24/24. Review chrome still `Review 1` with no apply. Screenshot: `test-records/title-center/preview-centered.png`.

### 57.3 Gates

- Backend: focused shape/wrapper `36/36` pass; pipeline/refusals `75/77` (the 2 failures are in `final2-failures.txt`); full suite `1711` tests, `38` failures, failure-name diff vs `test-records/retest-r12/final2-failures.txt` = ZERO NEW / ZERO MISSING; eslint on changed files exit 0 (full backend lint has 67 pre-existing errors, neither changed file appears).
- Frontend: `pnpm exec tsc --noEmit` exit 0; focused vitest 3 files / 14 tests passed; eslint on touched files exit 0 with 0 output.

Commits: `fix(ai): center rubric title paragraphs above generated rubric tables`, `fix(ui): preserve paragraph text-align in rich-text suggestion preview`, `docs: record rubric title centering (§57)`. Artifacts: `/tmp/opencode/title-center/` copied to `test-records/title-center/`.
