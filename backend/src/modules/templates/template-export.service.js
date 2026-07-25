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
