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
      maxTokens: 16000,
      maxRetries: 3,
      abortSignal: AbortSignal.timeout(300_000),
      experimental_repairText: async ({ text }) => {
        const match = text.match(/\{[\s\S]*\}/);
        return match ? match[0] : text;
      },
    });
    parsed = result.object;
  } catch (err) {
    console.error("Template AI Analysis Error:", err);
    throw new AppError(
      `AI returned invalid response for template analysis: ${err.message || err}`,
      502,
    );
  }

  const normalized = withStructureRenderingMetadata(
    enrichClassification(normalizeClassification(parsed), semanticStructure),
  );

  return normalized;
}

module.exports = {
  analyzeTemplateStructure,
};
