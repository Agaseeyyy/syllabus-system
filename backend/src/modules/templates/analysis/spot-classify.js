"use strict";

const { generateText } = require("ai");
const { getVercelModel } = require("../../../shared/lib/llm-client");
const { AppError } = require("../../../shared/utils/AppError");

const SPOT_SYSTEM_PROMPT = `You are a DOCX template structure analyzer.
Analyze the provided single table or section from an academic syllabus template.
Classify it into one of these 3 universal modes:

1. "static": Institutional front-matter boilerplate (e.g. Vision, Mission, Core Values, Quality Policy, Institutional Goals & Objectives). Should remain untouched in the template without row editing.
2. "loop": Repeatable dynamic data table where rows/criteria are populated per course (e.g. Teaching-Learning Matrix, Course Outline, Assessment Tasks, Grading System / Criteria Breakdown, Course Requirements).
3. "variable": Single document field or dynamic rich text block (e.g. Course Description, Course Resources, Classroom Policies, instance-specific custom rubric HTML).

Respond in JSON only matching this shape:
{
  "mode": "static" | "loop" | "variable",
  "confidence": 0.95,
  "reason": "1-sentence explanation of why this mode fits",
  "name": "snake_case_name",
  "label": "Clean Title Case Label",
  "sectionTitle": "Exact Section Heading (e.g. I. OUTCOME-BASED CURRICULUM FRAMEWORK)",
  "fields": [
    {"name": "column_field_name", "label": "Column Header", "cellIndex": 0}
  ]
}

Rules:
- For "static": fields array must be empty.
- For "variable": fields array must be empty.
- For "loop": fields array should list meaningful data columns (with cellIndex).
- Always use Title Case for labels.
`;

function buildSpotPrompt(section, surroundingHeading) {
  if (section.type === "paragraph") {
    return `Classify this text/paragraph block from the document:
Block ID: ${section.blockId || "p_target"}
Text Content: ${JSON.stringify(String(section.fullText || section.text || "").slice(0, 300))}
Containing / Preceding Heading: ${JSON.stringify(surroundingHeading || "General")}

Return JSON only.`;
  }

  const sampleRows = (section.fullRows || section.cellPreview || []).slice(0, 3).map((r) =>
    (Array.isArray(r) ? r : []).map((c) => String(c || "").slice(0, 80))
  );

  return `Classify this table from the document:
Table ID: ${section.blockId || "tbl_target"}
Rows: ${section.rows || sampleRows.length}, Cols: ${section.cols || (sampleRows[0] || []).length}
Header Texts: ${JSON.stringify(section.headerTexts || [])}
Sample Rows: ${JSON.stringify(sampleRows)}
Containing / Preceding Heading: ${JSON.stringify(surroundingHeading || "General")}

Return JSON only.`;
}

async function spotClassifyBlock({ blockId, tableData, semanticStructure }) {
  let targetSection = tableData;

  let surroundingHeading = "";
  if (semanticStructure?.sections) {
    const sections = semanticStructure.sections;
    const targetIdx = sections.findIndex((s) => s.blockId === blockId);
    if (targetIdx !== -1) {
      targetSection = sections[targetIdx];
      // Find nearest preceding paragraph heading
      for (let i = targetIdx - 1; i >= 0; i--) {
        const s = sections[i];
        if (s.type === "paragraph" && String(s.fullText || "").trim().length > 0) {
          const txt = String(s.fullText).trim();
          if (/^[IVXLCDM0-9]+[\.\)]/i.test(txt) || txt.length < 60) {
            surroundingHeading = txt;
            break;
          }
        }
      }
    }
  }

  if (!targetSection) {
    throw new AppError(`Block ${blockId} not found for spot classification`, 404);
  }

  const prompt = buildSpotPrompt(targetSection, surroundingHeading);

  try {
    const result = await generateText({
      model: getVercelModel({
        extraBody: { thinking: { type: "disabled" }, reasoning_effort: "low" },
      }),
      system: SPOT_SYSTEM_PROMPT,
      prompt,
      temperature: 0.0,
      maxTokens: 1000,
      abortSignal: AbortSignal.timeout(60_000),
    });

    const raw = (result.text || "").trim();
    const firstBrace = raw.indexOf("{");
    const lastBrace = raw.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1) {
      throw new AppError("AI returned no JSON for spot classification", 502);
    }
    const parsed = JSON.parse(raw.substring(firstBrace, lastBrace + 1));

    const defaultRowIndex = (targetSection.headerRowIndex ?? 0) + 1;
    const templateRowIndex = Number.isInteger(parsed.templateRowIndex)
      ? parsed.templateRowIndex
      : defaultRowIndex;

    return {
      blockId: targetSection.blockId || blockId,
      mode: ["static", "loop", "variable"].includes(parsed.mode) ? parsed.mode : "static",
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0.9,
      reason: parsed.reason || "Spot classified by AI",
      name: parsed.name || "section_field",
      label: parsed.label || "Section Field",
      sectionTitle: parsed.sectionTitle || surroundingHeading || "General Fields",
      templateRowIndex,
      fields: Array.isArray(parsed.fields) ? parsed.fields : [],
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error("[spotClassifyBlock] Error:", err);
    throw new AppError(`Failed to spot classify block: ${err.message}`, 502);
  }
}

module.exports = {
  spotClassifyBlock,
};
