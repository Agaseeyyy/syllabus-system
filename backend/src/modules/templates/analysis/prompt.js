const SYSTEM_PROMPT = `You are a DOCX template structure analyst.

Your job is to propose editable variables, repeatable loops, and replaceable system/locked values from the document map you receive.

Respond in JSON only matching this shape:
{
  "variables": [{"name": "field_name", "label": "Display Label", "sectionTitle": "Section Heading", "locked": false, "binding": "", "confidence": 0.9, "source": {"blockId": "p_5"}, "reason": "why this is a variable"}],
  "loops": [{"name": "loop_name", "label": "Loop Label", "source": {"tableBlockId": "tbl_3", "templateRowIndex": 2}, "section": "", "fields": [{"name": "field_in_row", "label": "Col Header", "cellIndex": 0}], "reason": "why this is a loop"}],
  "lockedFields": [{"name": "system_field", "value": "current value"}]
}

Rules:
- Prefer the document's own labels and table headers. Do not rely on fixed syllabus field names.
- Use snake_case names derived from the visible label/header text.
- For each variable, set "sectionTitle" to the actual section heading under which the field appears in the document (e.g. "Course Information", "Signatures & Approvals", "Course Assessment Measures", etc.).
- For each loop, set "label" to the human-readable section/table title (e.g. "Constructive Alignment Matrix", "Course Outline and Timeframe", "Learning Plan").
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
- For every table loop, include the table block ID ("tbl_3") and one prototype row index.
- If a table has title/header rows before its data rows, choose the first data row as templateRowIndex.
- SPECIAL HANDLING FOR VERTICALLY MERGED TABLES (e.g., Constructive Alignment Matrix): Some tables use vertical merging (vMerge) where columns 0 and 2 contain merged header labels like "Program Outcomes" / "Program Indicators" / "Course Outcomes" / "Course Indicators" that span 12 rows each, while the actual editable data is in columns 1 and 3 (PO/PI text and CO/CI text). For such tables, map fields to the DATA columns (1 and 3), NOT the merged label columns (0 and 2). The label columns must be preserved. Do not create fields for the merged label text. Example for CAM: fields should be "program_outcome" at cellIndex 1 and "program_indicator" at cellIndex 3 for the Program block, and similarly "course_outcome" at 1 and "course_indicator" at 3 if split, or treat as 4 columns if needed. If the table contains both Program and Course blocks vertically (24 rows, 12+12), you may model as one loop with 2 fields (program_outcome, program_indicator) where rows 1-12 are PO/PI and rows 13-24 are CO/CI, OR as separate fields – prefer the simplest that captures all 4 columns of data (count data columns, not label columns). Inspect fullRows: empty strings in col0/col2 indicate vMerge continue, non-empty at rows 0 and 12 indicate restart labels.
- DO NOT create loops for detailed assessment rubric tables (e.g., PRE-ORAL DEFENSE RUBRIC, FINAL ORAL DEFENSE RUBRIC, SYSTEM OUTPUT, CAPSTONE PROJECT OUTPUT). These tables are highly variable per course/capstone type and will be provided by instructors as richText HTML tables inside the "Course Assessment Measures" variable. If you see a table with headers like "Criteria / Score / Rating" or "RSC / Objective Alignment" or "MANUSCRIPT / Oral Examination" that is clearly a rubric, do NOT make it a loop. Instead, ensure the section "Course Assessment Measures" is a single richText variable covering that heading's content, and the rubric tables will be injected via HTML. Mark such rubric tables as not loops.
- Ensure these sections become variables (not static): Suggested Additional References, Continuous Quality Improvement Measures, Course Resources, Classroom Policies, and any other major Roman-numeral sections that contain paragraph lists without tables. They must have blockId/endBlockId.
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
2. Use names derived from the document text, not from a fixed backend schema.
3. For tables, include all meaningful data columns. If a table has subheader rows, account for the visible subheaders in field names.
4. For multi-paragraph sections (lists, references, policies), provide both "blockId" (first paragraph) and "endBlockId" (last paragraph in section).
5. Preserve static formatted institutional text as-is unless it is clearly a replaceable value.`;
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
          // Include cellPreview for LLM to see structure, and fullRows sample to detect vMerge
          if (Array.isArray(section.cellPreview) && section.cellPreview.length > 0) {
            compacted.cellPreview = section.cellPreview;
          }
          if (Array.isArray(section.fullRows) && section.fullRows.length > 0) {
            // Provide truncated fullRows (first 2 and row 12 if exists to show vMerge restart)
            const sampleRows = [];
            for (let i = 0; i < Math.min(2, section.fullRows.length); i++) sampleRows.push(section.fullRows[i].map(c => String(c).slice(0,80)));
            if (section.fullRows.length > 12) sampleRows.push(section.fullRows[12].map(c => String(c).slice(0,80)));
            compacted.fullRowsSample = sampleRows;
            compacted.fullRowsLength = section.fullRows.length;
          }
          // Hint about vMerge if col0 has empty strings after row0 (indicating vertical merge)
          if (section.fullRows && section.fullRows.length > 2) {
            const col0HasEmpty = section.fullRows.slice(1, Math.min(5, section.fullRows.length)).some(r => !String(r[0]||"").trim());
            if (col0HasEmpty) compacted.vMergeHint = "Column 0 appears vertically merged (empty cells after row 0 indicate spanned header). Data likely in adjacent column.";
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
