const { AppError } = require('../../../shared/utils/AppError');
const { generateText } = require('ai');
const { getVercelModel } = require('../../ai/llm/client');
const { SYSTEM_PROMPT, buildTemplateAnalysisPrompt } = require('./prompt');
const { enrichClassification } = require('./enrich-classification');
const { validateClassification } = require('./validate-classification');
const { withStructureRenderingMetadata } = require('../structure/rendering');

async function analyzeTemplateStructure(semanticStructure) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError('No sections found in document', 400);
  }

  const userPrompt = buildTemplateAnalysisPrompt(semanticStructure);

  let parsed;
  try {
    const result = await generateText({
      model: getVercelModel(),
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      temperature: 0.0,
      topP: 1.0,
      maxTokens: 4000,
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(60_000),
      providerOptions: {
        openai: {
          extra_body: {
            thinking: {
              type: "disabled",
            },
          },
        },
      }
    });

    const raw = (result.text || "").trim();
    const firstBrace = raw.indexOf("{");
    const lastBrace = raw.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1) {
      throw new AppError("AI returned no JSON object", 502);
    }
    parsed = JSON.parse(raw.substring(firstBrace, lastBrace + 1));

    if (!parsed || (!parsed.variables?.length && !parsed.loops?.length && !parsed.lockedFields?.length)) {
      throw new AppError('AI returned empty or trivial classification', 502);
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof SyntaxError) {
      throw new AppError(`AI returned invalid JSON: ${err.message}`, 502);
    }
    console.error('Template AI Analysis Error:', err);
    throw new AppError(
      `AI returned invalid response for template analysis: ${err.message || err}`,
      502
    );
  }

  return withStructureRenderingMetadata(
    enrichClassification(parsed, semanticStructure)
  );
}

module.exports = {
  analyzeTemplateStructure,
};
