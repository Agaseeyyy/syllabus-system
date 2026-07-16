const { AppError } = require("../../../utils/AppError");
const { createLLMClient } = require("../../ai/llm/client");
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

const llm = createLLMClient();

async function analyzeTemplateStructure(semanticStructure) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError("No sections found in document", 400);
  }

  const userPrompt = buildTemplateAnalysisPrompt(semanticStructure);
  console.log("[AI] User prompt sent to LLM:\n", userPrompt);

  const result = await llm.chatCompletion({
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    responseFormat: {
      type: "json_schema",
      json_schema: {
        name: "template-analysis",
        schema: RESPONSE_SCHEMA,
      },
    },
    temperature: 0.4,
    maxTokens: 6000,
  });

  let parsed;
  try {
    parsed = JSON.parse(result.text);
  } catch {
    throw new AppError("AI returned invalid JSON for template analysis", 502);
  }

  console.log("[AI] Parsed result:", JSON.stringify(parsed, null, 2));

  const normalized = withStructureRenderingMetadata(
    enrichClassification(normalizeClassification(parsed), semanticStructure),
  );

  console.log("[AI] Normalized result:", JSON.stringify(normalized, null, 2));

  return normalized;
}

module.exports = {
  analyzeTemplateStructure,
};
