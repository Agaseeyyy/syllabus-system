const SYSTEM_PROMPT = `You are a DOCX template structure analyst.

Your job is to propose editable variables, repeatable loops, replaceable system/locked values, and replaceable custom regions from the document map.

Respond in JSON only matching this shape:
{
  "variables": [{"name": "field_name", "label": "Display Label", "sectionTitle": "Section Heading", "locked": false, "binding": "canonical role key or user_input", "confidence": 0.9, "source": {"blockId": "p_5"}, "reason": "why this is a variable"}],
  "loops": [{"name": "loop_name", "label": "Loop Label", "source": {"tableBlockId": "tbl_3", "templateRowIndex": 2}, "section": "", "binding": "", "fields": [{"name": "field_in_row", "label": "Col Header", "cellIndex": 0, "binding": ""}], "reason": "why this is a loop"}],
  "lockedFields": [{"name": "system_field", "value": "current value"}],
  "replaceableRegions": [{"variableName": "snake_case_name", "variableLabel": "Section Heading", "anchorBlockId": "p_10", "tableBlockIds": ["tbl_8"], "paragraphBlockIds": [], "reason": "why this region is instance-specific"}]
}

Rules:
- Prefer the document's own labels and table headers. Do not rely on fixed syllabus field names.
- Use snake_case names derived from the visible label/header text.
- LABELS IN CONSISTENT TITLE CASE: Every 'label' (variable, loop, and loop field) MUST be formatted in clean, proper Title Case. Preserve acronyms (PO, CO, PI, CI, SDG, IT, BSIT, CS, OBE, etc.) verbatim.
- For each variable, set "sectionTitle" to the EXACT text of the section heading paragraph verbatim including numbering.
- SECTION ORDER PRESERVATION: emit "variables" and "loops" arrays in top-to-bottom document order.
- A variable is a single field that should be replaced by one value.
- A loop is a repeating table row block.
- Preserve complex static formatted blocks in the DOCX by default. Institutional Front Matter (Vision, Mission, Quality Policy, Core Values, College Goals, General Objectives) is permanent static boilerplate.
- TITLE-PAGE FIELDS: In the centered title block before the first section heading, each short standalone paragraph whose entire text is a per-instance value — the course title line, the term/semester and academic year line — is ONE replaceable variable with "source": {"blockId": "<paragraphBlockId>"}, and its "sectionTitle" is the title block's main heading line text verbatim (the line above them, e.g. "SYLLABUS"). Only two lines in that block stay fixed text, identified by position not meaning: the block's own first heading line, which is the "sectionTitle" you just wrote (e.g. "SYLLABUS", "COURSE SYLLABUS"), and a single small linking word between headings (e.g. "IN"). NEVER emit a variable for those two, under any name, locked or editable. Any other short standalone line in the block — including a bare course or subject title line such as "INDEXING AND ABSTRACTING" — is a per-instance value and MUST be emitted as its own variable, even though it names the document's subject. Long institutional prose stays static even when centered.
- MULTI-PARAGRAPH CONTENT SECTIONS: For any major section consisting of text paragraphs or bulleted/numbered lists (such as Suggested Additional References, Continuous Quality Improvement Measures, Course Resources, Classroom Policies, Grading Policies), emit a variable with "source": {"blockId": "<firstParagraphBlockId>", "endBlockId": "<lastParagraphBlockIdInThisSection>"} spanning the entire section body up to the next heading or table.
- Standard structured syllabus tables — such as Teaching-Learning Matrix, Course Outline/Timeframe, Course Requirements, and Grading System (Criteria, Percentage, Grade Source) — MUST be emitted as LOOPS in the "loops" array with their prototype data rows.
- REPLACEABLE REGIONS: When a section contains complex custom scoring rubrics (e.g. detailed analytic rubrics with 4-level performance descriptor grids, thesis defense criteria) that instructors rewrite per course as freeform tables, group them into "replaceableRegions":
  {"variableName": "snake_case_name_derived_from_heading",
   "variableLabel": "<the section heading>",
   "anchorBlockId": "<paragraph blockId of the section heading>",
   "tableBlockIds": [<every instance-specific rubric table blockId in the section>],
   "paragraphBlockIds": [<paragraph blockIds between heading and next section, if any>],
   "reason": "<why instance-specific>"}
  The region becomes one editable rich text field. Do not group standard single Grading System tables or Course Requirements tables into replaceableRegions.
- If a table has column header rows, choose the first data row (usually 1) as templateRowIndex. If a table starts immediately with data rows without a column header row, choose 0 as templateRowIndex. If a table has a top title banner row spanning all columns (e.g. "INTENDED LEARNING OUTCOMES") followed by column headers in row 1, data starts at row 2 (templateRowIndex: 2).
- MERGED-LABEL MATRIX TABLES: In 4-column outcome matrices (e.g. Program Outcomes on Col 0, Program Indicators on Col 2), row 0 is the FIRST data row (PO1/PI 1), NOT a header row.
  - The Program Outcomes group MUST have templateRowIndex: 0, rowSpan: <rows in PO group>
  - The Course Outcomes group starts at templateRowIndex: <start row of CO group, e.g. 12>
  - protectedColIndices must be [0, 2]
  - Loop fields target cellIndex: 1 (Outcome) and cellIndex: 3 (Indicator)
- MULTI-GROUP MATRICES: When a merged-label table contains MULTIPLE row groups (each group = one tall label cell in a label column), emit ONE LOOP PER GROUP:
  - "source": {"tableBlockId": "...", "templateRowIndex": <first data row of the group>, "rowSpan": <number of rows in the group>, "groupLabel": "<the merged label text>"}
  - field names and labels derived from each group's own label text
  - same "protectedColIndices" for every group loop of that table
- SEMANTIC BINDINGS: When a variable, loop, or loop field clearly maps to a standard syllabus semantic role, emit its canonical "binding" key. Bindings drive row counts, anchoring, and metadata autofill, so prefer a binding whenever the role is recognisable even under unusual label wording. Use ONLY keys listed below, verbatim — any other key fails validation; when no listed key fits a loop or loop field, leave its binding empty:
  - "course_title": for the course title or course name line
  - "degree_program": for the degree program, program name, or program/strand the course belongs to (e.g. "Bachelor of Science in Computer Science"). Never reuse course_title for this row.
  - "semester": for the term/semester line, including when combined with the academic year
  - "academic_year": for a standalone academic year line
  - "references": for book lists, reading materials, suggested references, bibliographies, course resources
  - "program_outcomes": for program outcomes, student outcomes, program educational objectives. On a loop this marks the rows iterating the PO list; on a locked anchor field it marks the column holding the PO label/anchor text. If one cell stacks several "PO<n>:" labels instead of one PO per row, still bind that column's field — the layout is detected from the table.
  - "course_description": for course description, course overview, course rationale
  - "cqi_measures": for continuous quality improvement measures, CQI
  - "course_outline": for weekly topic schedules, course timeframe outline
  - "constructive_alignment": for constructive alignment matrix, curriculum mapping
  - "course_outcomes": for intended learning outcomes, course outcomes
  - "course_requirements": for course requirements, major deliverables
  - "grading_system": for grading criteria, grade percentage weights
  - "care_week_flag": on a loop field only — a narrow column whose cell marks that row as a care/break week (e.g. a checkbox or "CARE WEEK" marker column). Emit on every field that serves this role.
- BINDING IS REQUIRED on every non-locked variable: answer with a canonical role key from SEMANTIC BINDINGS, or "user_input" when the faculty member authors that content themselves. An empty binding is a validation failure. Locked static variables may omit it. Loop and loop-field bindings stay optional — only set one for a recognisable role.
- Keep output flexible for arbitrary DOCX templates; do not assume a fixed syllabus schema.
`;

const FORM_METADATA_SYSTEM_PROMPT = `You are a specialized form-table and signature extraction analyst.

Your job is to extract EVERY editable key-value field and faculty signature from the provided form tables and signature blocks.

Respond in JSON only matching this shape:
{
  "variables": [
    {
      "name": "field_name",
      "label": "Title Case Label",
      "sectionTitle": "Section Heading (or 'Signatures' for sign-offs)",
      "locked": false,
      "binding": "course_title | course_code | degree_program | credit_units | course_description | prerequisites | sdg_focus | contact_hours_lec | contact_hours_lab | consultation_hours | instructor_email | sign_off | user_input",
      "confidence": 0.99,
      "source": { "blockId": "<tableBlockId_or_pId>", "rowIndex": <exact_0_indexed_rowIndex>, "cellIndex": <exact_0_indexed_cellIndex> },
      "reason": "why this is a form field"
    }
  ]
}

Rules:
1. Extract EVERY key-value metadata row in the table (Degree Program, Course Code, Course Title/Name, Credit Units, SDG Focus, Contact Hours for Lec/Lab, Prerequisites, Consultation Hours, Instructor Email, Course Description, etc.). Do not skip any row.
2. For Course Description: If the label "J. COURSE DESCRIPTION :" is on one row (e.g. rowIndex 11) and the actual course description text is in the subsequent row (e.g. rowIndex 12), target the row containing the text (rowIndex: 12, cellIndex: 0) so the description text is replaced and set "binding": "course_description".
3. For Contact Hours: emit separate variables for Lec and Lab targeting their respective value cells.
4. For signature tables/blocks, emit ONE variable for EVERY column/role in the signature block (Prepared By, Reviewed By, Approved By, Dean, Department Chair, etc.) with sectionTitle "Signatures" and "binding": "sign_off".
5. Use the EXACT 0-indexed rowIndex and cellIndex provided in the table rowsData.
6. Use clean snake_case names and consistent Title Case labels (preserve acronyms like SDG, BSIT, IT, LEC, LAB verbatim).
7. Assign the appropriate canonical "binding" string when matching a known metadata type; otherwise assign "user_input". Never leave the binding empty — it is a validation failure.
`;

function buildTemplateAnalysisPrompt(semanticStructure) {
  return `Analyze this DOCX document map and suggest template tags (repeating loops, replaceable regions, and multi-paragraph sections).

${JSON.stringify(compactForMacroPrompt(semanticStructure), null, 2)}

Return JSON only matching the schema shown in the system prompt.`;
}

function buildFormMetadataPrompt(formSections) {
  return `Extract all key-value metadata fields and signature variables from these form tables and signature blocks.

${JSON.stringify(formSections, null, 2)}

Return JSON only matching the schema with all extracted variables.`;
}

// A tab-built grid glues the separator into the value cell (":  IT 316"), so the trailing-colon
// test misses it and the grid shape itself is the key-value evidence.
function isFormTableBlock(section) {
  if (section.synthetic) return true;
  const rows = section.fullRows ?? [];
  return rows.some(
    (r) =>
      Array.isArray(r) &&
      r.some((c) => {
        const text = String(c ?? "").trim();
        return text === ":" || text.endsWith(":");
      }),
  );
}

function compactForMacroPrompt(semanticStructure) {
  const sections = semanticStructure.sections ?? [];

  return {
    sections: sections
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
          if (section.align === "center") compacted.align = "center";
        } else if (section.type === "table") {
          compacted.rows = section.rows;
          compacted.cols = section.cols;

          const rows = section.fullRows ?? [];
          const isFormTable = isFormTableBlock(section);

          if (isFormTable) {
            compacted.tableRole = "form_table (metadata handled in form pass)";
            if (rows.length > 0) compacted.preview = rows.slice(0, 2).map((r) => r.map((c) => String(c ?? "").slice(0, 40)));
          } else {
            compacted.tableRole = "data_table";
            if (rows.length > 0) {
              const sampleRows = [];
              for (let i = 0; i < Math.min(3, rows.length); i++) {
                sampleRows.push({
                  rowIndex: i,
                  cells: rows[i].map((c) => String(c ?? "").slice(0, 60)),
                });
              }
              if (rows.length > 12) {
                sampleRows.push({
                  rowIndex: 12,
                  cells: rows[12].map((c) => String(c ?? "").slice(0, 60)),
                });
              }
              compacted.sampleRows = sampleRows;
            }
            if (rows.length > 2) {
              const col0HasEmpty = rows.slice(1, Math.min(5, rows.length)).some((r) => !String(r[0] || "").trim());
              if (col0HasEmpty) compacted.vMergeHint = "Column 0 appears vertically merged. Data in adjacent columns.";
            }
          }
        }

        return compacted;
      }),
  };
}

function extractFormAndSignatureSections(semanticStructure) {
  const sections = semanticStructure.sections ?? [];
  const tableSections = sections.filter((s) => s.type === "table");
  const lastTableId = tableSections.length > 0 ? tableSections[tableSections.length - 1].blockId : null;

  const formSections = [];
  for (const s of sections) {
    if (s.type === "table") {
      const rows = s.fullRows ?? [];
      const isFormTable = isFormTableBlock(s);
      const isSignatureTable = s.blockId === lastTableId && s.rows <= 3 && s.cols >= 2;

      if (isFormTable || isSignatureTable) {
        formSections.push({
          blockId: s.blockId,
          type: "table",
          role: isFormTable ? "form_table" : "signature_table",
          rows: s.rows,
          cols: s.cols,
          rowsData: rows.map((r, rIdx) => ({
            rowIndex: rIdx,
            cells: r.map((c, cIdx) => {
              const str = String(c ?? "").trim();
              return {
                cellIndex: cIdx,
                text: str.length > 120 ? `${str.slice(0, 120)}...` : str,
              };
            }),
          })),
        });
      }
    }
  }
  return formSections;
}

module.exports = {
  SYSTEM_PROMPT,
  FORM_METADATA_SYSTEM_PROMPT,
  buildTemplateAnalysisPrompt,
  buildFormMetadataPrompt,
  extractFormAndSignatureSections,
  compactForMacroPrompt,
};
