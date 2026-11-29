# DOCX and PDF syllabus import integration plan

Research date: 2026-10-09. This is the investigation plan; implementation has started in the application code.


Follow-up list/dynamic-template fixes: extraction reads DOCX numbering definitions and paragraph-style inheritance for body and table paragraphs. Semantic list HTML retains item start values and removes literal Word markers; sanitization joins consecutive items without merging explicit restarts. DOCX export writes native numbering for bullet/decimal lists. Region section labels now derive from template metadata, and import prompts receive loop bindings, section titles, row limits, and example rows so totals follow destination shape. Eight formatting/dynamic-label tests and scoped lint passed; live database-model imports preserved 17 reference list items, ten CQI items, and the grading total. The source percentages (50/30/20) still differ from template locks (40/30/30); imports now report that conflict. The user choice about overriding locks is pending. Static template text without an editable destination remains template text; arbitrary Word numbering schemes, floating text boxes, and all scanned-PDF layouts are not guaranteed lossless.

## Implementation status

The importer preserves individual DOCX source cells for fields placed in template cells, and complete paragraphs/tables for content regions. Whole-table references cannot replace individual values such as contact hours or signatures. Outer syllabus section headings are excluded from field contents; rubric titles and table headers remain. The implementation also extracts run formatting and OOXML table spans/widths, carries merged cells through Tiptap and ONLYOFFICE export, fixes locked-loop defaults and completion counts, removes silent import truncation, and adds page-aware Poppler/Tesseract fallback for scanned PDF pages. OCR pages and fallback failures are surfaced as draft notices.

Verification on 2026-10-09 used the supplied ITA 315 DOCX, the active database template, and the database-configured `deepseek-flash` model. Actual import analysis matched the affected course-information and prepared-signature fields to their source cells, preserved all ten CQI items and four merged rubric tables, and excluded outer section headings. Six regression checks cover cell boundaries and heading removal. A DOCX and PDF were generated from the analysis, and the affected exported pages were visually inspected. Temporary verification artifacts are `/tmp/syllabus-import-verified-analysis.json`, `/tmp/syllabus-import-verified.docx`, and `/tmp/syllabus-import-verified.pdf`. This verification made no database writes. The target template's pagination currently separates the signature labels and signature names across pages.

Remaining fidelity limits: OCR returns reading-order text and does not reconstruct scanned table grids; in mixed PDFs, recovered OCR pages are appended after semantic DOCX content, so their original position may differ. Imported table borders, cell fills, row heights, and other arbitrary Word styling are not yet preserved. The current editor/export contract preserves inline emphasis, supported font size/family/color, paragraph spacing and alignment, table widths, and row/column spans. OCR requires `pdfinfo`, `pdftoppm`, and `tesseract` on the backend host; the existing `PDFINFO_PATH`, `PDFTOPPM_PATH`, and `TESSERACT_PATH` variables can select their paths.

The formatting follow-up fixes merge-generated empty paragraphs in table headers, ignores HTML separator whitespace while retaining explicit blank paragraphs, and distinguishes hard line breaks from paragraph boundaries. Extracted font sizes/families/colors and paragraph spacing now survive sanitization, Tiptap editing, and DOCX export. Word's private bullet glyph is normalized to a standard bullet. Ordinary loop cells can reference source-cell IDs, retaining original rich content instead of asking the model to regenerate it. Import size limits account for the extra HTML formatting.

Local follow-up verification passed eleven focused regression checks, a round trip through the actual Tiptap formatting extensions, frontend TypeScript, and scoped lint. A local reconstruction from the previously verified field mapping restored source formatting in 111 loop cells and all content regions; exported DOCX assertions confirm exactly one paragraph in each merged rubric header cell. The rendered PDF is `/tmp/syllabus-import-local-formatting.pdf` (28 pages, compared with 37 before the formatting fixes); rubric and reference pages were inspected. This local check makes no external AI request or database writes. After explicit user approval, fresh live mapping passed using the database-configured deepseek-flash model at https://api.deepseek.com. The original screenshot drafts had been removed, so verification used the current active template, its creator, and the existing ITA 315 course record without database writes. Source-cell boundaries, outer-heading exclusion, all ten CQI paragraphs, and all four rubric spans passed. The fresh exported DOCX has one paragraph per merged rubric header; references and rubric pages were visually inspected in /tmp/syllabus-import-verified.pdf (26 pages). Source typography was retained in mapped loop fields. The narrow learning-plan outcome column still wraps words because of template column width/list indentation; this layout issue remains unresolved. AI unmapped notices also include headings of mapped sections and some mapped signatures, so these notices are not a reliable completeness measure.

## Recommendation

Extend the existing import workflow, Tiptap table extensions, and ONLYOFFICE exporter. Preserve source structure and rich content before asking AI to map it into a syllabus. Use deterministic code to assemble imported fields and tables. Give AI a separate, constrained schema for generating new rubrics.

Keep the current HTML string contract for rich text and row-object arrays for ordinary syllabus tables. Introduce a versioned source document representation and a structured table representation at the extraction/rendering boundaries. A global migration of syllabus contents to Tiptap JSON is unnecessary for this work.

Treat formatting as two distinct responsibilities: preserve supported source formatting inside imported fields; retain the selected institutional template's page layout, section placement, and required fixed content. Exact source pagination is not guaranteed when content moves into another template.

## 1. Findings from the repository and sample

Sample inspected:

`/home/agaseeyyy/Downloads/ITA-315-Methods-of-Research-in-Computing_Omorog_Ramizares_GAD-AI-VERSION.docx`

I inspected its OOXML and ran the application's actual extraction and serialization functions. The current extractor returns **61 sections, 12 tables, and 40,683 serialized characters**. These measurements precede the AI call.

| Reported issue | Evidence | Consequence |
| --- | --- | --- |
| Imported formatting disappears | `import/extractor.js:114` serializes paragraph `fullText` and table `fullRows` as plain text. It discards the extracted runs, alignment, and `cellFormats`. Template analysis already has `runsToHtml` and `paragraphToHtml` for rich formatting inheritance. | Import cannot faithfully reconstruct formatting after that information is removed. Asking AI to recreate it adds guesswork. |
| Requirements and grading appear empty | `import/mapper.js:225` applies stored defaults by replacing an entire loop array with template rows containing only locked columns. A local reproduction confirmed that imported editable task values disappear. This function runs during analysis and again during commit. | The import can successfully map content and then lose it before displaying or saving it. |
| Sidebar and row counts disagree | `utils/syllabus-sections.ts:109` counts all section fields, including locked fields. `loop-section-editor.tsx:58` initially hides locked fields, and the row counter measures visible fields. | `4/6` in the sidebar can coexist with `0/1` in the visible row. Hidden fixed values and erased editable values together fit the screenshots. |
| CQI is missing | CQI begins at character **38,252** in the actual serialized sample. `import/mapper.js:123` sends only the first **30,000** characters to AI. | CQI never reaches mapping. It is not primarily a heading-recognition problem in this sample. |
| Rubrics cannot retain their structure | The sample contains four rubric tables. Their first header has `CRITERIA` spanning two rows and `RATING` spanning five columns. Extraction records physical cell arrays without span topology. HTML export parsing ignores cell span attributes, and `createRichTable` creates an ordinary rectangular table without merges. | Adding editor merge buttons alone would still lose merges on import or export. |
| Large sections are shortened | Mapping caps scalar values at 4,000 characters, loop cell values at 2,000, rows at 50, and unmapped excerpts at 2,000. Commit repeats the sanitizer. | Complete rubrics and long requirements can be cut even after the input cap is fixed. HTML would also be vulnerable to being cut inside a tag. |
| PDF recovery is limited | PDF currently converts through x2t to DOCX. Poppler text recovery runs only when conversion/extraction completes with insufficient text; exceptions can bypass that fallback. Scanned PDFs have no OCR path. | Failures vary by PDF producer. Text recovery loses table structure and cannot promise formatting preservation. |

The exact stored draft/template records in the screenshots were not queried. The overwrite is a confirmed code defect and reproduction; applying that diagnosis to these specific persisted records still requires inspecting their import contents and template locks.

## 2. Content and lock rules

Define these rules before changing mapping:

1. **Editable fields:** use mapped source content. Apply an explicitly configured default only when the field is empty. Template example text is a formatting reference, not automatically an instructor's answer.
2. **Fixed fields:** retain the template's authoritative value. Preserve conflicting source content in the import report, with a visible explanation. A lock must never silently remove unrelated editable cells.
3. **Partially locked tables:** align source rows with template rows by stable anchors, such as Midterm/Final or criteria names. Overlay fixed cells onto the matching rows while keeping editable cells. Row order alone is insufficient when source and template differ.
4. **Fixed row sets:** preserve unmatched source rows in review rather than adding them to a restricted matrix automatically. For extensible loops, retain valid additional rows. Missing or duplicate anchors require review.
5. **Fully locked tables:** preserve the template table; account for the source table as matching or conflicting fixed content. Keep the existing special handling for program outcomes until equivalent behavior is verified.
6. **Course metadata:** keep the existing authoritative course/program plan reconciliation. Report differences rather than hiding them.
7. **Visibility:** “Show locked” reveals fixed values and does not grant editing permission. Changing a template's Fixed configuration is a separate admin action.

Make the reconciliation idempotent: analysis, preview, commit, and subsequent export must agree, and a second application must not erase or duplicate content. Preview/commit should refer to the reviewed template version; if it changes, require reconciliation against the new version.

Progress should describe work the instructor can complete. Recommended display: `0/2 editable fields complete · 4 fixed fields`, with the same editable definition in sidebar, row badges, and overall completion. Fixed values can be shown separately. Import coverage is a separate metric: source blocks accounted for, not template defaults filled.

## 3. Shared source document representation

```mermaid
flowchart TD
    D[DOCX: structured extraction] --> S[Versioned source document]
    P[PDF: layout extraction and OCR] --> S
    S --> M[Section matching and AI mapping of source references]
    M --> A[Assemble source content and reconcile fixed fields]
    A --> R[Review conflicts and unmapped blocks]
    R --> C[Existing syllabus contents: HTML and loop rows]
    C --> E[Tiptap field editor]
    C --> X[ONLYOFFICE DOCX and PDF preview/export]
```

Each source block needs a stable ID, type, plain text for matching, structured content for rendering, and source location. DOCX locations should use document/container paths; PDF locations should include page and bounding box. Plain text is a derived view, not the preserved document.

Paragraphs retain ordered inline runs, supported emphasis, links, paragraph alignment, lists, and paragraph boundaries. Tables retain logical column widths, header information, row properties, and cell anchors:

```ts
type TableCell = {
  row: number;
  column: number;
  rowspan: number;
  colspan: number;
  isHeader: boolean;
  blocks: ContentBlock[];
  style?: SupportedCellStyle;
};
```

This is an application schema, not ONLYOFFICE's undocumented internal JSON schema. A merged cell appears once at its anchor; positions covered by its span do not get duplicate content. Validate integer bounds, overlap, holes, and equal logical row widths.

For the pictured header, the six-column grid is:

| Cell | Row | Column | Row span | Column span |
| --- | --- | --- | --- | --- |
| CRITERIA | 0 | 0 | 2 | 1 |
| RATING | 0 | 1 | 1 | 5 |
| 5, 4, 3, 2, 1 | 1 | 1–5 | 1 each | 1 each |

The apparently missing rows/columns are ordinary merged cells.

Store source content once, including blocks that do not map. Mapping records refer to block/cell IDs and target field names. Do not pass the whole preserved document back and forth through model output.

Retain the uploaded file and extracted representation for the review/recovery period using the application's protected storage. Keep a server-owned import record with status, owner, source checksum, parser/schema version, template version, mappings, warnings, and report. Existing `_importMeta` can store its ID and a compact summary. Avoid putting full OCR/provider responses into every syllabus or browser form submission. Determine retention and cleanup alongside the existing storage policy.

## 4. DOCX extraction and rich text preservation

Extend `templates`' existing extraction capability through its public module API so syllabus import and template defaults use the same formatting rules.

1. Preserve existing paragraph runs and `cellFormats`; reuse `run-format-html.js` for supported inline formatting.
2. Traverse all cell content recursively. Keep multiple paragraphs and lists. Inspect nested tables and textboxes rather than assuming every cell is one string.
3. Read logical table topology, widths, and headers. Prefer verified ONLYOFFICE APIs. Where the installed runtime does not expose spans adequately, read the relevant OOXML `tblGrid`, `gridSpan`, and `vMerge` using the existing `jszip` and `fast-xml-parser` dependencies. Account for grid offsets and vertical-merge continuation markers. Correlate using document paths; do not assume independently extracted table indices always match.
4. Normalize supported source structures into safe HTML with `rowspan`/`colspan`, then load them through the editor's declared schema.
5. Apply the same conversion when retrieving existing template content for the admin Fixed toggle. Inspect `template.service.js`'s `buildDefaultFields`, classification derivation, and lock snapshots so locking/unlocking retrieves rich content consistently.
6. Report unsupported features explicitly. Preserve original source access for floating drawings, equations, or structures the field editor cannot represent.

Initial fidelity target: emphasis, superscript/subscript, paragraph alignment, lists, links, table spans, relative widths, and agreed cell borders/shading/alignment. Font family/size, spacing, and color require declared editor attributes and matching exporter support; capture unsupported source attributes without claiming they render. Let institutional styles supply defaults where no supported source override exists.

ONLYOFFICE documents HTML conversion, but HTML is not a lossless Word representation. Benchmark it as an extraction aid rather than assuming it preserves all required properties. [ONLYOFFICE ToHtml](https://api.onlyoffice.com/docs/office-api/usage-api/document-api/ApiDocument/Methods/ToHtml/)

## 5. Mapping that preserves all sections

Replace the single clipped text request with section-aware mapping:

1. Detect document headings and group their following blocks. Recognize aliases and Roman/Arabic prefixes while retaining the exact source heading. Match exact labels/known aliases first.
2. Match against the selected template's actual variables, loops, field labels, and source section titles. CQI is one alias case; avoid introducing a hardcoded universal syllabus schema.
3. Ask AI about ambiguous mappings using block IDs, headings, table headers, selected excerpts, and candidate destinations. It returns source references and assignments, not rewritten copies of the syllabus.
4. Process every section within token budgets. Split large tables at row boundaries with header context; keep cell/row IDs and reconcile results deterministically. Large cells remain preserved server-side even when only an excerpt is sent for classification.
5. Assemble field HTML directly from referenced source blocks. For ordinary loops, AI can assign column references while code copies the rich cell content.
6. Maintain an accounting ledger for every meaningful source block: mapped, retained as fixed match/conflict, retained for manual placement, or deliberately excluded as document furniture. Never discard a block merely because it was outside a model request.
7. Keep full unmapped content and a rendered preview; excerpts are only for the compact list. Support assigning it to a destination, appending it, or explicitly leaving it out.

Keep section prompts separate for import and generation. The existing AI generation prompt defaults to two major project rubrics; import must preserve the sample's four rubrics, including examination rubrics, instead of applying generation policy to source content.

Use structured output validation with the installed AI SDK/Zod and existing provider capabilities. Validate destination names, source IDs, duplicate ownership, and table shapes. Retry only failed/ambiguous chunks with bounded retries. Validate source content separately from the model response. Model confidence is a review hint, not proof of correctness.

Replace silent character/row slicing with explicit document, field, and table size limits. Preserve accepted rich content intact. If a limit is exceeded, identify the affected section and provide a recoverable review state; do not create truncated HTML or claim import completion.

## 6. Complex tables in Tiptap

The project already installs the four Tiptap v3 table extensions. They support merge/split commands and resizing; `TableKit` is a bundle of those capabilities. Keeping the current stack is the smallest change. [Tiptap Table](https://tiptap.dev/docs/editor/extensions/nodes/table), [TableKit](https://tiptap.dev/docs/editor/extensions/functionality/table-kit)

Extend `word-ribbon-table-controls.tsx` with a size picker, rectangular cell selection, merge/split, header row/column toggles, row/column operations before/after selection, and resizing. Enable commands according to `editor.can()` and preserve selection when using toolbar buttons.

Extend the table/cell schema only for the agreed styles, with matching HTML parsing/rendering. Receiving border or shading attributes does not make the default schema preserve them. [Tiptap conversion table attributes](https://tiptap.dev/docs/conversion/content-types/structures-and-media/tables)

Fix `rich-text-normalize.ts`: it currently derives column count from physical cells in the first row. The sample's first row has two physical cells but six logical columns. Use span-aware occupancy/column widths; avoid regex-based structural table rewriting. Adopt a maintained HTML parser for backend parsing where the existing regex parser cannot safely support recursive content and spans.

Use one shared table style contract in editor, read-only field rendering, and preview inputs. Verify paste, undo/redo, reload, keyboard navigation, and a merged cell selection. Complex rich fields need an expanded editing surface so a six-column rubric is usable inside the field-oriented editor.

Store the sample's assessment section as headings plus four rich tables inside the existing Assessment & Rubrics variable, where that destination permits rich content. Ordinary learning-plan, requirements, and grading loops retain their existing row-object model. Future rich fields can contain the same table blocks without requiring rubric-specific storage.

Table structure edits remain subject to the containing field's permissions. Do not add per-cell collaboration/permissions unless the template actually needs them; structural edits must not invalidate fixed table areas.

## 7. Preview and export parity

Extend `builder/html-parse.js` and `fill-document.script.js` before declaring complex tables supported:

- Parse `thead`/`tbody`, cell spans, widths, headers, and supported styles into the same table representation used by import.
- Preserve paragraph/list blocks inside cells rather than flattening them into one run array.
- Build the logical rectangular table, then merge regions with the verified `ApiTable.MergeCells` capability. Capture stable cell references or rebuild logical addresses after mutations; merges change physical row/cell indices. Check for failed merges.
- Fill merged anchor cells once; apply per-cell styles and column widths using the actual template section's available width rather than the current hardcoded 9,360 twips.
- Preserve repeated header settings, sensible row splitting, and content ordering across page breaks. Account for row spans when handling explicit page breaks; do not blindly slice a table through a merged region.
- Verify rich block placement inside compiled template slots, including slots hosted in table cells. Avoid adding unnecessary outer tables around rubrics.
- Remove the CLI payload-size bottleneck for large rich sections using the installed runtime's supported file-based payload mechanism, verified before implementation. The current runner rejects arguments over 120,000 bytes; increasing LLM budgets alone will not solve that export limit.

ONLYOFFICE exposes cell merging, but installed runtime behavior must be checked. The 9.4 API changed table creation argument order, making version pinning material. [MergeCells](https://api.onlyoffice.com/docs/office-api/usage-api/document-api/ApiTable/Methods/MergeCells), [Office API changelog](https://api.onlyoffice.com/docs/office-api/more-information/changelog/)

Use the existing template-based DOCX generation and PDF conversion for pre-commit preview and final export. Browser field rendering is the editing view; the generated PDF is the authority for printed layout.

## 8. PDF strategy and package choices

PDF needs layout/table extraction and OCR rather than a DOCX-style formatting reader. Preserve observed emphasis and geometry where available, reconstruct semantic tables, and let template styles fill the gaps. OCR cannot reliably recover every original Word style.

| Option | Fit | Tradeoff and decision |
| --- | --- | --- |
| Existing ONLYOFFICE extraction plus selective OOXML | Best initial DOCX path; reuses installed infrastructure and dependencies. | Extend structure and supported formatting; verify the deployed runtime. |
| Existing open source Tiptap tables | Covers merged rubric headers and editing. | Add controls, declared style attributes, and export support. No new editor package is required for spans. |
| Mammoth | Useful semantic DOCX-to-HTML alternative. | Its documentation says table formatting such as borders is ignored. It does not satisfy the full fidelity requirement by itself. [Mammoth](https://github.com/mwilliamson/mammoth.js) |
| Tiptap Conversion / ConvertKit | Commercial DOCX conversion with Word-specific table attributes. | Benchmark only if custom DOCX preservation becomes too expensive. Current docs mark table conversion beta and note loss of repeating-header semantics on export. It does not solve PDF import/OCR. [Conversion overview](https://tiptap.dev/docs/conversion/getting-started/overview) |
| Tiptap PagesTableKit | Adds page-aware table editing. | Defer unless editing must itself mirror print pages. Existing field editing and PDF preview do not require it. [PagesTableKit](https://tiptap.dev/docs/pages/guides/pages-tablekit) |
| Docling | Local PDF layout, OCR, tables, structured document JSON and provenance. | Requires a Python worker, model downloads, and compute. Code is MIT; review individual model licenses. Benchmark latency/memory and cross-page spans. [Docling](https://github.com/docling-project/docling), [serialization](https://docling-project.github.io/docling/concepts/serialization/) |
| Azure Document Intelligence Layout | Managed extraction with cell indices/spans, polygons, OCR, and header information. | Paid API and account/region dependency; less model infrastructure. Benchmark accuracy on the same corpus. [Layout v4](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/prebuilt/layout?view=doc-intel-4.0.0) |
| AWS Textract Tables + Layout | Managed OCR with explicit merged-cell relationships and geometry. | Adapter must reconstruct merges from `MERGED_CELL` relationships; ordinary cells alone are insufficient. Prefer evaluating this if AWS is already the chosen document-processing platform. [Textract tables](https://docs.aws.amazon.com/textract/latest/dg/how-it-works-tables.html) |
| PDF.js / Poppler | Source preview and inexpensive text recovery. | Neither is the main complex-table/OCR solution. Text-only recovery must produce a visible limited-fidelity report. [PDF.js text API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html) |

Recommended selection process: compare **Docling and one managed service** on the sample rendered to PDF, several real digital PDFs, and scanned/skewed PDFs. Choose based on measured text coverage, cell placement/span correctness, reading order, deployment cost, and latency. Capability documentation alone cannot establish a winner for this corpus.

Keep structured provider JSON rather than Markdown as the source of truth. Docling documents that Markdown flattens spans. Normalize provider results into the same application source representation.

Classify per-page text availability and extraction quality, not merely total document character count. Support mixed scanned/digital documents. Join table continuations across pages only when column geometry, header signatures, and surrounding content support it; preserve uncertain fragments for review. Repeated institutional headers/footers should not become rubric rows.

Make fallback routing handle conversion failures as well as empty results. A failed OCR/layout stage must retain source access and name the affected pages. AI-assisted interpretation of difficult page images may be a bounded recovery option, with source evidence and required review; it is not a guaranteed reconstruction route.

## 9. AI generation of new tables

Use the same table contract for imported and generated content, with different responsibilities:

- **Import:** map existing source content; copy it deterministically. Do not invent criteria, weights, descriptors, or missing source passages.
- **Generate:** ask AI for an explicit rubric model containing a title, performance levels, criteria, descriptor cells, and scoring rules. Validate it, then render HTML/Tiptap nodes in code.
- **Regenerate a rubric:** preserve its existing grid/header shape when requested; change only permitted descriptor/content cells through the existing suggestion/accept flow.

For the standard rubric, code creates `CRITERIA rowspan=2` and `RATING colspan=levelCount`. AI supplies criterion names and descriptors. This removes most merge-formatting errors from generation. For future arbitrary tables, accept a validated cell-grid schema with explicit spans, supported blocks, and bounded dimensions.

Validate descriptor completeness, number of performance levels, scoring consistency with the actual rubric's scoring method, and locked destinations. A rubric using five equal rating levels should not be forced into a different point-band format. Use existing chunk planning, quality checks, and suggestion flows; extend their table contracts rather than building a separate AI service.

Imported text remains untrusted document data in prompts. Rendering accepts only supported tags/attributes and safe link schemes. Server validation must enforce locks regardless of browser controls.

## 10. Import review and execution

Keep the existing analysis → review → preview → commit flow. Add source and mapped views, clear fixed-content conflicts, per-section fidelity notes, and full unmapped content placement. The review screen should distinguish imported content from template defaults.

For extraction/OCR and mapping that exceed normal request durations, create an asynchronous import job and poll progress. Stages: uploaded, extracting, mapping, needs review, ready to commit, committed, failed. Store each expensive stage once; retry a failed stage without rerunning successful OCR or duplicating a draft. Commit must be idempotent and retain the existing permission and duplicate-syllabus checks.

Use bounded concurrency and timeouts appropriate to the deployed worker capacity. Record parser/provider/model versions, page/block coverage, warnings, processing time, and model/extraction cost. Avoid logging full document contents unnecessarily.

## 11. Implementation sequence

| Phase | Work and likely files | Exit condition |
| --- | --- | --- |
| 1. Prevent content loss | `syllabus/import/mapper.js`, `syllabus-import.service.js`, section progress helpers and row badges. Fix cell-level defaults reconciliation, input clipping, silent output slicing, and failure routing. | Requirements/grading retain editable values through analysis and commit; CQI reaches mapping; progress accurately explains fixed content. |
| 2. Preserve DOCX structure | `templates/builder/scripts/extract-blocks.script.js`, `docx/semantic-extractor.js`, formatting/default derivation, and `syllabus/import/extractor.js`. Add source representation and span-aware extraction. | Sample rich paragraphs, list structure, and four rubric tables are retained before mapping. |
| 3. Establish table round trip | Rich editor, table toolbar, HTML normalizer, `builder/html-parse.js`, `fill-document.script.js`. | Merged headers, widths, cell paragraphs, supported styles, save/reload, and generated PDF/DOCX agree. |
| 4. Reliable mapping and review | Mapper/orchestration, import record storage, review dialog, unmapped sheet, commit/preview contracts. | Every source section is accounted for; ambiguous mappings and lock conflicts can be resolved; review and commit agree. |
| 5. PDF import | Benchmark chosen providers, add one production adapter/worker, OCR routing, continuation handling, and async progress. | Digital, scanned, and mixed PDF cases meet measured acceptance targets or explicitly request review. |
| 6. AI generation and rollout | Existing `ai/generation` and prompt/schema paths; table output validation and deterministic rendering. | Generated rubrics use valid topology; acceptance, export, and rollback preserve existing behavior. |

Phases 2 and 3 share a contract and should be designed together. Phase 1 can ship first. A temporary increase of the text allowance can recover the sample tail, but the durable solution processes every section within token budgets. Do not present that temporary cap change as complete import support.

Keep syllabus orchestration in `syllabus`, document extraction/rendering in `templates`, and generation in `ai`, with public module APIs and corresponding lint boundary policies. Put only generic validation/parsing primitives in `shared`. The existing sample program-outcome logic and reference formatting work need explicit regression coverage.

Planning allowance: approximately **3–5 focused engineering weeks** for one engineer, including the PDF benchmark and corpus validation. This is an estimate, not a commitment; arbitrary nested Word layouts, complex cross-page row spans, or limited worker hardware can extend it. Estimate each phase after the first table round-trip spike.

## 12. Acceptance and focused verification

Use the provided document as a fixture with an expected block/section manifest. Add only tests that protect the actual failure paths and table contract.

**Sample acceptance:**

- All 10 CQI measures survive import and reload.
- Both course-requirement rows retain their full task content; all four grading data rows retain correctly associated criteria and percentages.
- All four rubric tables, their titles, descriptors, and totals survive. The six-column/two-row header topology is correct.
- Supported emphasis/alignment/lists appear in the field and generated preview. No hidden truncation occurs.
- Fixed values are protected and visible on demand; sidebar/row progress use the agreed definition.
- Analysis → preview → commit → reload is content-equivalent except documented authoritative metadata/fixed overrides.

**Focused cases:** partially/fully locked loops; duplicate/reordered/missing anchors; multi-paragraph and long HTML cells; documents beyond the old character/row limits; unsupported content; horizontally and vertically merged cells; table widths; malformed AI topology; prompt content that resembles instructions; digital/scanned/mixed PDFs; repeated headers; multipage tables; extraction failure and retry; template change during review; repeated commit.

Validate structure deterministically and print appearance visually. Reopen exported DOCX to inspect spans/text, render PDF using the deployed conversion environment, and check rubric headers, wrapping, clipping, continuation, and totals. Use scoped backend tests plus touched-file lint/type checks and browser checks for the editor/import flow. Run full builds only when integration risk justifies them.

**Migration/recovery:** no wholesale content conversion is required. Existing strings remain valid. Version the new import representation, backfill template default formatting from preserved originals where needed, and offer re-import into a reviewable draft for older affected imports. Lost source text cannot reliably be restored from an already truncated saved draft; use the original file, compare with current edits, and require an explicit replacement/merge choice. Do not overwrite an instructor's later edits automatically.

Roll out DOCX fixes first, complex-table preservation next, and the selected PDF path after its benchmark. Track unaccounted source blocks, mapping corrections, export failures, latency, and cost. Keep the previous extractor available for bounded recovery without claiming its text-only output has full table fidelity.

## Investigation completed

- Inspected the sample's OOXML and the application's real extraction output.
- Reproduced whole-loop overwrite using `applyStoredDefaultsToContents`.
- Traced extraction, mapping, commit, template rich defaults, editor locks/progress, HTML normalization, export table creation, and existing AI rubric prompts.
- Researched current primary Tiptap, ONLYOFFICE, Mammoth, Docling, Azure, AWS, and PDF.js documentation.
- No AI import call, database mutation, application edit, full test suite, or full build was performed. PDF providers and full table export remain implementation/benchmark work.

Table-list follow-up: typed marker sequences now normalize to semantic lists in body paragraphs and table cells. Detection covers decimal/alphabetic/Roman markers, parenthesized markers, starts other than one, mixed nesting, split styled markers and hard-break continuation text; isolated markers, years and decimal quantities stay prose. Semantic rendering avoids empty ancestor items. Native DOCX list extraction resolves partial paragraph/style numbering overrides and retains blank cell paragraphs for stable source indexing. Export uses native decimal, alphabetic, Roman and bullet numbering. Validation: 15 varied list fixtures plus eight formatting, six field-boundary and twelve course-resolution tests passed (41 total), scoped lint and diff checks passed, actual Tiptap nested-table-list round trip passed, and synthetic DOCX OOXML confirmed expected numbering styles/start values/levels. Fresh database-model import confirmed nine learning-plan fields with semantic numbered lists and native numbering in a previously literal numeric table item. Parenthesized marker punctuation is normalized to the editor numbering style; ambiguous standalone numbered text is intentionally not inferred as a list.

## Builder-native import direction

The DOCX reader already opens documents with builderJS and inspects the Document API. Its reduced extraction contract and HTML round trip lose information. The ONLYOFFICE skill recommends recursive Document API inspection, native lists and preserved table/section properties, with raw OOXML limited to demonstrated API gaps.

A local probe on the installed /opt/onlyoffice/documentbuilder-9.4/docbuilder successfully called doc.ToJSON(true, true, true, true, true, true) on the sample. The result contains default text/paragraph properties, theme, section properties, content, styles and numbering; traversal found 13 tables and 746 paragraphs, including table grid, borders, cell margins and row properties. This confirms a richer API serialization is available. It does not yet prove lossless reconstruction or preservation after editing.

Migration direction:
1. Preserve Builder-native source JSON and original DOCX server-side, tagged with the runtime version. Do not make undocumented native JSON the application’s permanent schema.
2. Derive one application-owned recursive representation of paragraphs, runs, lists, tables/cells, drawings and source locations from Builder APIs/serialization. Retain properties that the editor cannot display.
3. Give AI a compact semantic view and source IDs. AI maps source nodes to the active template’s destinations; it does not regenerate source formatting or execute Builder code.
4. Convert only mapped editable content to the Tiptap schema. Track edits and unsupported properties explicitly so a UI round trip does not erase the source representation silently.
5. Write mapped source content into template controls using verified Builder serialization/copy APIs, reconciling style and numbering dependencies. Reconstruct only edited content through supported APIs.
6. Compare source/reopened output structures and renders using varied fixtures before replacing the current extractor. Retire raw XML numbering/topology readers only after the installed APIs cover their cases.

Manually typed markers still require inference because Builder correctly reads them as ordinary text. PDF/OCR still needs its own recovery path. A Builder-native pipeline cannot by itself resolve those semantic ambiguities or the policy for overriding locked template values. This migration is proposed; production currently uses the reduced extractor plus the formatting fixes above.
