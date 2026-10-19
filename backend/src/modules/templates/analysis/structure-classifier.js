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
const { deriveClassification } = require('./derive-classification');
const { normalizeName } = require('./derive/normalize');
const { validateClassification } = require('./validate-classification');
const {
  REASK_SYSTEM_PROMPT,
  buildReAskPrompt,
  applyReAskFixes,
} = require('./re-ask');
const { withStructureRenderingMetadata } = require('../structure/rendering');
const {
  collapsePreparedSignatoryFields,
  consolidatePreparedSignatoryFields,
} = require('../structure/field-helpers');
const { withSemanticMappings } = require('../structure/semantic-mappings');
const { completePolicyRowMappings } = require('./policy-row-mappings');

function parseJsonFromLlm(text) {
  const raw = String(text || "").trim();
  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) {
    throw new AppError("AI returned no JSON object", 502);
  }
  return JSON.parse(raw.substring(firstBrace, lastBrace + 1));
}

function getSignatoryCaption(value) {
  const label = String(value ?? "").trim();
  const normalized = label.replace(/[():*]/g, " ").replace(/\s+/g, " ").trim();
  const match = normalized.match(/^(prepared|reviewed|approved)(?:\s+by)?$/i);
  if (!match) return null;

  const name = match[1].toLowerCase();
  return { name: `${name}_by`, label };
}

async function analyzeTemplateStructure(semanticStructure, deps = {}) {
  if (!semanticStructure?.sections?.length) {
    throw new AppError('No sections found in document', 400);
  }
  const generateTextCall = deps.generateText ?? generateText;
  // Each analysis phase needs its own request deadline. Reusing the first
  // signal aborts row mapping as soon as an earlier classification runs long.
  const callText = (args) => generateTextCall({ ...args, abortSignal: AbortSignal.timeout(120_000) });

  const formSections = extractFormAndSignatureSections(semanticStructure);
  const macroPrompt = buildTemplateAnalysisPrompt(
    semanticStructure,
    deps.previousStructure,
  );

  const modelOptions = {
    model: getVercelModel({ extraBody: { thinking: { type: "disabled" }, reasoning_effort: "low" } }),
    temperature: 0.0,
    topP: 0.9,
    maxTokens: 8000,
    maxRetries: 2,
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
          prompt: buildFormMetadataPrompt(formSections, deps.previousStructure),
        })
      : Promise.resolve(null);

    const [macroResult, formResult] = await Promise.all([macroPromise, formPromise]);

    const parsedMacro = parseJsonFromLlm(macroResult.text);
    const parsedForm = formResult ? parseJsonFromLlm(formResult.text) : { variables: [] };

    // Signature tables are classified by the form pass. The macro pass sees
    // their preview for context, but including its fields duplicates the same
    // signature slots beside the role-aware form fields.
    const signatureTableIds = new Set(
      formSections.filter((section) => section.role === "signature_table").map((section) => section.blockId),
    );
    const semanticById = new Map((semanticStructure.sections ?? []).map((section) => [section.blockId, section]));
    const isSignatoryCaptionSource = (source) =>
      Boolean(getSignatoryCaption(semanticById.get(source?.blockId)?.fullRows?.[source?.rowIndex]?.[source?.cellIndex]));
    const signatureTablePositions = new Set(
      [...signatureTableIds].flatMap((blockId) => {
        const section = semanticById.get(blockId);
        return [section?.bodyIndex, section?.position].filter(Number.isInteger);
      }),
    );
    const macroVariables = (parsedMacro.variables ?? []).filter((variable) => {
      const source = variable.source ?? {};
      if (isSignatoryCaptionSource(source)) return false;
      // The metadata pass owns all fields in a section containing a detected
      // signature table, even when the macro model refers to stale paragraph
      // anchors from the previous template revision.
      if (
        signatureTableIds.size &&
        /signature|signatories/i.test(`${variable.sectionTitle ?? ""} ${source.sectionTitle ?? ""}`)
      ) return false;
      if (signatureTableIds.has(source.blockId)) return false;
      const sourceSection = semanticById.get(source.blockId);
      const positions = [source.bodyIndex, source.position, sourceSection?.bodyIndex, sourceSection?.position];
      return !positions.some((position) => signatureTablePositions.has(position));
    });
    const formVariables = (parsedForm.variables ?? []).filter((variable) => {
      const source = variable.source ?? {};
      if (isSignatoryCaptionSource(source)) return false;
      const table = signatureTableIds.has(source.blockId) ? semanticById.get(source.blockId) : null;
      const cellText = table?.fullRows?.[source.rowIndex]?.[source.cellIndex];
      const caption = String(cellText ?? "").replace(/[():*]/g, " ").replace(/\s+/g, " ").trim();
      return !/^(?:prepared|reviewed|approved|signed) by(?:\s+(?:name|designation|signature))?$|^(?:program chair(?:person)?|dean)(?:\s+(?:name|designation|signature))?$/i.test(caption);
    });
    const variables = [...macroVariables, ...formVariables];
    const currentCaptionNames = new Set();
    for (const blockId of signatureTableIds) {
      const signatureTable = semanticById.get(blockId);
      if (!signatureTable || !Number.isInteger(signatureTable.cols)) continue;

      const captionRows = [];
      for (const section of semanticStructure.sections ?? []) {
        if (section.type !== "table") continue;
        for (const [rowIndex, row] of (section.fullRows ?? []).entries()) {
          if (!Array.isArray(row) || row.length !== signatureTable.cols) continue;
          const captions = row.map(getSignatoryCaption);
          if (captions.filter(Boolean).length < 2) continue;
          captionRows.push({ section, rowIndex, captions });
        }
      }

      captionRows.sort((left, right) =>
        Math.abs((left.section.position ?? 0) - (signatureTable.position ?? 0)) -
        Math.abs((right.section.position ?? 0) - (signatureTable.position ?? 0)),
      );
      const captionRow = captionRows[0];
      if (!captionRow) continue;

      const bindingByCaption = {
        prepared_by: "sign_off",
        reviewed_by: "program_chair_name",
        approved_by: "dean_name",
      };
      for (const [cellIndex, caption] of captionRow.captions.entries()) {
        if (!caption) continue;
        const roleField = variables.find((variable) =>
          variable.binding === bindingByCaption[caption.name] &&
          variable.source?.blockId === blockId &&
          variable.source?.cellIndex === cellIndex,
        );
        if (!roleField) continue;

        roleField.name = caption.name;
        roleField.label = caption.label;
        currentCaptionNames.add(caption.name);
        if (caption.name === "prepared_by") {
          for (const variable of variables) {
            if (
              variable !== roleField &&
              variable.binding === "sign_off" &&
              variable.source?.blockId === roleField.source?.blockId &&
              variable.source?.rowIndex === roleField.source?.rowIndex &&
              variable.source?.cellIndex === roleField.source?.cellIndex
            ) {
              variable.label = caption.label;
            }
          }
        }
        for (let index = variables.length - 1; index >= 0; index--) {
          const variable = variables[index];
          if (
            variable !== roleField &&
            variable.name === caption.name &&
            variable.binding === "sign_off" &&
            variable.source?.blockId === blockId &&
            variable.source?.cellIndex === cellIndex
          ) {
            variables.splice(index, 1);
          }
        }
      }
    }
    const legacySignatureRoles = [
      { name: "reviewed_by", binding: "program_chair_name" },
      { name: "approved_by", binding: "dean_name" },
    ];
    for (const legacyRole of legacySignatureRoles) {
      if (currentCaptionNames.has(legacyRole.name)) continue;
      const previous = (deps.previousStructure?.variables ?? []).find((variable) =>
        variable.name === legacyRole.name &&
        variable.binding === "sign_off" &&
        /signature|signatories/i.test(`${variable.sectionTitle ?? ""} ${variable.source?.sectionTitle ?? ""}`),
      );
      if (!previous || !Number.isInteger(previous.source?.cellIndex)) continue;

      const roleField = variables.find((variable) =>
        variable.binding === legacyRole.binding &&
        signatureTableIds.has(variable.source?.blockId) &&
        variable.source?.cellIndex === previous.source.cellIndex,
      );
      if (!roleField) continue;

      // The role-aware binding replaces the old generic signature slot while
      // preserving its user-facing template field name and current DOCX anchor.
      roleField.name = previous.name;
      roleField.label = previous.label;
      for (let index = variables.length - 1; index >= 0; index--) {
        const variable = variables[index];
        if (variable !== roleField && variable.name === previous.name && variable.binding === "sign_off") {
          variables.splice(index, 1);
        }
      }
    }
    const signatureCells = new Map();
    for (const variable of variables) {
      const source = variable.source ?? {};
      if (!signatureTableIds.has(source.blockId) || !Number.isInteger(source.rowIndex) || !Number.isInteger(source.cellIndex)) continue;
      const key = `${source.blockId}:${source.rowIndex}:${source.cellIndex}`;
      if (!signatureCells.has(key)) signatureCells.set(key, []);
      signatureCells.get(key).push(variable);
    }
    const duplicateSignatureFields = new Set();
    const signatureBindingPriority = (binding) =>
      /^program_chair_|^dean_/.test(binding ?? "") ? 2 : binding === "sign_off" ? 1 : 0;
    for (const fields of signatureCells.values()) {
      // Prepared name/designation paragraphs are consolidated into the canonical
      // whole-cell field below. Keep that anchor until consolidation runs.
      if (fields.some(field => field.name === "prepared_by") && fields.every(field =>
        field.binding === "sign_off" && field.source?.signatoryRole === "prepared")) continue;
      const paragraphFields = fields.filter((field) => Number.isInteger(field.source?.paragraphIndex));
      const candidates = paragraphFields.length ? paragraphFields : fields;
      if (paragraphFields.length) {
        for (const field of fields) if (!Number.isInteger(field.source?.paragraphIndex)) duplicateSignatureFields.add(field);
      }
      const preferredByTarget = new Map();
      for (const field of candidates) {
        const target = Number.isInteger(field.source?.paragraphIndex) ? field.source.paragraphIndex : "cell";
        const existing = preferredByTarget.get(target);
        if (!existing || signatureBindingPriority(field.binding) > signatureBindingPriority(existing.binding)) {
          if (existing) duplicateSignatureFields.add(existing);
          preferredByTarget.set(target, field);
        } else duplicateSignatureFields.add(field);
      }
    }

    // Combine macro structure and form variables
    let combined = collapsePreparedSignatoryFields({
      variables: variables.filter((variable) => !duplicateSignatureFields.has(variable)),
      loops: parsedMacro.loops ?? [],
      lockedFields: parsedMacro.lockedFields ?? [],
      replaceableRegions: parsedMacro.replaceableRegions ?? [],
    });

    // The same semantic value can occur more than once in the document (cover
    // title, repeated signature lines). Its slot IDs must still be unique;
    // retain every anchor and label rather than asking the model to drop one.
    const names = new Map();
    const reservedNames = new Set(combined.variables.map(variable => normalizeName(variable.name)));
    for (const variable of combined.variables) {
      const name = normalizeName(variable.name);
      const previous = names.get(name);
      if (name && variable.binding && previous?.binding === variable.binding) {
        let suffix = 2;
        while (reservedNames.has(`${name}_${suffix}`)) suffix += 1;
        variable.name = `${name}_${suffix}`;
        reservedNames.add(variable.name);
      } else names.set(name, variable);
    }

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
      combined = collapsePreparedSignatoryFields(applyReAskFixes(combined, parseJsonFromLlm(reAsk.text).fixes));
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

    combined = consolidatePreparedSignatoryFields(combined, semanticStructure);
    const mapped = withSemanticMappings(
      withStructureRenderingMetadata(
        collapsePreparedSignatoryFields(deriveClassification(combined, semanticStructure)),
      ),
      deps.previousStructure,
    );
    return await completePolicyRowMappings(mapped, { callText, modelOptions });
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
