const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const {
  normalizeCurriculumPoCoContents,
} = require("./structure/rendering");
const { validateTemplateData } = require("./structure/validator");
const { getTemplateActivePath, resolveTemplateFilePath } = require("./utils/template-paths");
const { buildDocumentWithDocbuilder } = require("./builder/docbuilder");
const { fillEmptyWithPlaceholders } = require("./utils/build-placeholder-contents");

async function generateTemplateDocument(id, data, options = {}) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  let effectiveStructure = options.structure ?? template.structure;
  let filePath = getTemplateActivePath(template) || template.originalPath;
  if (!filePath) {
    throw new AppError("Template has no associated file path", 400);
  }

  // Auto-compile legacy/uncompiled templates to semantic slots on first export
  if (!effectiveStructure?.compiled && template.originalPath && (effectiveStructure?.variables || effectiveStructure?.loops)) {
    try {
      const { compileTemplate } = require("./template-compile.service");
      const updated = await compileTemplate(template.id, effectiveStructure);
      effectiveStructure = updated.structure;
      filePath = getTemplateActivePath(updated);
    } catch (e) {
      console.warn("[generateTemplateDocument] Auto-compile fallback:", e?.message);
    }
  }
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
