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
- For every table loop, include the table block ID ("tbl_3") and one prototype row index.
- If a table has title/header rows before its data rows, choose the first data row as templateRowIndex.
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
- REPLACEABLE REGIONS: When a section contains one or more tables whose content is
  instance-specific evaluation material (criteria/score/rating grids, rubrics,
  per-course assessment tables) that instructors would rewrite per course or per
  subject, group that section into ONE "replaceableRegions" entry:
  {"variableName": "snake_case_name_derived_from_heading",
   "variableLabel": "<the section heading>",
   "anchorBlockId": "<paragraph blockId of the section heading>",
   "tableBlockIds": [<every instance-specific table blockId in the section>],
   "paragraphBlockIds": [<paragraph blockIds between heading and next section, if any>],
   "reason": "<why instance-specific>"}
  The region becomes one editable rich text field: its tables are removed from
  generated documents and the field content (any mix of paragraphs and tables) is
  inserted right after the anchor heading. Judge "instance-specific" semantically:
  content that changes per course or subject. Institutional static content
  (vision, mission, policies) is never a replaceable region. Do not create loops
  for these tables.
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
