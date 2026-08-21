const { prisma } = require("../../shared/lib/db");
const { Template } = require("@syllabus-system/shared");
const fs = require("fs");
const path = require("path");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES } = require("../../shared/constants/roles");
const {
  extractTemplateStructure,
} = require("./structure/structure-extractor");
const {
  reconcileExtractedStructureWithLockedFields,
} = require("./structure/locked-fields");
const {
  analyzeTemplate,
  analyzeTemplateById,
  applyClassificationToTemplate,
  compileTemplate,
} = require("./template-compile.service");
const { generateTemplateDocument } = require("./template-export.service");
const {
  getTemplateActivePath,
  hasTemplateStructure,
} = require("./utils/template-paths");
const { getDocxDefaultFont } = require("./utils/docx-font");
const { buildSampleContents } = require("./utils/build-sample-contents");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { generateTaggedStructure } = require("./docx/structure");
const { findProgramOutcomesInLockedFields } = require("./utils/parse-program-outcomes");

function buildLockedFieldsFromClassification(classification) {
  const lockedFields = {};
  for (const lf of classification.lockedFields || []) {
    lockedFields[lf.name] = lf.value;
  }
  return lockedFields;
}

async function applyClassification(id, classification) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  const structure = generateTaggedStructure(classification);
  const lockedFields = buildLockedFieldsFromClassification(classification);

  return prisma.template.update({
    where: { id },
    data: { structure, lockedFields },
  });
}

async function listTemplates(filters = {}) {
  const callerRole = filters.user?.role;
  const where = {};

  // Non-STAFF callers only see active templates.
  if (callerRole !== ROLES.STAFF) {
    where.status = "active";
  }

  const templates = await prisma.template.findMany({
    where,
    select: {
      id: true,
      name: true,
      description: true,
      version: true,
      createdAt: true,
      updatedAt: true,
      status: true,
      lockedFields: true,
    },
  });

  return templates.map((t) => ({
    ...t,
    programOutcomes: findProgramOutcomesInLockedFields(t.lockedFields),
  }));
}

async function findTemplateById(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  return template;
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
    fs.unlink(existing.originalPath, (err) => {
       if (err) {
        console.error("Error deleting original template file:", err);
        throw new AppError("Failed to delete original template file", 500);
      }
    })
  }

  return template;
}

async function deleteTemplate(id) {
  const existing = await prisma.template.findFirst({ where: { id } });
  if (!existing) {
    throw new AppError("Template not found", 404);
  }

  // templateId is REQUIRED on Syllabus, so we must not cascade-delete syllabi.
  // Guard against deleting a template that any syllabus still uses; otherwise
  // the delete would fail at the FK anyway, but here we return a clear error
  // instead of crashing the request/server.
  const usageCount = await prisma.syllabus.count({
    where: { templateId: id },
  });
  if (usageCount > 0) {
    throw new AppError(
      `Cannot delete template: ${usageCount} syllabus(es) still use it. Remove or reassign those syllabi first.`,
      409,
    );
  }

  const template = await prisma.template.delete({
    where: { id },
  });

  // Best-effort file cleanup. unlink runs in a libuv callback, so any throw
  // here would be uncaught and crash the --watch server; log instead.
  for (const filePath of [template.path, template.originalPath]) {
    if (!filePath) continue;
    fs.unlink(filePath, (err) => {
      if (err && err.code !== "ENOENT") {
        console.error("Error deleting template file:", filePath, err);
      }
    });
  }

  return template;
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
async function previewSampleTemplate(
  id,
  { lockedFields, defaultFields, structure: clientStructure } = {},
) {
  const template = await findTemplateById(id);
  const structure = hasTemplateStructure(clientStructure)
    ? clientStructure
    : hasTemplateStructure(template.structure)
      ? template.structure
      : null;

  if (!hasTemplateStructure(structure)) {
    throw new AppError("Template has no structure to preview", 400);
  }

  const filePath = getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 404);
  }

  const effectiveLocked = lockedFields ?? template.lockedFields ?? {};
  const { buffer } = await generateTemplateDocument(
    id,
    buildSampleContents(structure, effectiveLocked, defaultFields),
    {
      structure: hasTemplateStructure(clientStructure)
        ? clientStructure
        : undefined,
    },
  );

  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${template.name.replace(/\s+/g, "_")}-sample.pdf`,
  };
}

async function previewCompiledTemplate(
  id,
  { structure: clientStructure } = {},
) {
  const template = await findTemplateById(id);
  const filePath = template.originalPath || getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 404);
  }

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

  const sourcePath = resolveTemplateFilePath(filePath);
  const rawBuffer = fs.readFileSync(sourcePath);
  const pdfBuffer = await convertDocxBufferToPdf(rawBuffer);

  return {
    buffer: pdfBuffer,
    filename: `${template.name.replace(/\s+/g, "_")}-preview.pdf`,
  };
}

async function updateLockedFields(id, lockedFields) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return prisma.template.update({
    where: { id },
    data: { lockedFields },
  });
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
  previewSampleTemplate,
  previewCompiledTemplate,
  analyzeTemplate,
  analyzeTemplateById,
  compileTemplate,
  applyClassificationToTemplate,
  applyClassification,
  getTemplateDefaultFont,
};

async function getTemplateDefaultFont(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { path: true, originalPath: true },
  });
  if (!template) return null;
  const docxPath = getTemplateActivePath(template);
  if (!docxPath) return null;
  return getDocxDefaultFont(docxPath);
}
