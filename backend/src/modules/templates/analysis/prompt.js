const { TEMPLATE_SECTION_ROLES, TEMPLATE_COLUMN_ROLES } = require("@syllabus-system/shared");

const SYSTEM_PROMPT = `You are a DOCX template structure analyst.

Your job is to propose editable variables, repeatable loops, replaceable system/locked values, and replaceable custom regions from the document map.

Respond in JSON only matching this shape:
{
  "variables": [{"name": "field_name", "label": "Display Label", "sectionTitle": "Section Heading", "locked": false, "binding": "canonical role key or user_input", "confidence": 0.9, "source": {"blockId": "p_5"}, "reason": "why this is a variable"}],
  "loops": [{"name": "loop_name", "label": "Loop Label", "source": {"tableBlockId": "tbl_3", "templateRowIndex": 2}, "section": "", "binding": "", "fields": [{"name": "field_in_row", "label": "Col Header", "cellIndex": 0, "binding": ""}], "gradingRowBindings": [], "requirementRowBindings": [], "reason": "why this is a loop"}],
  "lockedFields": [{"name": "system_field", "value": "current value"}],
  "replaceableRegions": [{"variableName": "snake_case_name", "variableLabel": "Section Heading", "anchorBlockId": "p_10", "tableBlockIds": ["tbl_8"], "paragraphBlockIds": [], "reason": "why this region is instance-specific"}]
}

Rules:
- SEMANTIC MAPPINGS: Emit semanticRole separately from name, label, binding and valueSource. Section/variable/loop roles: ${TEMPLATE_SECTION_ROLES.join(", ")}. Column roles: ${TEMPLATE_COLUMN_ROLES.join(", ")}. Choose meaning from the entire document region and table purpose, not header spelling. A summary topic schedule has role course_outline. The detailed instructional plan with outcomes, activities, assessments and resources has role learning_plan; only its learning_content column receives topic SDG selections. Do not classify a summary outline as learning_plan merely because both contain weeks and topics. A weekly teaching plan has role learning_plan, exactly one week_range column and one learning_content column; these headers can use ANY wording. Weekly activities, outcomes, assessment, resources and references use their respective column roles. A timeframe in a requirements table is requirement_timeframe, never week_range. Use generic when meaning is unclear; staff will review mappings. Do not invent IDs or confirmed flags. Preserve visible labels and storage names separately from roles.
- ROW MAPPINGS: For grading tables emit gradingRowBindings in original data-row order using classStanding, examination, project, total, template, or null if uncertain. For requirements tables emit requirementRowBindings using midterm, final, template, or null. Infer meaning from document context, not exact row wording. These are saved mappings; no regex fallback exists. Staff must review uncertain rows.
- RESOURCE REGION GROUPING: When one parent Course Resources section contains contiguous Instructional Tools and References subsections, map that whole parent region to ONE rich-text variable with resourceContent mixed, binding references, and semanticRole references. Anchor it at the parent heading with source.keepAnchor true, and extend endBlockId through all subsection content, stopping before the next peer section. Alternatively start at the first child heading, preserving the parent outside the region, and omit keepAnchor. Include the internal subsection headings in replacedParagraphs or a replaceable region so they become part of the one editable value; retain the parent heading. Do not also emit child instructional-tools or bibliography variables for the same region. Preserve both internal headings/groupings in its example content. Separate resource fields are appropriate only when their source regions have different parent sections or unrelated ownership. Do not merge unrelated course sections.
- RESOURCE CONTENT: On each resource-related variable emit resourceContent: tools for instructional tools/software/equipment only, references for bibliography/readings only, or mixed only when this one field actually owns both groups. Classify each field from its exact source region and neighboring fields. When source ownership requires separate fields, each must have its own tools or references scope; do not make both mixed. Prefer the single mixed field required by RESOURCE REGION GROUPING when the subheadings share one resource parent. Tools-only variables use semanticRole generic and binding user_input; bibliography and mixed variables use semanticRole references and binding references. Do not infer mixed content merely because a field has exampleContent.
- REFERENCE PURPOSE: For each bibliography/readings region emit referencePurpose: bibliography when it is the complete course bibliography, or additional when its heading or instructions explicitly designate additional/supplementary references rather than all weekly sources. This is independent of resourceContent. Preserve internal reference categories and non-book resources. Do not infer additional merely because a weekly source is absent from the sample list. Omit referencePurpose when uncertain so staff can review it; omitted purpose retains the legacy bibliography contract. Do not set it on tools-only fields.
- OUTCOME MATRIX COLUMNS: Keep the roles distinct in an alignment table. Core Values use semanticRole core_value; Institutional Learning Outcomes use institutional_learning_outcome; Program Educational Objectives use program_educational_objective; Program Outcomes use program_outcome; Course Outcomes use course_outcome. ILO, PEO, and Core Values content that belongs to the uploaded template is preserved as locked template content. Bind only PO cells to the program outcome catalog. Course Outcome cells stay user-authored and AI-editable.
- FIELD SOURCES: Emit valueSource on variables, loops, and loop fields: "template" for permanent template values, "program" for program outcomes/indicators and institutional signatories, "course" for course record values, "grading" for grading weights and computation, "calendar" for course requirement periods and timeframes, "choice" for catalog selections, and "user" for authored syllabus content. Program-managed PO and PI columns use their respective bindings; other writable columns remain valueSource "user". Institutional learning outcomes, program educational objectives, and Core Values that belong to the uploaded template use their specific semantic roles, binding "user_input", valueSource "template", and locked true; preserve their authored text. Course Outcomes columns use semanticRole "course_outcome", binding "course_outcomes", and valueSource "user" so instructors or AI can author them. Never map ILO or PEO columns to the program outcome catalog. Grading tables use valueSource "grading". Preserve EVERY original data row, including totals and static rows, and set source.rowSpan to the full data range. Never invent grading rows or replace the author’s criteria wording. Map percentage columns with binding "grading_percentage" and source "grading"; separate category columns with "grading_category" and source "grading"; Grade Source or assessment description columns with "grading_description" and source "user". When a separate assessment description column exists, the category-only column uses grading_category even if its visible header says Criteria. Do not map both a combined criteria column and a separate description column. A Criteria column that combines category and assessment descriptions with no separate description column uses "grading_criteria" and source "user". Preserve the template's actual headers and column order; never assume the second column holds percentages. SDG focus uses valueSource "choice" and choiceCatalogKey "sdg".
- COURSE REQUIREMENTS: Use valueSource "calendar" ONLY inside a loop with binding "course_requirements", for assessment deliverables grouped by grading period. Preserve original rows and column order. Bind grading period columns to "requirement_period" and timeframe columns to "requirement_timeframe", both valueSource "calendar". Task/deliverable columns use "requirement_tasks" and valueSource "user". Keep each row's period text for deterministic Midterm/Final mapping; never invent dates or copy uploaded task descriptions into a new syllabus. Unrecognized periods require review. Weekly course outlines and learning plans are different tables: their week, duration, timeframe, and contact-hour columns NEVER use "calendar" or requirement bindings. Decide using the whole table's purpose and neighboring columns, never a shared word in a heading. Authored weekly schedules use "user"; explicitly fixed template content uses "template".
- DRAWING TEXT: The document map includes drawing_<index>_p_<paragraph> blocks. Inspect every drawing container independently of the table beside it. Calculation formulas are replaceable system content even when the uploaded values look fixed. Map all paragraphs of a grading computation textbox as ONE rich variable with binding "grading_computation", valueSource "grading", and source.blockId/source.endBlockId spanning the textbox, including its headings and passing-grade note. Institutional vision/mission textboxes stay static. Never combine a drawing range with body paragraphs.
- SIGNATURE BLOCKS: Signature tables marked "signature_table (metadata handled in form pass)" are owned by the form metadata pass; do not emit variables from those tables. The form pass emits exactly one editable prepared_by field with binding "sign_off" and valueSource "user", anchored at the existing Prepared name/value cell, with source.signatoryRole "prepared". Emit every exact name/designation cell in the Prepared column's continuation rows as a sign_off anchor with source.signatoryRole "prepared" only for compiler cleanup, not as an editable field. Keep Reviewed and Approved columns and their distinct signers separate. Additional faculty name/designation paragraphs that continue the Prepared signature block below the table belong to the same prepared group: mark each exact anchor "prepared", not "other" because it is outside the table or because its distant section title is unrelated. Mark source.signatoryRole "other" only for an explicitly distinct non-preparer signer that remains editable, and set its sectionTitle to "Signatures". Never infer ownership from surname/title wording or column order alone. In an explicitly titled Signatures/Signatory section, retain exact sign_off anchors with no role when ownership is unclear, so runtime can fail closed. Use "program_chair_name" / "program_chair_designation" when the signer is identified as the Program Chair, and "dean_name" / "dean_designation" when identified as the Dean. Do not map printed role captions as signer values. If a name and designation are separate paragraphs in one table cell, emit an extra cleanup anchor only when the exact paragraphIndex is present; never invent an index.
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
  - "program_outcomes": only for program outcomes (POs). Never use this binding for institutional learning outcomes (ILOs), program educational objectives (PEOs), or course outcomes (COs). On a loop this marks the rows iterating the PO list; on a field it marks the PO column. If one cell stacks several "PO<n>:" labels instead of one PO per row, still bind that column's field — the layout is detected from the table.
  - "program_indicators": for the indicator column paired with program outcomes. It is program-managed and never instructor-authored.
  - "program_chair_name" / "program_chair_designation": for the program chair's name and title.
  - "dean_name" / "dean_designation": for the dean's name and title.
  - "grading_computation": for the calculation formulas and passing-grade note next to the grading table.
  - "course_description": for course description, course overview, course rationale
  - "cqi_measures": for continuous quality improvement measures, CQI
  - "course_outline": for summary topic schedules and course timeframe outlines
  - "learning_plan": for detailed instructional plans with outcomes, activities, assessments and resources
  - "constructive_alignment": for constructive alignment matrix, curriculum mapping
  - "course_outcomes": for intended learning outcomes, course outcomes
  - "user_input": for preserved template-owned ILO, PEO, and Core Values fields. Pair with semanticRole "institutional_learning_outcome", "program_educational_objective", or "core_value", valueSource "template", and locked true.
  - "course_requirements": for course requirements, major deliverables
  - "grading_system": for grading criteria, grade percentage weights
  - "care_week_flag": on a loop field only — a narrow column whose cell marks that row as a care/break week (e.g. a checkbox or "CARE WEEK" marker column). Emit on every field that serves this role.
- BINDING IS REQUIRED on every non-locked variable: answer with a canonical role key from SEMANTIC BINDINGS, or "user_input" when the faculty member authors that content themselves. An empty binding is a validation failure. Locked static variables may omit it. Loop and loop-field bindings stay optional — only set one for a recognisable role.
- Keep output flexible for arbitrary DOCX templates; do not assume a fixed syllabus schema.
`;

const FORM_METADATA_SYSTEM_PROMPT = `You are a specialized form-table and signature extraction analyst.

Your job is to extract EVERY editable key-value field and faculty signature from the provided form tables and signature blocks.
Signature-table ownership is explicit. The Prepared column's name/value cell is the one canonical editable field: name it "prepared_by", use binding "sign_off", valueSource "user", richText true, sectionTitle "Signatures", and source.signatoryRole "prepared". Do not emit fixed values from the source document. For each exact continuation designation/value cell in that same Prepared column, emit a cleanup-only field with binding "sign_off" and source.signatoryRole "prepared"; runtime removes it from editable variables and the compiler clears that exact cell. Do not mark Reviewed/Approved cells as prepared.
Use program_chair_name/program_chair_designation when the signer is identified as the Program Chair, and dean_name/dean_designation when identified as the Dean. These bindings are filled from settings. Use sign_off for other signers or when the role is genuinely unclear; do not map every signature to sign_off by default. Nearby role captions, designation text, and values are evidence for identifying the signer. Do not infer a role from column order alone.
If a name and designation share one cell, emit separate variables with source.paragraphIndex matching the supplied cell paragraph index only when those indices are present. Never invent an index; otherwise target the whole cell as one field. Do not map the whole cell as an additional scalar. For a generic "Prepared By", "Reviewed By", or "Approved By" heading, inspect the value cell and nearby designation before choosing a binding. Course metadata uses its corresponding canonical binding.

Respond in JSON only matching this shape:
{
  "variables": [
    {
      "name": "field_name",
      "label": "Title Case Label",
      "sectionTitle": "Section Heading (or 'Signatures' for sign-offs)",
      "locked": false,
      "binding": "course_title | course_code | degree_program | credit_units | course_description | prerequisites | semester | academic_year | sdg_focus | contact_hours_lec | contact_hours_lab | consultation_hours | instructor_email | program_chair_name | program_chair_designation | dean_name | dean_designation | sign_off | user_input",
      "confidence": 0.99,
      "source": { "blockId": "<tableBlockId_or_pId>", "rowIndex": <exact_0_indexed_rowIndex>, "cellIndex": <exact_0_indexed_cellIndex>, "paragraphIndex": <optional_exact_cell_paragraphIndex> },
      "reason": "why this is a form field"
    }
  ]
}

Rules:
1. Extract EVERY key-value metadata row in the table (Degree Program, Course Code, Course Title/Name, Credit Units, SDG Focus, Contact Hours for Lec/Lab, Prerequisites, Consultation Hours, Instructor Email, Course Description, etc.). Do not skip any row.
2. For Course Description: If the label "J. COURSE DESCRIPTION :" is on one row (e.g. rowIndex 11) and the actual course description text is in the subsequent row (e.g. rowIndex 12), target the row containing the text (rowIndex: 12, cellIndex: 0) so the description text is replaced and set "binding": "course_description".
3. For Contact Hours: emit separate variables for Lec and Lab targeting their respective value cells.
4. For signature tables/blocks, emit variables for signer values, not printed captions. The Prepared name/value cell uses the single canonical "prepared_by" variable above. Separate continuation cells in the Prepared column, such as a designation row beneath the name, are exact cleanup-only sign_off anchors with source.signatoryRole "prepared"; do not expose them as editable fields. Use the Program Chair and Dean bindings when nearby text identifies those roles; use "sign_off" plus source.signatoryRole "other" for an explicitly distinct non-preparer signer. Set sectionTitle to "Signatures". For name/designation paragraphs continuing the Prepared signature block below the table, mark each exact anchor "prepared"; do not mark them "other" because they are outside the table or because they carry a distant section title. If ownership is unclear, omit signatoryRole so runtime can reject the unresolved signature anchor.
5. Use the EXACT 0-indexed rowIndex and cellIndex provided in the table rowsData.
6. Use clean snake_case names and consistent Title Case labels (preserve acronyms like SDG, BSIT, IT, LEC, LAB verbatim).
7. Assign the appropriate canonical "binding" string when matching a known metadata type; otherwise assign "user_input". Never leave the binding empty — it is a validation failure.
`;

function buildTemplateAnalysisPrompt(semanticStructure, previousStructure) {
  const previousMapping = summarizePreviousMapping(previousStructure);
  const previousMappingContext = previousMapping
    ? `\nPrevious revision mapping (advisory only; the new DOCX is authoritative):\n${JSON.stringify(previousMapping, null, 2)}\n\nKeep a previous binding only when the new field clearly has the same meaning. Do not copy old fixed values or lock decisions. If the field meaning changed, use the binding that fits the new document.\n`
    : "";

  return `Analyze this DOCX document map and suggest template tags (repeating loops, replaceable regions, and multi-paragraph sections).

${JSON.stringify(compactForMacroPrompt(semanticStructure), null, 2)}
${previousMappingContext}

Return JSON only matching the schema shown in the system prompt.`;
}

function summarizePreviousMapping(structure) {
  if (!structure || typeof structure !== "object") return null;
  const variables = (structure.variables ?? []).map((field) => ({
    name: field.name,
    label: field.label,
    binding: field.binding,
    semanticRole: field.semantic?.role,
    valueSource: field.valueSource,
    choiceCatalogKey: field.choiceCatalogKey,
    source: field.source && {
      blockId: field.source.blockId,
      rowIndex: field.source.rowIndex,
      cellIndex: field.source.cellIndex,
      paragraphIndex: field.source.paragraphIndex,
    },
  }));
  const loops = (structure.loops ?? []).map((loop) => ({
    name: loop.name,
    label: loop.label,
    binding: loop.binding,
    semanticRole: loop.semantic?.role,
    valueSource: loop.valueSource,
    source: loop.source && {
      tableBlockId: loop.source.tableBlockId,
      templateRowIndex: loop.source.templateRowIndex,
    },
    fields: (loop.fields ?? []).map((field) => ({
      name: field.name,
      label: field.label,
      binding: field.binding,
      semanticRole: field.semantic?.role,
      valueSource: field.valueSource,
      choiceCatalogKey: field.choiceCatalogKey,
      cellIndex: field.cellIndex,
    })),
  }));
  return variables.length || loops.length ? { variables, loops } : null;
}

function buildFormMetadataPrompt(formSections, previousStructure) {
  const formBindings = new Set([
    "course_title", "course_code", "degree_program", "credit_units",
    "course_description", "prerequisites", "semester", "academic_year",
    "contact_hours_lec", "contact_hours_lab", "consultation_hours",
    "instructor_email", "sign_off", "program_chair_name",
    "program_chair_designation", "dean_name", "dean_designation", "sdg_focus",
  ]);
  const previousFields = (summarizePreviousMapping(previousStructure)?.variables ?? [])
    .filter((field) => formBindings.has(field.binding));
  const previousContext = previousFields.length
    ? `\nPrevious revision metadata mappings (hints only; do not copy fixed values or lock decisions). Re-evaluate every sign_off by its nearby role text; replace that generic binding with program_chair_name/program_chair_designation or dean_name/dean_designation when the new document identifies the role.\n${JSON.stringify(previousFields, null, 2)}\n`
    : "";

  return `Extract all key-value metadata fields and signature variables from these form tables and signature blocks.

${JSON.stringify(formSections, null, 2)}
${previousContext}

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

function isSignatureTableBlock(section) {
  const rows = section.fullRows ?? [];
  if (rows.length > 10) return false;
  const text = rows.flat().map((cell) => String(cell ?? "")).join(" ");
  return /\b(?:prepared\s+by|reviewed\s+by|approved\s+by|signed\s+by|signature|signatories|signatory|program\s+chair(?:person)?|dean(?:\s+(?:name|signature))?)\b/i.test(text);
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
          const text = String(section.fullText ?? section.text ?? "").trim();
          // A drawing is its own editable container. Its formulas and notes
          // must reach the classifier intact, rather than as preview snippets.
          compacted.text = Number.isInteger(section.drawingIndex) || text.length <= 120
            ? text : `${text.substring(0, 120)}...`;
          if (section.align === "center") compacted.align = "center";
          if (Number.isInteger(section.drawingIndex)) {
            compacted.drawingIndex = section.drawingIndex;
            compacted.drawingParagraphIndex = section.drawingParagraphIndex;
          }
        } else if (section.type === "table") {
          compacted.rows = section.rows;
          compacted.cols = section.cols;

          const rows = section.fullRows ?? [];
          const isFormTable = isFormTableBlock(section);
          const isSignatureTable = isSignatureTableBlock(section);

          if (isSignatureTable) {
            compacted.tableRole = "signature_table (metadata handled in form pass)";
            if (rows.length > 0) compacted.preview = rows.slice(0, 3).map((r) => r.map((c) => String(c ?? "").slice(0, 60)));
          } else if (isFormTable) {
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
      const isSignatureTable = isSignatureTableBlock(s) || s.blockId === lastTableId && s.rows <= 3 && s.cols >= 2;

      if (isFormTable || isSignatureTable) {
        formSections.push({
          blockId: s.blockId,
          type: "table",
          role: isSignatureTable ? "signature_table" : "form_table",
          rows: s.rows,
          cols: s.cols,
          rowsData: rows.map((r, rIdx) => ({
            rowIndex: rIdx,
            cells: r.map((c, cIdx) => {
              const str = String(c ?? "").trim();
              return {
                cellIndex: cIdx,
                text: str.length > 120 ? `${str.slice(0, 120)}...` : str,
                paragraphs: s.cellParagraphs?.[rIdx]?.[cIdx],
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
  summarizePreviousMapping,
};
