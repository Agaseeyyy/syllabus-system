const { AppError } = require("../../../utils/AppError");
const { generateObject, jsonSchema } = require("ai");
const { getVercelModel } = require("../../ai/llm/client");
const {
  SYSTEM_PROMPT,
  buildTemplateAnalysisPrompt,
} = require("./prompt");
const { RESPONSE_SCHEMA } = require("./response-schema.constant");
const {
  normalizeClassification,
} = require("./normalize-classification");
const {
  enrichClassification,
} = require("./enrich-classification");
const {
  withStructureRenderingMetadata,
} = require("../structure/rendering");

async function analyzeTemplateStructure(semanticStructure) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError("No sections found in document", 400);
  }

  const userPrompt = buildTemplateAnalysisPrompt(semanticStructure);

  let parsed;
  try {
    const result = await generateObject({
      model: getVercelModel(undefined, undefined, "orchestrator"),
      schema: jsonSchema(RESPONSE_SCHEMA),
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      temperature: 0.4,
      maxTokens: 6000,
    });
    parsed = result.object;
  } catch {
    throw new AppError("AI returned invalid response for template analysis", 502);
  }

  const normalized = withStructureRenderingMetadata(
    enrichClassification(normalizeClassification(parsed), semanticStructure),
  );

  return normalized;
}

module.exports = {
  analyzeTemplateStructure,
};
