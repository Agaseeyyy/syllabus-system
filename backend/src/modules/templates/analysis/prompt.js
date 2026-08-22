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
- For multi-paragraph text sections (such as References, Resources, Policies, CQI, or reading lists),
  set "source": {"blockId": "p_start", "endBlockId": "p_end"} spanning the full range of paragraphs in that section.
- For every table loop, include the table block ID ("tbl_3") and one prototype row index.
- If a table has title/header rows before its data rows, choose the first data row as templateRowIndex.
- Do not invent fields that are not supported by the document map.
- Do not duplicate the same field as both a standalone variable and a loop field unless the document truly contains both separately.
- Keep output flexible for arbitrary DOCX templates; do not assume a fixed syllabus schema.`;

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
          compacted.text = text.length > 80 ? `${text.substring(0, 80)}...` : text;
        } else if (section.type === "table") {
          compacted.rows = section.rows;
          compacted.cols = section.cols;
          if (Array.isArray(section.headerTexts) && section.headerTexts.length > 0) {
            compacted.headerTexts = section.headerTexts;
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

