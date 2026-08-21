const fs = require("fs");
const path = require("path");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const {
  normalizeCurriculumPoCoContents,
} = require("./structure/rendering");
const { validateTemplateData } = require("./structure/validator");
const { getTemplateActivePath } = require("./utils/template-paths");
const { getDocxDefaultFont, setDocxDefaultFont } = require("./utils/docx-font");
const { buildDocumentWithDocbuilder } = require("./builder/document-builder.service");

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
  const normalizedData = normalizeCurriculumPoCoContents(
    data,
    effectiveStructure,
  );

  flattenNestedLoopChildren(effectiveStructure, normalizedData);
  validateTemplateData(effectiveStructure, normalizedData);

  function resolveTemplateFilePath(p) {
    if (!p) return null;
    const candidates = [
      path.resolve(p),
      path.resolve(process.cwd(), p),
      path.resolve(process.cwd(), "backend", p),
      path.resolve(__dirname, "../../../", p),
      path.resolve(__dirname, "../../../../", p),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return path.resolve(p);
  }

  const absolutePath = resolveTemplateFilePath(filePath);
  const defaultFont =
    getDocxDefaultFont(absolutePath) ||
    "Arial";

  const { buffer } = await buildDocumentWithDocbuilder(
    absolutePath,
    normalizedData,
    effectiveStructure,
  );

  return {
    buffer: setDocxDefaultFont(buffer, defaultFont),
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

module.exports = {
  generateTemplateDocument,
};
