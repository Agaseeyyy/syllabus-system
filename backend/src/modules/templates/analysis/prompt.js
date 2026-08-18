const SYSTEM_PROMPT = `You are a DOCX template structure analyst.

Your job is to propose editable variables, repeatable loops, and replaceable system/locked values from the document map you receive.

Respond in JSON only matching this shape:
{
  "variables": [{"name": "field_name", "label": "Display Label", "sectionTitle": "Section Heading", "locked": false, "binding": "", "confidence": 0.9, "source": {"blockId": "p_5"}, "reason": "why this is a variable"}],
  "loops": [{"name": "loop_name", "label": "Loop Label", "source": {"tableBlockId": "t_1", "templateRowIndex": 2}, "section": "", "fields": [{"name": "field_in_row", "label": "Col Header", "cellIndex": 0}], "reason": "why this is a loop"}],
  "lockedFields": [{"name": "system_field", "value": "current value"}]
}

Rules:
- Prefer the document's own labels and table headers. Do not rely on fixed syllabus field names.
- Use snake_case names derived from the visible label/header text.
- For each variable, set "sectionTitle" to the actual section heading under which the field appears in the document (e.g. "Course Information", "Signatures & Approvals", "Course Assessment Measures", etc.).
- For each loop, set "label" to the human-readable section/table title (e.g. "Constructive Alignment Matrix", "Course Outline and Timeframe", "Learning Plan").
- A variable is a single field that should be replaced by one value.
- A loop is a repeating table row, numbered/bulleted list, or repeated paragraph/content block.
- Locked fields are replaceable system-owned values that should be injected by the system.
- Preserve complex static formatted blocks in the DOCX by default. Institutional Front Matter (Vision, Mission, Quality Policy, Core Values, College Goals, General Objectives, and Specific Objectives of the College) is permanent static boilerplate. NEVER create loops or variables for Institutional VMGO/Goals/Objectives in the front matter. Do not turn static formatted prose into locked fields unless the document clearly expects that content to be replaced.
- If a line or table cell contains both a visible label and a value, target only the replaceable value. Preserve labels, numbering, punctuation, tabs, and surrounding static text.
- For every suggested variable, include a source pointing to the exact paragraph or table cell.
  Use source.blockId for both: paragraph ids ("p_12") and table ids ("tbl_3"). For table cells
  also set rowIndex and cellIndex. Do not use tableBlockId for variables.
- For every table loop, include the table block ID and one prototype row index.
- For every list or paragraph/content loop, you MUST include startBlockId, endBlockId, and loopOver. Use the startBlockId and endBlockId values provided in the listGroups data — do not guess or omit them.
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
4. For numbered or bulleted repeated content, create a loop using the listGroup's startBlockId, endBlockId, and set source.loopOver="list". Do NOT use templateRowIndex for list loops.
5. Preserve static formatted institutional text as-is unless it is clearly a replaceable value.`;
}

function compactForPrompt(semanticStructure) {
  const firstSubstantiveTable = (semanticStructure.sections ?? []).find(
    (s) => s.type === "table" && (s.rows >= 3 || s.cols >= 3),
  );
  const startPos = firstSubstantiveTable ? firstSubstantiveTable.position : 0;

  const validListGroups = (semanticStructure.listGroups ?? []).filter((g) => {
    const lastItemPos = Math.max(
      ...(g.items ?? []).map((i) => i.position ?? 0),
      0,
    );
    return lastItemPos >= startPos;
  });

  return {
    sections: (semanticStructure.sections ?? [])
      .filter((section) => {
        if (section.type === "table") return true;
        if (section.list) return true;

        const text = section.text || "";
        if (text.includes("{") || text.includes("}")) return true;
        if (text.length < 80) return true;

        return false;
      })
      .map((section) => {
        const compacted = {
          id: section.id,
          blockId: section.blockId,
          type: section.type,
          position: section.position,
        };

        if (section.type === "paragraph") {
          compacted.text = section.text;
          if (section.list) {
            compacted.list = section.list;
          }
        } else if (section.type === "table") {
          compacted.rows = section.rows;
          compacted.cols = section.cols;
          compacted.headerTexts = section.headerTexts;
          compacted.cellPreview = section.cellPreview;
          compacted.repeatable = section.repeatable;
        }

        return compacted;
      }),
    listGroups: validListGroups.map((group) => ({
      id: group.id,
      numId: group.numId,
      level: group.level,
      startBlockId: group.startBlockId,
      endBlockId: group.endBlockId,
      itemCount: group.itemCount,
      items: (group.items ?? []).map((item) => ({
        id: item.id,
        blockId: item.blockId,
        type: item.type,
        text: item.text,
        list: item.list,
        position: item.position,
      })),
    })),
  };
}

module.exports = {
  SYSTEM_PROMPT,
  buildTemplateAnalysisPrompt,
  compactForPrompt,
};
