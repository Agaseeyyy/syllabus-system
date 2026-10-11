"use strict";

// Classification derivation orchestrator. Runs AFTER validate-classification
// and the re-ask round, so the LLM output it receives already resolves against
// the extracted structure. Everything here derives facts from
// semanticStructure (geometry, section titles, example content) or merges
// identical duplicates — it never guesses a role or repairs a wrong slot; a
// phase that did was deleted in Phase 5. Each phase lives in the derive/
// folder; this file owns only the call order.

const { normalizeName, toTitleCaseLabel, normalizeAiConfig } = require("./derive/normalize");
const { normalizeBinding } = require("./bindings");
const {
  pruneDuplicateLoops,
  pruneDuplicateLoopVariables,
  attachSyntheticCellBodyIndices,
  pruneIdenticalDuplicateVariables,
  protectMatrixLabelColumns,
  deriveOutcomeLayout,
  dedupeIdenticalLoops,
  splitOutcomeMatrixHalves,
  applyReplaceableRegions,
  normalizeSectionVariableRanges,
  normalizeSignatoryFields,
} = require("./derive/structure-phases");
const {
  hydrateVariableExampleContent,
  attachCanonicalSectionTitles,
  propagateSectionTitlesWithinBlocks,
  mergeRegionVariablesByAnchor,
  hydrateLoopDefaults,
  deriveSectionOrderAndSections,
} = require("./derive/sections");
const { stripResidualAuthorContent } = require("./derive/residual");
const { normalizeValueSources } = require("../structure/value-sources");
const { addCoverCourseTitleVariable } = require("./derive/cover-course-title");

function deriveClassification(result, semanticStructure) {
  if (!result || typeof result !== "object") return result;
  Object.assign(result, normalizeValueSources(result, { suggestSources: true }));

  // 1. Normalize variable and loop names
  result.variables = (result.variables ?? []).map((v) => {
    const binding = normalizeBinding(v.binding, v.name);
    return {
      ...v,
      name: normalizeName(v.name),
      label: toTitleCaseLabel(v.label || v.name),
      binding,
      locked: Boolean(v.locked),
      aiConfig: normalizeAiConfig(v.aiConfig, Boolean(v.locked), false, binding),
      source: {
        ...(v.source ?? {}),
        ...(v.sectionTitle ? { sectionTitle: v.sectionTitle } : {}),
      },
    };
  });

  result.loops = (result.loops ?? []).map((loop) => ({
    ...loop,
    name: normalizeName(loop.name),
    label: toTitleCaseLabel(loop.label || loop.name.replace(/_/g, " ")),
    binding: normalizeBinding(loop.binding, loop.name),
    fields: (loop.fields ?? []).map((f) => ({
      ...f,
      name: normalizeName(f.name),
      label: toTitleCaseLabel(f.label || f.name),
      locked: Boolean(f.locked),
      binding: normalizeBinding(f.binding, `${loop.name}.${f.name}`),
    })),
    aiConfig: normalizeAiConfig(loop.aiConfig, false, true),
    source: {
      ...(loop.source ?? {}),
      ...(loop.section ? { sectionTitle: loop.section } : {}),
    },
  }));

  // 2. Merge identical duplicates, attach extraction metadata
  pruneDuplicateLoops(result);
  pruneDuplicateLoopVariables(result);
  attachSyntheticCellBodyIndices(result, semanticStructure);
  pruneIdenticalDuplicateVariables(result);

  // 3. Matrix & region geometry
  protectMatrixLabelColumns(result, semanticStructure);
  deriveOutcomeLayout(result, semanticStructure);
  dedupeIdenticalLoops(result);
  splitOutcomeMatrixHalves(result, semanticStructure);
  applyReplaceableRegions(result, semanticStructure);
  normalizeSectionVariableRanges(result, semanticStructure);
  for (const variable of result.variables) {
    const start = semanticStructure.sections.find((section) => section.blockId === variable.source?.blockId);
    if (Number.isInteger(start?.bodyIndex) && start.type === "paragraph") {
      variable.source.bodyIndex = start.bodyIndex;
      const last = semanticStructure.sections.find((section) => section.blockId === variable.source?.endBlockId);
      if (Number.isInteger(last?.bodyIndex)) variable.source.endBodyIndex = last.bodyIndex;
    }
    if (!Number.isInteger(start?.drawingIndex)) continue;
    const end = semanticStructure.sections.find((section) => section.blockId === variable.source?.endBlockId) ?? start;
    if (end.drawingIndex !== start.drawingIndex) {
      throw new Error(`Drawing field '${variable.name}' crosses document containers. Map its paragraphs within one drawing.`);
    }
    variable.source = {
      ...variable.source,
      drawingIndex: start.drawingIndex,
      drawingParagraphIndex: start.drawingParagraphIndex,
      drawingEndParagraphIndex: end.drawingParagraphIndex,
    };
    variable.richText = true;
  }

  // 4. Section titles & ordering
  attachCanonicalSectionTitles(result, semanticStructure);
  propagateSectionTitlesWithinBlocks(result);
  normalizeSignatoryFields(result, semanticStructure);
  mergeRegionVariablesByAnchor(result, semanticStructure);
  hydrateLoopDefaults(result, semanticStructure);
  hydrateVariableExampleContent(result, semanticStructure);
  if (addCoverCourseTitleVariable(result, semanticStructure)) {
    hydrateVariableExampleContent(result, semanticStructure);
  }
  deriveSectionOrderAndSections(result, semanticStructure);

  // 5. Last, once every binding exists: whatever author text is still unbound
  // would otherwise ship inside the reusable template.
  stripResidualAuthorContent(result, semanticStructure);

  return result;
}


module.exports = { deriveClassification };
