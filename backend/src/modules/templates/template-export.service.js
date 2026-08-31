const fs = require("fs");
const path = require("path");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const {
  normalizeCurriculumPoCoContents,
} = require("./structure/rendering");
const { validateTemplateData } = require("./structure/validator");
const { getTemplateActivePath, resolveTemplateFilePath } = require("./utils/template-paths");
const { buildDocumentWithDocbuilder } = require("./builder/document-builder.service");
const { fillEmptyWithPlaceholders } = require("./utils/build-placeholder-contents");

async function generateTemplateDocument(id, data, options = {}) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  const filePath = template.originalPath || getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  const effectiveStructure = options.structure ?? template.structure;
  const effectiveData = options.usePlaceholders
    ? fillEmptyWithPlaceholders(data, effectiveStructure)
    : data;
  const normalizedData = normalizeCurriculumPoCoContents(
    effectiveData,
    effectiveStructure,
  );

  validateTemplateData(effectiveStructure, normalizedData);

  const absolutePath = resolveTemplateFilePath(filePath);
  const { buffer } = await buildDocumentWithDocbuilder(
    absolutePath,
    effectiveStructure,
    normalizedData,
  );

  return {
    buffer,
    template,
  };
}

module.exports = {
  generateTemplateDocument,
};
