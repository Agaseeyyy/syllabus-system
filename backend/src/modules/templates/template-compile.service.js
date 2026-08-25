const fs = require("fs");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { analyzeTemplateStructure } = require("./analysis/template-ai.integration");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { getTemplateSourcePath } = require("./utils/template-paths");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("./utils/constants");
const { withStructureRenderingMetadata } = require("./structure/rendering");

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
      })),
    loops: (classification.loops ?? [])
      .filter((loop) => !loop.defaultOnly && isLoopApplicable(loop))
      .map((loop) => ({
        name: loop.name,
        label: loop.label,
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
          locked: Boolean(field.locked),
          cellIndex: field.cellIndex,
          binding: field.binding,
          richText: field.richText,
        })),
      })),
    removeBlocks: classification.removeBlocks ?? [],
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

async function analyzeTemplate(filePath) {
  if (!filePath) {
    throw new AppError("No file provided for analysis", 400);
  }

  const semanticStructure = await extractSemanticStructure(filePath, {
    includeFullText: true,
  });
  const classification = await analyzeTemplateStructure(semanticStructure);

  return {
    semanticStructure,
    classification,
  };
}

async function findTemplateById(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  return template;
}

async function analyzeTemplateById(id) {
  const template = await findTemplateById(id);
  const sourcePath = getTemplateSourcePath(template);
  if (!sourcePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  const result = await analyzeTemplate(sourcePath);

  // Re-analyze replaces the whole classification, which would wipe the user's
  // AI-generation toggles/prompt hints. Carry aiConfig over from the existing
  // structure by stable position keys (blockId+cell / table+row), with name as
  // a secondary match for stable names.
  if (template.structure) {
    carryOverAiConfig(result.classification, template.structure);
  }
  return result;
}

function carryOverAiConfig(fresh, previous) {
  const varKey = (v) =>
    [v.source?.blockId, v.source?.rowIndex, v.source?.cellIndex].join(":");
  const loopKey = (l) =>
    [l.source?.tableBlockId, l.source?.templateRowIndex].join(":");
  const prevVarsByName = new Map(
    (previous.variables ?? []).map((v) => [v.name, v]),
  );
  const prevLoopsByName = new Map(
    (previous.loops ?? []).map((l) => [l.name, l]),
  );

  for (const v of fresh.variables ?? []) {
    if (v.aiConfig) continue;
    const prev =
      (previous.variables ?? []).find(
        (p) => varKey(p) === varKey(v) && p.aiConfig,
      ) ?? prevVarsByName.get(v.name);
    if (prev?.aiConfig) v.aiConfig = prev.aiConfig;
  }
  for (const l of fresh.loops ?? []) {
    if (l.aiConfig) continue;
    const prev =
      (previous.loops ?? []).find(
        (p) => loopKey(p) === loopKey(l) && p.aiConfig,
      ) ?? prevLoopsByName.get(l.name);
    if (prev?.aiConfig) l.aiConfig = prev.aiConfig;
  }
}

async function compileTemplate(id, classification) {
  if (!classification || typeof classification !== "object") {
    throw new AppError("Invalid template mapping", 400);
  }
  assertCompileMappingHasFields(classification);

  const template = await findTemplateById(id);
  const sourcePath = getTemplateSourcePath(template);
  if (!sourcePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  try { require("fs").appendFileSync(process.env.DEBUG_COMPILE_LOG || "/tmp/compile-debug.log", JSON.stringify({ rb: classification.removeBlocks ?? null, vars: (classification.variables||[]).length, loops: (classification.loops||[]).length }) + "\n"); } catch(e) {} /* DEBUG_COMPILE_LOG */
  const expectedStructure = generateTaggedStructure(classification);
  const lockedFields = buildLockedFields(classification);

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
    throw new AppError("No file provided", 400);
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
  analyzeTemplate,
  analyzeTemplateById,
  compileTemplate,
  applyClassificationToTemplate,
  generateTaggedStructure,
};
