const { prisma } = require("../config/db");
const { Template } = require("@syllabus-system/shared");
const fs = require("fs");
const path = require("path");
const { TemplateHandler } = require("easy-template-x");
const { processRichTextFields } = require("../utils/html-to-ooxml.util");
const { AppError } = require("../utils/app-error.utils");
const {
  validateTemplateData,
  extractTemplateStructure,
  reconcileExtractedStructureWithLockedFields,
  isTemplateControlField,
} = require("../utils/template.utils");
const { extractSemanticStructure } = require("../utils/docx-semantic-extractor");
const { analyzeTemplateStructure } = require("./template-ai.service");
const {
  applyTagsToDocx,
  buildCompiledPath,
  generateTaggedStructure,
} = require("../utils/docx-tag-applicator");

async function listTemplates() {
  const templates = await prisma.template.findMany({
    select: {
      id: true,
      name: true,
      description: true,
      version: true,
      createdAt: true,
      updatedAt: true,
      status: true,
    },
  });

  return templates;
}

async function findTemplateById(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  return template;
}

function getTemplateSourcePath(template) {
  return template?.originalPath || template?.path || null;
}

function getTemplateActivePath(template) {
  return template?.path || template?.originalPath || null;
}

function hasTemplateStructure(structure) {
  return (
    (structure?.variables?.length ?? 0) > 0 ||
    (structure?.loops?.length ?? 0) > 0
  );
}

async function createTemplate(data) {
  const result = Template.safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  let structure = null;
  if (data.path) {
    try {
      structure = await extractTemplateStructure(data.path);
      console.log(
        "[template.service] Extracted structure:",
        JSON.stringify(structure),
      );
    } catch (err) {
      console.error(
        "[template.service] Failed to extract structure (non-fatal):",
        err.message,
      );
    }
  }

  const template = await prisma.template.create({
    data: {
      ...result.data,
      originalPath: result.data.path,
      structure,
      version: 1,
    },
  });

  return template;
}

async function updateTemplate(id, data) {
  const existing = await prisma.template.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Existing template not found", 404);
  }

  const result = Template.partial().safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  const payload = { ...result.data };
  const newPath = payload.path;
  if (newPath && newPath !== existing.path) {
    payload.originalPath = newPath;
    try {
      payload.structure = await extractTemplateStructure(newPath);

      if (payload.structure) {
        const reconciled = reconcileExtractedStructureWithLockedFields(
          payload.structure,
          existing.lockedFields,
        );
        payload.structure = reconciled.structure;
        payload.lockedFields = reconciled.lockedFields;
      }
    } catch (err) {
      console.error(
        "[template.service] Failed to extract structure on replace (non-fatal):",
        err.message,
      );
    }
  }

  const template = await prisma.template.update({
    where: { id },
    data: {
      ...payload,
      version: { increment: 1 },
    },
  });

  if (newPath && existing.path && existing.path !== newPath) {
    fs.unlink(existing.path, (err) => {
      if (err) {
        console.error("Error deleting old template file:", err);
        throw new AppError("Failed to delete old template file", 500);
      }
    });
  }

  return template;
}

async function deleteTemplate(id) {
  const isExisiting = await prisma.template.findFirst({ where: { id } });
  if (!isExisiting) {
    throw new AppError("Template not found", 404);
  }

  const template = await prisma.template.delete({
    where: { id },
  });

  template.path &&
    fs.unlink(template.path, (err) => {
      if (err) {
        console.error("Error deleting template file:", err);
        throw new AppError("Failed to delete template file", 500);
      }
    });

  return template;
}

async function generateTemplateDocument(id, data) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  const filePath = getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  validateTemplateData(template.structure, data);

  const mergedData = { ...data };
  const lockedFields = template.lockedFields ?? {};

  mergeLockedAndDefaultFields(mergedData, template.structure, lockedFields);

  applyTemplateControlFields(template.structure, mergedData);

  const processedData = processRichTextFields(mergedData);

  const absolutePath = path.resolve(filePath);
  const fileContent = fs.readFileSync(absolutePath);

  const handler = new TemplateHandler();
  const buffer = await handler.process(fileContent, processedData);

  return { buffer, template };
}

function mergeLockedAndDefaultFields(data, structure, lockedFields) {
  const variablesByName = new Map(
    (structure?.variables ?? []).map((variable) => [variable.name, variable]),
  );
  const loopsByName = new Map(
    (structure?.loops ?? []).map((loop) => [loop.name, loop]),
  );

  for (const [key, storedValue] of Object.entries(lockedFields ?? {})) {
    const variable = variablesByName.get(key);
    if (variable) {
      if (variable.locked || isEmptyValue(data[key])) {
        data[key] = storedValue;
      }
      continue;
    }

    const loop = loopsByName.get(key);
    if (loop && Array.isArray(storedValue)) {
      data[key] = mergeLoopDefaults(data[key], storedValue, loop);
      continue;
    }

    if (data[key] === undefined) {
      data[key] = storedValue;
    }
  }
}

function mergeLoopDefaults(currentValue, defaultRows, loop) {
  const currentRows = Array.isArray(currentValue) ? currentValue : [];
  const maxLength = Math.max(currentRows.length, defaultRows.length);
  const lockedFieldNames = new Set(
    (loop.fields ?? [])
      .filter((field) => field?.locked)
      .map((field) => field.name),
  );
  const fieldNames = new Set((loop.fields ?? []).map((field) => field?.name));
  const rows = [];

  for (let index = 0; index < maxLength; index++) {
    const current = isPlainObject(currentRows[index]) ? currentRows[index] : {};
    const defaults = isPlainObject(defaultRows[index]) ? defaultRows[index] : {};
    const row = { ...current };

    for (const [fieldName, defaultValue] of Object.entries(defaults)) {
      if (!fieldNames.has(fieldName)) continue;
      if (lockedFieldNames.has(fieldName) || isEmptyValue(row[fieldName])) {
        row[fieldName] = defaultValue;
      }
    }

    rows.push(row);
  }

  return rows;
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isEmptyValue(value) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "")
  );
}

function applyTemplateControlFields(structure, data) {
  for (const loop of structure?.loops ?? []) {
    const controlFields = (loop.fields ?? [])
      .map((field) => field.name)
      .filter(isTemplateControlField);

    if (controlFields.length === 0 || !Array.isArray(data[loop.name])) {
      continue;
    }

    data[loop.name] = data[loop.name].map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return row;

      const rowType = String(row.row_type ?? "normal");
      const isCareWeek = rowType === "care_week";

      return {
        ...row,
        show_normal_week: !isCareWeek,
        show_care_week: isCareWeek,
      };
    });
  }
}

async function findLockedFields(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { lockedFields: true },
  });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return template;
}

async function findStructureAndLockedFields(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { structure: true, lockedFields: true, path: true, originalPath: true },
  });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  if (hasTemplateStructure(template.structure)) {
    return {
      structure: template.structure,
      lockedFields: template.lockedFields,
      fileHasStructure: true,
    };
  }

  let fileStructure = { variables: [], loops: [] };
  const filePath = getTemplateActivePath(template);
  if (filePath) {
    try {
      fileStructure = await extractTemplateStructure(filePath);
    } catch (err) {
      console.error(
        "[template.service] Failed to inspect template file structure:",
        err.message,
      );
    }
  }

  return {
    structure: template.structure,
    lockedFields: template.lockedFields,
    fileHasStructure: hasTemplateStructure(fileStructure),
  };
}

async function configureStructure(id, { structure, lockedFields }) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return prisma.template.update({
    where: { id },
    data: { structure, lockedFields },
  });
}

async function updateLockedFields(id, lockedFields) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return prisma.template.update({
    where: { id },
    data: { lockedFields },
  });
}

/**
 * Analyze a DOCX template using AI to suggest tag placement.
 * Returns semantic structure + AI classification.
 */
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

/**
 * Apply AI classification to a DOCX file and create a tagged template.
 * Returns the tagged DOCX buffer + extracted structure.
 */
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
  listTemplates,
  findTemplateById,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  generateTemplateDocument,
  findLockedFields,
  findStructureAndLockedFields,
  configureStructure,
  updateLockedFields,
  analyzeTemplate,
  analyzeTemplateById,
  compileTemplate,
  applyClassificationToTemplate,
};
