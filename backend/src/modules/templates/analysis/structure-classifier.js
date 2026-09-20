const { AppError } = require('../../../shared/utils/AppError');
const { generateText } = require('ai');
const { getVercelModel } = require('../../../shared/lib/llm-client');
const {
  SYSTEM_PROMPT,
  FORM_METADATA_SYSTEM_PROMPT,
  buildTemplateAnalysisPrompt,
  buildFormMetadataPrompt,
  extractFormAndSignatureSections,
} = require('./prompt');
const { enrichClassification } = require('./enrich-classification');
const { validateClassification } = require('./validate-classification');
const {
  REASK_SYSTEM_PROMPT,
  buildReAskPrompt,
  applyReAskFixes,
} = require('./re-ask');
const { withStructureRenderingMetadata } = require('../structure/rendering');

function parseJsonFromLlm(text) {
  const raw = String(text || "").trim();
  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    throw new AppError("AI returned no JSON object", 502);
  }
  return JSON.parse(raw.substring(firstBrace, lastBrace + 1));
}

async function analyzeTemplateStructure(semanticStructure, deps = {}) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError('No sections found in document', 400);
  }
  const callText = deps.generateText ?? generateText;

  const formSections = extractFormAndSignatureSections(semanticStructure);
  const macroPrompt = buildTemplateAnalysisPrompt(semanticStructure);

  const modelOptions = {
    model: getVercelModel({ extraBody: { thinking: { type: "disabled" }, reasoning_effort: "low" } }),
    temperature: 0.0,
    topP: 0.9,
    maxTokens: 8000,
    maxRetries: 2,
    abortSignal: AbortSignal.timeout(120_000),
  };

  try {
    const macroPromise = callText({
      ...modelOptions,
      system: SYSTEM_PROMPT,
      prompt: macroPrompt,
    });

    const formPromise = formSections.length > 0
      ? callText({
          ...modelOptions,
          system: FORM_METADATA_SYSTEM_PROMPT,
          prompt: buildFormMetadataPrompt(formSections),
        })
      : Promise.resolve(null);

    const [macroResult, formResult] = await Promise.all([macroPromise, formPromise]);

    const parsedMacro = parseJsonFromLlm(macroResult.text);
    const parsedForm = formResult ? parseJsonFromLlm(formResult.text) : { variables: [] };

    // Combine macro structure and form variables
    let combined = {
      variables: [...(parsedMacro.variables ?? []), ...(parsedForm.variables ?? [])],
      loops: parsedMacro.loops ?? [],
      lockedFields: parsedMacro.lockedFields ?? [],
      replaceableRegions: parsedMacro.replaceableRegions ?? [],
    };

    if (!combined.variables?.length && !combined.loops?.length && !combined.lockedFields?.length) {
      throw new AppError('AI returned empty or trivial classification', 502);
    }

    // Facts-first: the raw answer must fit the extracted structure. One
    // batched re-ask round lets the model correct its own slots; anything
    // still invalid is rejected loudly — no silent repair downstream.
    let issues = validateClassification(combined, semanticStructure);
    if (issues.length > 0) {
      console.warn(`[templates.analysis] ${issues.length} validation issue(s), re-asking model`, JSON.stringify(issues));
      const reAsk = await callText({
        ...modelOptions,
        maxTokens: 2500,
        system: REASK_SYSTEM_PROMPT,
        prompt: buildReAskPrompt(issues, semanticStructure),
      });
      combined = applyReAskFixes(combined, parseJsonFromLlm(reAsk.text).fixes);
      issues = validateClassification(combined, semanticStructure);
      if (issues.length > 0) {
        console.warn('[templates.analysis] re-ask did not resolve', JSON.stringify(issues));
        const slots = [...new Set(issues.map((i) => i.slot))].join(", ");
        throw new AppError(
          `Template analysis produced unverifiable slots: ${slots}. Retry the analysis.`,
          502,
        );
      }
    }

    return withStructureRenderingMetadata(
      enrichClassification(combined, semanticStructure)
    );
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
}

module.exports = {
  analyzeTemplateStructure,
};
