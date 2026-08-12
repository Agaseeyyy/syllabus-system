# Cheerio Collection Audit — 2026-08-12

## Background

Tiptap editor wraps tables in `<div class="tableWrapper">`, which exposed a latent bug in `html-to-ooxml.js`: the converter duplicated tables because `$('div').children()` returned children of **all** divs in the document, not just the outer wrapper.

## Audit Scope

Searched all cheerio usage in `backend/src/modules/templates/utils/ooxml/` for collection-wide operations that could exhibit the same bug class.

## Findings

### Fixed

1. **`html-to-ooxml.js:42`** (commit `3b50230`)
   - **Before:** `$('div').children().toArray()`
   - **After:** `$(divEl).children().toArray()`
   - **Impact:** Nested divs (tableWrapper, any future wrapper) would duplicate content.
   - **Test:** Unit test with editor HTML + full pipeline verified 1 table, 2 rows, 4 cells, bold headers.

2. **`field-transformers/core-values-transformer.js:52`** (commit `71ae1cd`)
   - **Before:** `$('div').children().toArray()`
   - **After:** `$(wrapper).children().toArray()`
   - **Impact:** If `core_values` HTML ever contained a nested div, the `<br/>` split logic would union all div children.
   - **Test:** No test infrastructure; low-risk (core_values rarely uses nested divs).

### Safe

- **`table-renderer.js:51`**: `$(cell).children()` — `cell` is a specific element parameter, not a global selector.
- **`html-to-ooxml.js` scoped selectors**: `$('table', el)`, `$('li', el)` — all scoped to a parent element.
- **`table-renderer.js` scoped selectors**: `$('tr', tableEl)`, `$('td, th', row)` — scoped.

## Pattern

**Unsafe:** `$('tag').method()` when `tag` could match multiple elements in user HTML.  
**Safe:** `$(specificElement).method()` or `$('tag', parentElement).method()`.

## Test Coverage

No test runner found in backend (plain JS with `nub`). Verified via:
- Unit-level node REPL with real editor HTML.
- Full compile pipeline (semantic extract → LLM → normalize → tag → render → PDF).
- PDF text extraction (`pdftotext -layout`) showing aligned table columns.

## Remaining Work

Once the DeepSeek account is funded:
1. Re-run full pipeline on `new-template.docx` (capstone) with updated field structure (`course_assessment_measures` now a single rich-text variable).
2. Old-template regression (original template still compiles with 0 content loss).
3. UI Replace-file → Analyze → Save on "my new template" to persist the rubric field restructuring.
