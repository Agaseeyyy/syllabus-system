const fs = require("fs");
const { prisma } = require("../../config/db");
const { AppError } = require("../../utils/AppError");
const { extractTemplateStructure } = require("./structure/structure-extractor");
const { analyzeTemplateStructure } = require("./analysis/template-ai.integration");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const {
  applyTagsToDocx,
  buildCompiledPath,
  generateTaggedStructure,
} = require("./docx/tag-applicator");
const { getTemplateSourcePath } = require("./utils/template-paths");
const { isTemplateControlField } = require("./structure/field-helpers");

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

async function analyzeTemplateById(id) {
  const template = await findTemplateById(id);
  const sourcePath = getTemplateSourcePath(template);
  if (!sourcePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  return analyzeTemplate(sourcePath);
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

  const taggedBuffer = await applyTagsToDocx(sourcePath, classification);
  const compiledPath = buildCompiledPath(sourcePath);
  fs.writeFileSync(compiledPath, taggedBuffer);

  const extractedStructure = await extractTemplateStructure(compiledPath);
  const expectedStructure = generateTaggedStructure(classification);
  assertCompiledStructure(expectedStructure, extractedStructure);

  const lockedFields = buildLockedFields(classification);
  console.log(
    "[template.service] compile classification.lockedFields:",
    JSON.stringify(classification.lockedFields ?? {}, null, 2),
  );
  console.log(
    "[template.service] compile saved lockedFields:",
    JSON.stringify(lockedFields, null, 2),
  );

  return prisma.template.update({
    where: { id },
    data: {
      originalPath: getTemplateSourcePath(template),
      path: compiledPath,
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

  const taggedBuffer = await applyTagsToDocx(filePath, classification);
  const structure = generateTaggedStructure(classification);

  return {
    taggedBuffer,
    structure,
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

function assertCompiledStructure(expected, extracted) {
  const extractedVariables = new Set((extracted.variables ?? []).map((v) => v.name));
  const extractedLoops = new Map(
    (extracted.loops ?? []).map((loop) => [
      loop.name,
      new Set((loop.fields ?? []).map((field) => field.name)),
    ]),
  );

  const missingVariables = (expected.variables ?? [])
    .map((v) => v.name)
    .filter((name) => !extractedVariables.has(name));

  const missingLoopFields = [];
  for (const loop of expected.loops ?? []) {
    const fields = extractedLoops.get(loop.name);
    if (!fields) {
      missingLoopFields.push(`${loop.name}.*`);
      continue;
    }

    for (const field of loop.fields ?? []) {
      if (isTemplateControlField(field.name)) continue;
      if (!fields.has(field.name)) {
        missingLoopFields.push(`${loop.name}.${field.name}`);
      }
    }
  }

  if (missingVariables.length || missingLoopFields.length) {
    throw new AppError(
      `Compiled DOCX is missing inserted tags: ${[
        ...missingVariables,
        ...missingLoopFields,
      ].join(", ")}`,
      422,
    );
  }
}

module.exports = {
  analyzeTemplate,
  analyzeTemplateById,
  compileTemplate,
  applyClassificationToTemplate,
};
