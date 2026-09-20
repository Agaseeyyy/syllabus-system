const fs = require("fs");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { getTemplateSourcePath } = require("./utils/template-paths");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("./utils/constants");
const { withStructureRenderingMetadata } = require("./structure/rendering");
const { findTemplateById } = require("./template-analysis.service");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { attachLockedFormatToStructure } = require("./analysis/enrich/sections");

function isLoopApplicable(loop) {
  const source = loop.source ?? {};
  return Boolean(source.tableBlockId && Number.isInteger(source.templateRowIndex));
}

function generateTaggedStructure(classification) {
  return withStructureRenderingMetadata({
    variables: (classification.variables ?? [])
      .filter((variable) => !variable.defaultOnly && variable.source?.blockId)
      .map((variable) => ({
        name: variable.name,
        label: variable.label,
        locked: Boolean(variable.locked),
        binding: variable.binding,
        source: variable.source,
        richText: variable.richText,
        aiConfig: variable.aiConfig,
        autoNumbered: Boolean(variable.autoNumbered),
        // Template's own sample text (hydrated at analysis) travels with the
        // structure so generation prompts can show the model the template's
        // format for rich sections.
        exampleContent: typeof variable.exampleContent === "string" ? variable.exampleContent : undefined,
      })),
    loops: (classification.loops ?? [])
      .filter((loop) => !loop.defaultOnly && isLoopApplicable(loop))
      .map((loop) => ({
        name: loop.name,
        label: loop.label,
        // Template's own sample rows (hydrated at analysis) travel with the
        // structure so generation prompts can show the model the template's
        // per-row format.
        exampleRows: Array.isArray(loop.exampleRows) ? loop.exampleRows : undefined,
        removable: Boolean(loop.removable),
        aiConfig: loop.aiConfig,
                protectedColIndices: Array.isArray(loop.protectedColIndices) ? loop.protectedColIndices : undefined,
        minRows: loop.minRows ?? TEMPLATE_DEFAULT_MIN_ROWS,
        maxRows: loop.maxRows ?? TEMPLATE_DEFAULT_MAX_ROWS,
        source: loop.source,
        rendering: loop.rendering,
        geometry: loop.geometry ?? null,
        fields: (loop.fields ?? []).map((field) => ({
          name: field.name,
          label: field.label || field.name,
          locked: Boolean(field.locked),
          cellIndex: field.cellIndex,
          binding: field.binding,
          richText: field.richText,
        })),
      })),
    removeBlocks: classification.removeBlocks ?? [],
    // Author paragraphs the mapping leaves unbound, addressed by body element
    // index rather than a p_N id (derived at analysis; see enrich/residual.js).
    removeBodyIndices: Array.isArray(classification.removeBodyIndices)
      ? classification.removeBodyIndices.filter(Number.isInteger)
      : [],
    // Document-order grouping metadata (derived in enrichClassification). The
    // Global Fields UI and syllabus AI generation both consume sectionOrder to
    // render/emit sections in template order rather than LLM emission order.
    sectionOrder: classification.sectionOrder ?? [],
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

async function compileTemplate(id, classification) {
  if (!classification || typeof classification !== "object") {
    throw new AppError("Invalid template mapping.", 400);
  }
  assertCompileMappingHasFields(classification);

  const template = await findTemplateById(id);
  const sourcePath = getTemplateSourcePath(template);
  if (!sourcePath) {
    throw new AppError("Template has no associated file path.", 400);
  }

  try { require("fs").appendFileSync(process.env.DEBUG_COMPILE_LOG || "/tmp/compile-debug.log", JSON.stringify({ rb: classification.removeBlocks ?? null, vars: (classification.variables||[]).length, loops: (classification.loops||[]).length }) + "\n"); } catch {} /* DEBUG_COMPILE_LOG */  const expectedStructure = generateTaggedStructure(classification);  const lockedFields = buildLockedFields(classification);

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

  return prisma.template.update({
    where: { id },
    data: {
      originalPath: sourcePath,
      path: sourcePath,
      structure: expectedStructure,
      lockedFields,
      version: { increment: 1 },
    },
  });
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

  for (const lockedField of classification.lockedFields ?? []) {
    if (!lockedField?.name) continue;
    const value = lockedField.value ?? "";
    if (isTemplatePlaceholder(value)) continue;
    lockedFields[lockedField.name] = value;
  }

  for (const variable of classification.variables ?? []) {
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
