const fs = require("fs");
const path = require("path");
const { TemplateHandler, createDefaultPlugins } = require("easy-template-x");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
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
const { applyTagsToDocx } = require("./docx/tag-applicator");
const { getDocxDefaultFont, setDocxDefaultFont } = require("./utils/docx-font");
const {
  NORMAL_WEEK_ROW_TYPE,
  ROW_TYPE_FIELD,
  ROW_CONDITION_RULES,
} = require("./utils/constants");

async function generateTemplateDocument(id, data, options = {}) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  const filePath = getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  const effectiveStructure = options.structure ?? template.structure;
  const normalizedData = normalizeCurriculumPoCoContents(
    data,
    effectiveStructure,
  );

  flattenNestedLoopChildren(effectiveStructure, normalizedData);

  validateTemplateData(effectiveStructure, normalizedData);

  const mergedData = { ...normalizedData };

  applyTemplateControlFields(effectiveStructure, mergedData);

  const processedData = processRichTextFields(mergedData);

  const absolutePath = path.resolve(filePath);
  const styleSourcePath = template.originalPath
    ? path.resolve(template.originalPath)
    : absolutePath;

  let fileContent;
  if (options.structure) {
    const sourcePath = template.originalPath
      ? path.resolve(template.originalPath)
      : absolutePath;
    fileContent = await applyTagsToDocx(sourcePath, options.structure);
  } else {
    fileContent = fs.readFileSync(absolutePath);
  }

  const defaultFont =
    getDocxDefaultFont(styleSourcePath) ||
    getDocxDefaultFont(fileContent) ||
    "Arial";

  const handler = new TemplateHandler({
    plugins: [
      new RichTextRunsPlugin({ defaultFont }),
      ...createDefaultPlugins(),
    ],
  });
  const buffer = await handler.process(fileContent, processedData);

  return {
    buffer: setDocxDefaultFont(
      preserveTemplateTableStyles(buffer, styleSourcePath, effectiveStructure),
      defaultFont,
    ),
    template,
  };
}

function flattenNestedLoopChildren(structure, data) {
  for (const loop of structure?.loops ?? []) {
    if (!Array.isArray(data[loop.name])) continue;
    const primaryField = (loop.fields ?? [])[0]?.name;
    if (!primaryField) continue;

    data[loop.name] = data[loop.name].map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return row;
      if (!Array.isArray(row.children) || row.children.length === 0) return row;

      const childParts = row.children
        .map((child) => {
          if (!child || typeof child !== "object") return "";
          const raw = String(child[primaryField] ?? "");
          return raw.replace(/^<p[^>]*>/i, "").replace(/<\/p>$/i, "");
        })
        .filter(Boolean);

      if (childParts.length === 0) return row;

      const parentHtml = String(row[primaryField] ?? "").replace(/<\/p>$/i, "");
      return { ...row, [primaryField]: parentHtml + "<br/>" + childParts.join("<br/>") + "</p>" };
    });
  }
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
