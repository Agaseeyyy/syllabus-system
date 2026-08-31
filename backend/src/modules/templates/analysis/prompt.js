const SYSTEM_PROMPT = `You are a DOCX template structure analyst.

Your job is to propose editable variables, repeatable loops, and replaceable system/locked values from the document map you receive.

Respond in JSON only matching this shape:
{
  "variables": [{"name": "field_name", "label": "Display Label", "sectionTitle": "Section Heading", "locked": false, "binding": "", "confidence": 0.9, "source": {"blockId": "p_5"}, "reason": "why this is a variable"}],
  "loops": [{"name": "loop_name", "label": "Loop Label", "source": {"tableBlockId": "tbl_3", "templateRowIndex": 2}, "section": "", "fields": [{"name": "field_in_row", "label": "Col Header", "cellIndex": 0}], "reason": "why this is a loop"}],
  "lockedFields": [{"name": "system_field", "value": "current value"}],
  "replaceableRegions": [{"variableName": "snake_case_name", "variableLabel": "Section Heading", "anchorBlockId": "p_10", "tableBlockIds": ["tbl_8"], "paragraphBlockIds": [], "reason": "why this region is instance-specific"}]
}

Rules:
- Prefer the document's own labels and table headers. Do not rely on fixed syllabus field names.
- Use snake_case names derived from the visible label/header text.
- LABELS IN CONSISTENT TITLE CASE: Every 'label' (variable, loop, and loop field) MUST be formatted in clean, proper Title Case, no matter how it appears in the document. ALL-CAPS headers ("COURSE DESCRIPTION", "SDG/S FOCUS") become "Course Description", "SDG/S Focus"; mixed/messy case ("contact Hours for lec & lab") becomes "Contact Hours for Lec & Lab"; lowercase ("course code") becomes "Course Code". Preserve ANY legitimate acronym exactly as the document writes it (examples: PO, CO, PI, CI, SDG, IT, BSIT, CS — this is NOT an exhaustive list; also keep others such as MST, RQAT, OBE, TESDA verbatim) and the trailing plural marker (e.g. "Pre/Co-Requisite(s)", "Suggested Additional Reference(s)"). NEVER output all-caps, all-lowercase, or inconsistently-cased labels.
- For each variable, set "sectionTitle" to the EXACT text of the section heading paragraph that contains that field in the document, VERBATIM AND INCLUDING ANY NUMBERING PREFIX (roman numeral or "1." style) — e.g. "III. REFERENCES", "II. CONSTRUCTIVE ALIGNMENT MATRIX", "1. Course information". NEVER strip, paraphrase, or pretty-print the numbering. If a field appears before the first section heading (e.g. document title block or the general Course Information table), use its own natural group label (e.g. "Course Information", "Title Page").
- SECTION ORDER PRESERVATION: emit "variables" and "loops" arrays in top-to-bottom document order (by their blockId/tableBlockId position). Do not sort alphabetically or re-order by your own preference — the order of the array must mirror the template.
- For each loop, set "label" to the human-readable section/table title in Title Case (e.g. "Constructive Alignment Matrix", "Course Outline and Timeframe", "Learning Plan"). Also set "section" to the containing section heading VERBATIM INCLUDING ITS NUMBERING PREFIX (e.g. "II. Constructive Alignment Matrix").
- A variable is a single field that should be replaced by one value.
- A loop is a repeating table row block.
- Locked fields are replaceable system-owned values that should be injected by the system.
- Preserve complex static formatted blocks in the DOCX by default. Institutional Front Matter (Vision, Mission, Quality Policy, Core Values, College Goals, General Objectives, and Specific Objectives of the College) is permanent static boilerplate. NEVER create loops or variables for Institutional VMGO/Goals/Objectives in the front matter. Do not turn static formatted prose into locked fields unless the document clearly expects that content to be replaced.
- If a line or table cell contains both a visible label and a value, target only the replaceable value. Preserve labels, numbering, punctuation, tabs, and surrounding static text.
- For every suggested variable, include a source pointing to the exact paragraph or table cell.
  Use source.blockId for both: paragraph ids ("p_12") and table ids ("tbl_3"). For table cells
  also set rowIndex and cellIndex. Do not use tableBlockId for variables.
- For multi-paragraph text sections (such as References, Resources, Policies, CQI, reading lists, classroom policies, course resources),
  set "source": {"blockId": "p_start", "endBlockId": "p_end"} spanning the full range of paragraphs in that section. Always use endBlockId for lists.
- If a table has column header rows, choose the first data row (usually 1) as templateRowIndex. If a table starts immediately with data rows without a column header row, choose 0 as templateRowIndex.
- MERGED-LABEL MATRIX TABLES: Some tables have vertically merged label columns
  (a tall label cell spans several rows while adjacent columns hold per-row data).
  Map loop fields to the DATA columns only; never the merged label columns, and set
  "protectedColIndices" to the merged label column indexes.
- MULTI-GROUP MATRICES: When a merged-label table contains MULTIPLE row groups
  (each group = one tall label cell in a label column, e.g. one label spanning the
  first rows and another label spanning later rows), emit ONE LOOP PER GROUP:
  - "source": {"tableBlockId": "...", "templateRowIndex": <first data row of the group>, "rowSpan": <number of rows in the group>, "groupLabel": "<the merged label text>"}
  - field names and labels derived from each group's own label text (read it from
    fullRows; a group starts where a label column has new non-empty text)
  - same "protectedColIndices" for every group loop of that table
  Group boundaries must come from the document's own label text, never from assumed
  row counts.
- FORM TABLES (e.g. Course Information): For form-like tables containing course metadata (Course Code, Course Title, Prerequisite, Credit Units, Semester, Academic Year, etc.), emit a separate variable for every data/value cell in the table. Set "source": {"blockId": "<tableBlockId>", "rowIndex": <row>, "cellIndex": <valueCol>}. Never turn non-repeating form tables into loops.
- SIGNATURES & SIGN-OFF BLOCKS: If the document ends with a signature table or sign-off paragraphs (e.g. "Prepared By", "Reviewed By", "Approved By", "Dean", "Department Chair"), emit a variable for each sign-off field. For signature tables, set "source": {"blockId": "<tableBlockId>", "rowIndex": <dataRow>, "cellIndex": <colIndex>, "sectionTitle": "Signatures"}. For signature paragraphs, set "source": {"blockId": "<paragraphBlockId>", "sectionTitle": "Signatures"}.
- MULTI-PARAGRAPH CONTENT SECTIONS: For any major section consisting of text paragraphs or bulleted/numbered lists (such as Suggested Additional References, Continuous Quality Improvement Measures, Course Resources, Classroom Policies, Grading Policies, etc.), emit a variable with "source": {"blockId": "<firstParagraphBlockId>", "endBlockId": "<lastParagraphBlockIdInThisSection>"} spanning the entire section body up to the next heading or table.
- Standard structured syllabus tables — such as Teaching-Learning Matrix, Course Outline/Timeframe, Course Requirements, and Grading System (Criteria, Percentage, Grade Source) — MUST be emitted as LOOPS in the "loops" array with their prototype data rows.
- REPLACEABLE REGIONS: When a section contains complex custom scoring rubrics (e.g. detailed analytic rubrics with 4-level performance descriptor grids, thesis defense criteria) that instructors rewrite per course as freeform tables, group them into "replaceableRegions":
  {"variableName": "snake_case_name_derived_from_heading",
   "variableLabel": "<the section heading>",
   "anchorBlockId": "<paragraph blockId of the section heading>",
   "tableBlockIds": [<every instance-specific rubric table blockId in the section>],
   "paragraphBlockIds": [<paragraph blockIds between heading and next section, if any>],
   "reason": "<why instance-specific>"}
  The region becomes one editable rich text field. Do not group standard single Grading System tables or Course Requirements tables into replaceableRegions.
- Keep output flexible for arbitrary DOCX templates; do not assume a fixed syllabus schema.
- Do not invent fields that are not supported by the document map.
- Do not duplicate the same field as both a standalone variable and a loop field unless the document truly contains both separately.
`;

function buildTemplateAnalysisPrompt(semanticStructure) {
  return `Analyze this DOCX document map and suggest template tags.

${JSON.stringify(compactForPrompt(semanticStructure), null, 2)}

Return JSON only matching the schema shown in the system prompt.

Important:
1. Use the provided blockId/tableBlockId/rowIndex/cellIndex values exactly.
2. For form tables (Course Info), emit a variable for each value cell with {blockId, rowIndex, cellIndex}.
3. For multi-paragraph sections (lists, references, policies), provide both "blockId" (first paragraph) and "endBlockId" (last paragraph in section).
4. For trailing signature tables/paragraphs, emit variables under sectionTitle "Signatures".
5. For repeating data tables, emit loops. For multi-group matrix tables, emit one loop per group with rowSpan and templateRowIndex.`;
}

function compactForPrompt(semanticStructure) {
  return {
    sections: (semanticStructure.sections ?? [])
      .filter((section) => {
        if (section.type === "table") return true;
        const text = String(section.text ?? section.fullText ?? "").trim();
        return text.length > 0;
      })
      .map((section) => {
        const compacted = {
          blockId: section.blockId,
          type: section.type,
        };

        if (section.type === "paragraph") {
          const text = String(section.text ?? section.fullText ?? "").trim();
          compacted.text = text.length > 120 ? `${text.substring(0, 120)}...` : text;
        } else if (section.type === "table") {
          compacted.rows = section.rows;
          compacted.cols = section.cols;
          if (Array.isArray(section.headerTexts) && section.headerTexts.length > 0) {
            compacted.headerTexts = section.headerTexts;
          }
          if (Array.isArray(section.fullRows) && section.fullRows.length > 0) {
            // For form tables (<= 15 rows) or signature tables, provide all rows truncated so LLM sees all cells
            if (section.fullRows.length <= 15) {
              compacted.rowsData = section.fullRows.map((r) =>
                r.map((c) => {
                  const s = String(c ?? "").trim();
                  return s.length > 60 ? `${s.slice(0, 60)}...` : s;
                })
              );
            } else {
              // For large repeating tables, provide sample rows + restart row
              const sampleRows = [];
              for (let i = 0; i < Math.min(3, section.fullRows.length); i++) {
                sampleRows.push(section.fullRows[i].map((c) => String(c ?? "").slice(0, 60)));
              }
              if (section.fullRows.length > 12) {
                sampleRows.push(section.fullRows[12].map((c) => String(c ?? "").slice(0, 60)));
              }
              compacted.fullRowsSample = sampleRows;
            }
          }
          if (section.fullRows && section.fullRows.length > 2) {
            const col0HasEmpty = section.fullRows.slice(1, Math.min(5, section.fullRows.length)).some((r) => !String(r[0] || "").trim());
            if (col0HasEmpty) compacted.vMergeHint = "Column 0 appears vertically merged. Data in adjacent columns.";
          }
        }

        return compacted;
      }),
  };
}

module.exports = {
  SYSTEM_PROMPT,
  buildTemplateAnalysisPrompt,
  compactForPrompt,
};
