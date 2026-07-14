const { GoogleGenAI, ThinkingLevel } = require("@google/genai");
const { AppError } = require("../../../utils/AppError");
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

const genai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  httpOptions: {
    retryOptions: {
      attempts: 10,
    },
  },
});

async function analyzeTemplateStructure(semanticStructure) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError("No sections found in document", 400);
  }

  const userPrompt = buildTemplateAnalysisPrompt(semanticStructure);
  console.log("[AI] User prompt sent to LLM:\n", userPrompt);

  const stream = await genai.models.generateContentStream({
    model: "gemma-4-31b-it",
    contents: userPrompt,
    config: {
      systemInstruction: SYSTEM_PROMPT,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MINIMAL,
      },
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0.4,
      maxOutputTokens: 6000,
    },
  });

  let rawText = "";
  for await (const chunk of stream) {
    if (chunk.text) rawText += chunk.text;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AppError("AI returned invalid JSON for template analysis", 502);
  }

  console.log("[AI] Parsed result:", JSON.stringify(parsed, null, 2));

  const result = withStructureRenderingMetadata(
    enrichClassification(normalizeClassification(parsed), semanticStructure),
  );

  console.log("[AI] Normalized result:", JSON.stringify(result, null, 2));

  return result;
}

module.exports = {
  analyzeTemplateStructure,
};
