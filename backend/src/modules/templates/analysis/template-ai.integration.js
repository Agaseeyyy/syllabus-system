const { AppError } = require('../../../utils/AppError');
const { generateText, jsonSchema, Output } = require('ai');
const { getVercelModel } = require('../../ai/llm/client');
const { SYSTEM_PROMPT, buildTemplateAnalysisPrompt } = require('./prompt');
const { RESPONSE_SCHEMA } = require('./response-schema.constant');
const { normalizeClassification } = require('./normalize-classification');
const { enrichClassification } = require('./enrich-classification');
const { withStructureRenderingMetadata } = require('../structure/rendering');

async function analyzeTemplateStructure(semanticStructure) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError('No sections found in document', 400);
  }

  const userPrompt = buildTemplateAnalysisPrompt(semanticStructure);

  let parsed;
  try {
    const result = await generateText({
      model: getVercelModel(undefined, undefined, 'orchestrator', {
        extraBody: { thinking: { type: "disabled" } },
      }),
      output: Output.object({ schema: jsonSchema(RESPONSE_SCHEMA) }),
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      temperature: 0.0,
      topP: 1.0,
      maxTokens: 16000,
      maxRetries: 3,
      abortSignal: AbortSignal.timeout(300_000),
    });
    parsed = result.output;

    if (!parsed || (!parsed.variables?.length && !parsed.loops?.length && !parsed.lockedFields?.length)) {
      throw new AppError('AI returned empty or trivial classification', 502);
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error('Template AI Analysis Error:', err);
    throw new AppError(
      `AI returned invalid response for template analysis: ${err.message || err}`,
      502
    );
  }

  const normalized = withStructureRenderingMetadata(
    enrichClassification(normalizeClassification(parsed), semanticStructure)
  );

  return normalized;
}

module.exports = {
  analyzeTemplateStructure,
};
