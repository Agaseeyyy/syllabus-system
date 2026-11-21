# Defect trace — rubric centering missing in SUGGESTION PREVIEW (fresh Scope=Auto run)

Read-only diagnosis. No fixes, no DB writes, no suggestion accept/reject/apply/dismiss,
no generation replay (not needed — stored data already answers the question).

## Environment verified
- Worktree: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection` @ `9342972a8caf79a75c4f2a45399886baa8414068` (branch `feature/user-book-selection`)
- `backend/.env`: `DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103"`
- backend :5000 = 401 (up), frontend :3000 = 200 (up). No restart needed.
- Draft id in report (`cmwnaaw9n00033pse1hgwyi3y`) has transcription typos (`3`/`s`, `i`/`l`).
  Real id: **`cmwnaaw9n0003spse1hgwyl3y`** — verified `IT 101 / Introduction to Computing / 2027-2028 / 1st Semester / yearLevel 2`.

## VERDICT: A — preview-only. Frontend preview renderer drops `text-align:center`; stored data is correct.

Root cause (exact file:line):
`frontend/src/modules/syllabus/components/editor/rich-text-structure-diff.tsx:10-21`
`richTextTableAttributes()` reconstructs a cell's `style` from **width/min-width only** and
never passes through `text-align`. Verbatim:

```js
10 export function richTextTableAttributes(node: DefaultTreeAdapterMap["element"]) {
11   const style = node.attrs.find(attr => attr.name === "style")?.value ?? "";
12   const width = style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1]?.trim();
13   const minWidth = style.match(/(?:^|;)\s*min-width\s*:\s*([^;]+)/i)?.[1]?.trim();
14   return {
15     className: node.attrs.find(attr => attr.name === "class")?.value,
16     colSpan: Number(node.attrs.find(attr => attr.name === "colspan")?.value) || undefined,
17     rowSpan: Number(node.attrs.find(attr => attr.name === "rowspan")?.value) || undefined,
18     span: Number(node.attrs.find(attr => attr.name === "span")?.value) || undefined,
19     style: width || minWidth ? { width, minWidth } : undefined,
20   };
21 }
```

Call sites that materialize the loss in the suggestion preview:
- `frontend/src/modules/syllabus/components/editor/rich-text-ai-diff.tsx:47`
  `const attrs = { key, ...richTextTableAttributes(node) };`  → `:69`
  `return ["td","th"].includes(node.tagName) ? createElement(node.tagName, attrs, inner) : <div key={key}>{inner}</div>;`
- `frontend/src/modules/syllabus/components/editor/rich-text-structure-diff.tsx:51` (same helper, other diff renderer).

Path to the renderer (for this variable/section_text section):
`variable-section-editor.tsx:54` → `section-ai-diff.tsx:165-188` (string branch) →
`RichTextAiDiff` (`rich-text-ai-diff.tsx:10`) → parse5 `parseFragment(suggested)` at `:42` →
per-node React re-emission at `:43-75`. The per-cell "Suggested / Accept field / Reject field"
chrome is `AiFieldDiff` (`section-ai-diff-parts.tsx:59-93`) injected as `inner` at `rich-text-ai-diff.tsx:56-60`.

Contrast — the ACCEPTED editor path does NOT use this helper:
`click-to-edit-field.tsx:61-64 displayHtml = cleanHtmlForDisplay(strVal)` →
`:149 dangerouslySetInnerHTML={{ __html: displayHtml }}`.
`cleanHtmlForDisplay` (`shared/utils/rich-text.ts:51-58`) → `normalizeContentTypography`
(`:62-70`) strips only `font-size`, `font-family`, `color` — **`text-align` is retained**.

## 1. What is actually stored (SELECT-only)

Proposal `prop_bd0eec24e56ad9cb58d2c450`, `syllabusId=cmwnaaw9n0003spse1hgwyl3y`,
`status=PROPOSED`, `promptVersion=2.0`, `createdAt=2026-11-19 08:26:18.997`, 9 groups
(all `REGENERATE`, `contractVersion=2`, auth modes `section_text`/`section_rows`):

```
group_1 suggested_additional_references   REGENERATE section_text
group_2 course_assessment_measures        REGENERATE section_text   <-- target
group_3 continuous_quality_improvement_measures REGENERATE section_text
group_4 course_outcomes ... group_9 grading_system
```

`groups[targetSection='course_assessment_measures'].changes` verbatim counts:
```
chars: 9417
<table  : 4     </table>: 4
<thead  : 4     <tbody  : 4
<th     : 24    <td     : 90
text-align:center : 24
style= attrs total: 24
```
Verbatim head of stored HTML:
```html
<p><strong>MIDTERM PROJECT RUBRIC: COMPUTING SYSTEM PROFILE AND REQUIREMENTS REPORT</strong></p><table><thead><tr><th rowspan="2" style="text-align:center">Criteria</th><th colspan="4" style="text-align:center">Rating</th></tr><tr><th style="text-align:center">20</th><th style="text-align:center">15</th><th style="text-align:center">10</th><th style="text-align:center">5</th></tr></thead><tbody><tr><td><strong>User-Needs Summary</strong></td>...
```
All 24 `<th>` tags carry `style="text-align:center"`. This matches the §54 live signature
(`table:4, thead:4, tbody:4, th:24, center:24`), so §54 DID run on this fresh run.
File: `/tmp/opencode/center-check/group2_changes.html` (decoded verbatim).
Raw JSON: `/tmp/opencode/center-check/group2_changes_raw.json`.

Jobs: there is **no `jobs` table** in this DB (table list has 30 tables, none `jobs`);
jobs are in-memory. The durable evidence for this run is the proposal row above.

## 2. Did the choke point run on this path? — YES

This was a single-call full generation (not chunked):
- `backend/src/modules/ai/ai.service.js:1518` `generateSingleCallWithQualityRetry(...)` builds `result`.
- `backend/src/modules/ai/ai.service.js:1531` `await postProcessSectionReferences({ ... result, structure, ... })`.
- `backend/src/modules/ai/generation/section-reference-postprocess.js:228-234` builds
  `referenceEntries` from **all** `[...(structure.variables ?? []), ...(structure.loops ?? [])]`
  and calls `clearUnverifiableReferencesOnOutage(referenceEntries, result, { toolTexts, logLabel: "ai.service" });`
- `backend/src/modules/ai/generation/reference-postprocess.js:445-448`:
  `function clearUnverifiableReferencesOnOutage(...) { normalizeDeterministicOutputFormatting(referenceEntries, result); ... }`
- `reference-postprocess.js:46-59`: for each `isRubricBearingEntry(entry)`,
  `result[key] = normalizeRubricTableAlignment(ensureTableWrappers(result[key]));`
- Detection (`:34-41`): `RUBRIC_BEARING_FIELD = /rubric|assessment_measures/i` tested against
  `entry.name`. The DOM id `sec-vars-ix-course-assessment-measures` is a UI id; the real
  template variable `name` is **`course_assessment_measures`** (underscores) — which DOES
  match `/assessment_measures/i`. Also requires `exampleContent` string containing `<table>` or `|`.
- `backend/src/modules/ai/generation/fresh-generation-proposal.js:70-85` then builds the
  nine REGENERATE groups from that already-normalized `suggestion`; `:84 changes` is the
  generated string verbatim.

Conclusion: **normalizer ran, centering stored**. Not verdict B, not verdict C.
(Side note, not the cause here: the chunked path gates the same backstop to
`chunk.name === CHUNK_NAMES.REFERENCES` at `generate-chunked.js:628-633`, so a chunked-only
rubric would be a latent B risk. This run did not take that branch.)

## 3. Playwright preview inspection (read-only; no Accept/Reject/Apply clicks)

Authenticated as `qa-instructor@cspc.edu.ph` via `POST /api/auth/sign-in/email`, cookies injected.
URL: `http://localhost:3000/instructors/syllabi-list/cmwnaaw9n0003spse1hgwyl3y?mode=edit&section=sec-vars-ix-course-assessment-measures`

DOM result (file `center-check-preview-dom.json`):
```
total_th: 24,  tables_with_criteria: 4,  buttons: ["Review 9", "Submit for Review", ...]
<th rowspan="2"><div class="flex flex-col gap-2">...   inline_style_attr: null
computed_textAlign: "justify"      ancestor_rich_text_content: true
```
For "Criteria", "Rating", "20", "15", "10", "5" cells: `inline_style_attr = null`,
`computed textAlign = "justify"`. The computed value comes from `globals.css:342-343`
`.rich-text-content { text-align: var(--field-text-align, justify); }` — visually left for
short single-line text. The stored `style="text-align:center"` was removed during
parse5 → React re-emission because `richTextTableAttributes` discards it.

Screenshot: `center-check-preview-rubric.png` — shows "Review 9" pending, bordered grid
(wrapper fix works), but Criteria/Rating/20/15/10/5 left-aligned. Matches the user's report.

## 4. Cross-check reference (post-accept)

- The §54 id `cmweqphg30001u9seyysrzc3i` is not present in this DB clone; no saved
  `course_assessment_measures` here carries centering. Cross-check taken from code + the
  prior §54 screenshot `it101-rubric-editor.png`: post-accept editor shows Criteria / Rating /
  20 / 15 / 10 / 5 centered.
- Code basis: `click-to-edit-field.tsx:63,149` renders the saved HTML through
  `cleanHtmlForDisplay`, which preserves `text-align` (`rich-text.ts:62-70`).
- Apply preserves bytes: `delta-merger.js:280-282`
  `} else if (operation === "REGENERATE") { current[targetKey] = changes; ... }`.
- Read-time re-normalization: `syllabus.service.js:705`
  `contents: normalizeContentsTableWrappers(standards.contents)`.
- DOCX export: `html-parse.js:516-522` reads `text-align` off the `<th>/<td>` tag itself
  (`const alignMatch = tdM[1].match(/text-align:\s*(left|right|center|justify)/i); ... align: "center"`),
  so centering survives export too. (`html-parse.js:295` wraps tables with `ensureTableWrappers`.)

## Impact / severity

**Severity: low–medium, presentation-only, no data loss.** The review preview misrepresents
what will be saved: an instructor sees left-aligned rubric headers and may conclude the
generation is broken (as here) or re-generate unnecessarily. Accepting this exact suggestion
preserves centering in (a) the saved draft, (b) the editor, and (c) the DOCX export.
The 9 pending suggestions were left exactly as-is; PROPOSED count before = after = 1
(3 REJECTED unchanged). No generation replay was needed or performed.

## Minimal fix sketch (design only — NO code change made)

Frontend-only, one file. In `rich-text-structure-diff.tsx:10-21`, pass through the full
`style` (or at least `text-align`) instead of rebuilding it from width/min-width alone —
e.g. sanitize/allow-list the original style declaration string and assign it to `style`
alongside `width`/`minWidth`, preserving `text-align: center`. Both preview renderers
(`rich-text-ai-diff.tsx:47` and `rich-text-structure-diff.tsx:51`) consume this one helper,
so a single change fixes the "Suggested" per-cell view and the structure-diff view.
Alternative (less preferred): add a CSS rule in `globals.css` forcing
`.rich-text-content th, .rich-text-content td { text-align: center }` — but that would
override legitimate left/right alignment from stored HTML, so the attribute-passthrough fix
is correct. No backend change needed; the normalizer and stored data are correct.

## Evidence files

`/tmp/opencode/center-check/` and mirrored to `test-records/center-check/`:
- `FINDINGS.md` (this file)
- `group2_changes_raw.json` — verbatim PG `jsonb` dump of `changes`
- `group2_changes.html` — decoded verbatim stored suggestion HTML
- `center-check-preview-dom.json` — Playwright computed-style evidence
- `center-check-preview-rubric.png` — screenshot of preview (Review 9, left-aligned headers)
- `it101-rubric-editor.png` — §54 post-accept editor (centered headers)
- `03a-generated-rubric-editor-IT101.png` — second §54 editor reference
- `cookie.txt` — ephemeral QA session cookie (not copied to test-records)
