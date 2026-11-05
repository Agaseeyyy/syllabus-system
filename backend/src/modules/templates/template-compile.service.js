const fs = require("fs");
const path = require("path");
const { randomUUID } = require("node:crypto");
const { AppError } = require("../../shared/utils/AppError");
const { getTemplateSourcePath } = require("./utils/template-paths");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("./utils/constants");
const { withStructureRenderingMetadata } = require("./structure/rendering");
const { structureFingerprint } = require("./structure/fingerprint");
const { findTemplateById } = require("./template-analysis.service");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { attachLockedFormatToStructure } = require("./analysis/derive/sections");
const { compileTemplateDocument } = require("./builder/template-compiler");
const { normalizeValueSources, getTemplateReadiness } = require("./structure/value-sources");
const { collapsePreparedSignatoryFields } = require("./structure/field-helpers");
const { writeTemplateRevision } = require("./template-revisions");
const { confirmSemanticMappings } = require("./structure/semantic-mappings");

function isLoopApplicable(loop) {
  const source = loop.source ?? {};
  return Boolean(source.tableBlockId && Number.isInteger(source.templateRowIndex));
}

function generateTaggedStructure(classification) {
  classification = normalizeValueSources(collapsePreparedSignatoryFields(classification));
  const vars = Array.isArray(classification?.variables) ? classification.variables : [];
  const loops = Array.isArray(classification?.loops) ? classification.loops : [];
  return withStructureRenderingMetadata({
    variables: vars
      .filter((variable) => !variable.defaultOnly && variable.source?.blockId)
      .map((variable) => ({
        name: variable.name,
        semantic: variable.semantic,
        label: variable.label,
        locked: Boolean(variable.locked),
        binding: variable.binding,
        valueSource: variable.valueSource,
        choiceCatalogKey: variable.choiceCatalogKey,
        required: variable.required,
        source: variable.source,
        richText: variable.richText,
        defaultAlignment: variable.defaultAlignment,
        aiConfig: variable.aiConfig,
        autoNumbered: Boolean(variable.autoNumbered),
        // Template's own sample text (hydrated at analysis) travels with the
        // structure so generation prompts can show the model the template's
        // format for rich sections.
        exampleContent: typeof variable.exampleContent === "string" ? variable.exampleContent : undefined,
        resourceContent: variable.resourceContent,
        referencePurpose: variable.referencePurpose,
        gradingTemplate: variable.gradingTemplate,
      })),
    loops: loops
      .filter((loop) => !loop.defaultOnly && isLoopApplicable(loop))
      .map((loop) => ({
        name: loop.name,
        semantic: loop.semantic,
        topicSdgFieldId: loop.topicSdgFieldId,
        label: loop.label,
        binding: loop.binding,
        valueSource: loop.valueSource,
        choiceCatalogKey: loop.choiceCatalogKey,
        required: loop.required,
        locked: loop.locked,
        // Template's own sample rows (hydrated at analysis) travel with the
        // structure so generation prompts can show the model the template's
        // per-row format.
        exampleRows: Array.isArray(loop.exampleRows) ? loop.exampleRows : undefined,
        templateRows: loop.templateRows,
        outcomeLayout: loop.outcomeLayout,
        gradingRowBindings: loop.gradingRowBindings,
        requirementRowBindings: loop.requirementRowBindings,
        requirementPeriodContinuations: loop.requirementPeriodContinuations,
        removable: Boolean(loop.removable),
        aiConfig: loop.aiConfig,
        protectedColIndices: Array.isArray(loop.protectedColIndices) ? loop.protectedColIndices : undefined,
        minRows: loop.minRows ?? TEMPLATE_DEFAULT_MIN_ROWS,
        maxRows: loop.maxRows ?? TEMPLATE_DEFAULT_MAX_ROWS,
        source: loop.source,
        rendering: loop.rendering,
        fields: (loop.fields ?? []).map((field) => ({
          name: field.name,
          semantic: field.semantic,
          label: field.label || field.name,
          locked: Boolean(field.locked),
          cellIndex: field.cellIndex,
          binding: field.binding,
          valueSource: field.valueSource,
          choiceCatalogKey: field.choiceCatalogKey,
          required: field.required,
          richText: field.richText,
          defaultAlignment: field.defaultAlignment,
        })),
      })),
    removeBlocks: classification.removeBlocks ?? [],
    // Author paragraphs the mapping leaves unbound, addressed by body element
    // index rather than a p_N id (derived at analysis; see derive/residual.js).
    removeBodyIndices: Array.isArray(classification.removeBodyIndices)
      ? classification.removeBodyIndices.filter(Number.isInteger)
      : [],
    // Document-order grouping metadata (derived in deriveClassification). The
    // Global Fields UI and syllabus AI generation both consume sectionOrder to
    // render/emit sections in template order rather than LLM emission order.
    sectionOrder: classification.sectionOrder ?? [],
    breakBeforeBodyIndex: classification.breakBeforeBodyIndex,
    sections: classification.sections ?? [],
    // Drop stale "unmapped-table" flags for blocks that ended up mapped
    // (signature variables attach after the flag is raised during enrichment).
    needsReview: (classification.needsReview ?? []).filter((item) => {
      if (item.kind !== "unmapped-table" || !item.blockId) return true;
      const mapped = (classification.variables ?? []).some(
        (v) => v.source?.blockId === item.blockId
      );
      if (mapped) return false;
      const loopMapped = (classification.loops ?? []).some(
        (l) => l.source?.tableBlockId === item.blockId
      );
      return !loopMapped;
    }),
  });
}

async function compileTemplate(id, rawClassification) {
  if (!rawClassification || typeof rawClassification !== "object") {
    throw new AppError("Invalid template mapping.", 400);
  }

  // Handle both { variables, loops } and wrapped { structure: { variables, loops }, lockedFields }
  let classification = rawClassification.structure && (rawClassification.structure.variables || rawClassification.structure.loops)
    ? {
        ...rawClassification.structure,
        lockedFields: rawClassification.lockedFields ?? rawClassification.structure.lockedFields,
        removeBlocks: rawClassification.removeBlocks ?? rawClassification.structure.removeBlocks,
        removeBodyIndices: rawClassification.removeBodyIndices ?? rawClassification.structure.removeBodyIndices,
        sectionOrder: rawClassification.sectionOrder ?? rawClassification.structure.sectionOrder,
        sections: rawClassification.sections ?? rawClassification.structure.sections,
      }
    : rawClassification;
  classification = collapsePreparedSignatoryFields(classification);
  classification = normalizeValueSources({ ...classification, ...confirmSemanticMappings(classification) });

  assertCompileMappingHasFields(classification);

  const template = await findTemplateById(id);
  if (template.structure?.analysisPending && rawClassification.revisionAnalysisReviewed !== true) {
    throw new AppError("Re-analyze and review this template revision before compiling it.", 409);
  }
  const sourcePath = getTemplateSourcePath(template);
  if (!sourcePath) {
    throw new AppError("Template has no associated file path.", 400);
  }

  const dir = path.dirname(sourcePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  // A second fork from the same referenced revision must never overwrite the
  // first fork's compiled file, even when their numeric versions are equal.
  const compiledFilename = `${id}.${randomUUID()}.compiled.docx`;
  const compiledPath = path.join(dir, compiledFilename);

  const { manifest } = await compileTemplateDocument(sourcePath, compiledPath, classification);

  const expectedStructure = generateTaggedStructure(classification);
  // Stamped before the compile-output keys land: export rejects when the
  // stored mapping drifts from the one these artifacts were compiled from.
  expectedStructure.compiledFrom = structureFingerprint(expectedStructure);
  expectedStructure.slots = manifest.slots;
  expectedStructure.compiled = true;

  const lockedFields = buildLockedFields(classification);

  // The configure UI edits plain text and has no DOCX, so a locked value saved
  // before rich-text inheritance (or locked for the first time in the UI)
  // reaches the editor without the template's formatting. The source DOCX is
  // right here; re-attach its runs and alignment before persisting.
  try {
    const semantic = await extractSemanticStructure(sourcePath, { includeFullText: false });
    attachLockedFormatToStructure(classification, lockedFields, semantic);
  } catch (e) {
    console.warn("[compileTemplate] format re-attach failed:", e?.message);
  }

  const revision = await writeTemplateRevision(template, {
      originalPath: sourcePath,
      path: compiledPath,
      structure: expectedStructure,
      lockedFields,
      ...(!getTemplateReadiness(expectedStructure).ready ? { status: "inactive" } : {}),
  });
  return { ...revision, readiness: getTemplateReadiness(expectedStructure) };
}

async function applyClassificationToTemplate(filePath, classification) {
  if (!filePath) {
    throw new AppError("No file provided.", 400);
  }

  const structure = generateTaggedStructure(classification);

  return {
    taggedBuffer: fs.readFileSync(filePath),
    structure,
    classification,
  };
}

function assertCompileMappingHasFields(classification) {
  const emptyLoops = (classification.loops ?? [])
    .filter((loop) => loop?.name && (loop.fields ?? []).length === 0)
    .map((loop) => loop.name);

  if (emptyLoops.length > 0) {
    throw new AppError(
      `Template mapping has loops without fields: ${emptyLoops.join(", ")}`,
      422,
    );
  }
}

function buildLockedFields(classification) {
  const lockedFields = {};

  const inputLocked = classification.lockedFields;
  if (Array.isArray(inputLocked)) {
    for (const lockedField of inputLocked) {
      if (!lockedField?.name) continue;
      const value = lockedField.value ?? "";
      if (isTemplatePlaceholder(value)) continue;
      lockedFields[lockedField.name] = value;
    }
  } else if (inputLocked && typeof inputLocked === "object") {
    for (const [name, rawValue] of Object.entries(inputLocked)) {
      if (!name) continue;
      const value = typeof rawValue === "object" && rawValue !== null && "value" in rawValue
        ? rawValue.value
        : rawValue;
      if (isTemplatePlaceholder(value)) continue;
      lockedFields[name] = typeof value === "string" ? value : String(value ?? "");
    }
  }

  const variables = Array.isArray(classification.variables) ? classification.variables : [];
  for (const variable of variables) {
    if (!variable?.name || !variable.locked) continue;
    if (variable.binding && variable.binding !== "locked_value") continue;
    if (lockedFields[variable.name] === undefined && variable.value !== undefined) {
      lockedFields[variable.name] = variable.value;
    }
  }

  return lockedFields;
}

function isTemplatePlaceholder(value) {
  return /^\{[#/]?[\w]+\}$/.test(String(value ?? "").trim());
}


module.exports = {
  compileTemplate,
  applyClassificationToTemplate,
  generateTaggedStructure,
};
