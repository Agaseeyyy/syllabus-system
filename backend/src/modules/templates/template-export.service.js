const fs = require("fs");
const path = require("path");
const { TemplateHandler, createDefaultPlugins } = require("easy-template-x");
const { prisma } = require("../../config/db");
const { AppError } = require("../../utils/AppError");
const { processRichTextFields } = require("./utils/ooxml/html-to-ooxml");
const { RichTextRunsPlugin } = require("./utils/ooxml/rich-text-runs-plugin");
const { isTemplateControlField } = require("./structure/field-helpers");
const {
  normalizeCurriculumPoCoContents,
} = require("./structure/rendering");
const { validateTemplateData } = require("./structure/validator");
const { getTemplateActivePath } = require("./utils/template-paths");
const {
  preserveTemplateTableStyles,
} = require("./docx/style-preserver");
const {
  NORMAL_WEEK_ROW_TYPE,
  ROW_TYPE_FIELD,
  ROW_CONDITION_RULES,
} = require("./utils/constants");

async function generateTemplateDocument(id, data) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  const filePath = getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  const normalizedData = normalizeCurriculumPoCoContents(data, template.structure);

  validateTemplateData(template.structure, normalizedData);

  const mergedData = { ...normalizedData };
  const lockedFields = template.lockedFields ?? {};

  mergeLockedAndDefaultFields(mergedData, template.structure, lockedFields);

  applyTemplateControlFields(template.structure, mergedData);

  const processedData = processRichTextFields(mergedData);

  const absolutePath = path.resolve(filePath);
  const styleSourcePath = template.originalPath
    ? path.resolve(template.originalPath)
    : absolutePath;
  const fileContent = fs.readFileSync(absolutePath);

  const handler = new TemplateHandler({
    plugins: [new RichTextRunsPlugin(), ...createDefaultPlugins()],
  });
  const buffer = await handler.process(fileContent, processedData);

  return {
    buffer: preserveTemplateTableStyles(buffer, styleSourcePath, template.structure),
    template,
  };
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

    const matchingRules = ROW_CONDITION_RULES.filter((rule) =>
      controlFields.includes(rule.field),
    );

    data[loop.name] = data[loop.name].map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return row;

      const rowType = String(row[ROW_TYPE_FIELD] ?? NORMAL_WEEK_ROW_TYPE);
      const flags = {};
      for (const rule of matchingRules) {
        flags[rule.field] = rowType === rule.rowType;
        if (rule.complement) {
          flags[rule.complement] = rowType !== rule.rowType;
        }
      }

      return { ...row, ...flags };
    });
  }
}

module.exports = {
  generateTemplateDocument,
};
