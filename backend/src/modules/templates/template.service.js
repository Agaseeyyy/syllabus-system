const { prisma } = require("../../shared/lib/db");
const { Template } = require("@syllabus-system/shared");
const fs = require("fs");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES } = require("../../shared/constants/roles");
const { generateTemplateDocument } = require("./template-export.service");
const {
  getTemplateActivePath,
  hasTemplateStructure,
  resolveTemplateFilePath,
} = require("./utils/template-paths");
const { getDocxDefaultFont } = require("../../shared/utils/docx-font");
const { buildSampleContents } = require("./utils/build-sample-contents");
const { buildPlaceholderContents } = require("./utils/build-placeholder-contents");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { findProgramOutcomesInLockedFields } = require("./utils/parse-program-outcomes");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { attachLockedFormatToStructure, hydrateVariableExampleContent, hydrateLoopDefaults } = require("./analysis/enrich/sections");
const {
  detectDocxLayoutIssues,
  normalizeDocxBuffer,
} = require("./docx/docx-normalizer");

/**
 * Normalizes an uploaded template file in place. Fixes table layout and moves overlapping tables.
 */
function normalizeTemplateFileInPlace(filePath) {
  try {
    const buffer = fs.readFileSync(filePath);
    const { buffer: next, changed } = normalizeDocxBuffer(buffer);
    if (changed) fs.writeFileSync(filePath, next);
    return changed;
  } catch (err) {
    console.warn(`Template layout normalization skipped for ${filePath}: ${err.message}`);
    return false;
  }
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

  if (result.data.path) normalizeTemplateFileInPlace(result.data.path);

  const template = await prisma.template.create({
    data: {
      ...result.data,
      originalPath: result.data.path,
      structure: null,
      version: 1,
    },
  });

  return template;
}

/**
 * Reads layout issues in a template document. Returns null when the file is missing or not a DOCX.
 */
async function getTemplateLayoutReport(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError("Template not found", 404);
  }
  const activePath = getTemplateActivePath(template);
  if (!activePath || !fs.existsSync(activePath)) return { report: null };

  try {
    const buffer = fs.readFileSync(activePath);
    return { report: detectDocxLayoutIssues(buffer) };
  } catch (err) {
    console.warn(`Template layout report failed for ${activePath}: ${err.message}`);
    return { report: null };
  }
}

/**
 * Moves a table clear of an overlapping side panel. Updates the template version so previews redraw.
 */
async function fixTemplateLayout(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError("Template not found", 404);
  }
  const activePath = getTemplateActivePath(template);
  if (!activePath || !fs.existsSync(activePath)) {
    throw new AppError("The template has no document file.", 400);
  }

  let result;
  try {
    result = normalizeDocxBuffer(fs.readFileSync(activePath), { applyOverlapFix: true });
  } catch (err) {
    throw new AppError(`Cannot fix the document layout: ${err.message}`, 500);
  }
  if (result.error === "not-a-docx") {
    throw new AppError("The template file is not a valid DOCX document.", 400);
  }
  if (result.changed) {
    fs.writeFileSync(activePath, result.buffer);
    await prisma.template.update({
      where: { id },
      data: { version: { increment: 1 } },
    });
  }
  return result.report;
}

async function updateTemplate(id, data) {  const existing = await prisma.template.findUnique({ where: { id } });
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
    normalizeTemplateFileInPlace(newPath);
  }

  const template = await prisma.template.update({
    where: { id },
    data: {
      ...payload,
      version: { increment: 1 },
    },
  });

  if (newPath && existing.path && existing.path !== newPath) {
    // Clean up old files without failing the request. If the file is missing (ENOENT), log a warning and continue.
    // Do not throw errors inside the unlink callback.
    for (const filePath of [existing.path, existing.originalPath]) {
      if (!filePath) continue;
      fs.unlink(filePath, (err) => {
        if (!err) return;
        if (err.code === "ENOENT") {
          console.warn(`Template file already missing, skipping delete: ${filePath}`);
          return;
        }
        console.error("Error deleting old template file:", filePath, err);
      });
    }
  }

  return template;
}

async function deleteTemplate(id) {
  const existing = await prisma.template.findFirst({ where: { id } });
  if (!existing) {
    throw new AppError("Template not found.", 404);
  }

  // Guard against deleting a template referenced by existing syllabi.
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

  // Clean up files without throwing unhandled callback errors.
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

  return {
    structure: template.structure,
    lockedFields: template.lockedFields,
    // The configure UI's Fixed toggle seeds from defaultFields. A saved
    // structure has none (lockedFields holds only the locked keys), so an
    // unlocked field flipped to Fixed would render empty. Re-derive the seeds
    // from the template's own DOCX here — same path analyze uses.
    defaultFields: await buildDefaultFields(template),
    fileHasStructure: hasTemplateStructure(template.structure),
  };
}

// Per-field format HTML for every variable and loop column, locked or not. Best
// effort: a missing or unreadable source file yields an empty map, and the UI
// falls back to its existing placeholder text.
async function buildDefaultFields(template) {
  const structure = template.structure;
  if (!hasTemplateStructure(structure)) return {};
  const sourcePath = getTemplateSourcePath(template) || getTemplateActivePath(template);
  if (!sourcePath) return {};
  try {
    const semantic = await extractSemanticStructure(sourcePath, { includeFullText: false });
    const probe = {
      variables: (structure.variables ?? []).filter((v) => v?.name),
      loops: structure.loops ?? [],
      lockedFields: [],
    };
    hydrateVariableExampleContent(probe, semantic);
    hydrateLoopDefaults(probe, semantic);
    const defaults = { ...template.lockedFields };
    for (const field of probe.lockedFields ?? []) {
      if (field?.name && field.value !== undefined && !(field.name in defaults)) {
        defaults[field.name] = field.value;
      }
    }
    return defaults;
  } catch (e) {
    console.warn("[findStructureAndLockedFields] default seeding failed:", e?.message);
    return {};
  }
}

async function configureStructure(id, { structure, lockedFields }) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  // Preserve wizard-managed locked keys (e.g. program_outcomes) that the
  // configure UI does not manage — incoming keys still win.
  const mergedLockedFields = { ...(template.lockedFields ?? {}), ...(lockedFields ?? {}) };

  // The configure UI has no DOCX, so a first-time lock or a plain value saved
  // before rich-text inheritance reaches the editor without formatting. The
  // template's own DOCX is still on disk; re-attach its runs and alignment.
  const sourcePath = getTemplateActivePath(template);
  if (sourcePath) {
    try {
      const semantic = await extractSemanticStructure(sourcePath, { includeFullText: false });
      attachLockedFormatToStructure(structure, mergedLockedFields, semantic);
    } catch (e) {
      console.warn("[configureStructure] format re-attach failed:", e?.message);
    }
  }

  return prisma.template.update({
    where: { id },
    data: { structure, lockedFields: mergedLockedFields },
  });
}
// Client-supplied structure wins; otherwise fall back to the compiled one.
function resolvePreviewStructure(template, clientStructure) {
  return hasTemplateStructure(clientStructure)
    ? clientStructure
    : hasTemplateStructure(template.structure)
      ? template.structure
      : null;
}

// No compiled structure: render the uploaded DOCX directly. Returns null when
// the source file is gone so callers raise their own error.
async function renderRawTemplatePdf(template, suffix) {
  const rawPath = template.originalPath || template.path;
  if (!rawPath) return null;
  const sourcePath = resolveTemplateFilePath(rawPath);
  if (!fs.existsSync(sourcePath)) return null;
  const rawBuffer = fs.readFileSync(sourcePath);
  return {
    buffer: await convertDocxBufferToPdf(rawBuffer),
    filename: `${template.name.replace(/\s+/g, "_")}-${suffix}.pdf`,
  };
}

async function previewSampleTemplate(
  id,
  { lockedFields, defaultFields, structure: clientStructure } = {},
) {
  const template = await findTemplateById(id);
  const structure = resolvePreviewStructure(template, clientStructure);

  if (!hasTemplateStructure(structure)) {
    const raw = await renderRawTemplatePdf(template, "sample");
    if (raw) return raw;
    throw new AppError("Template has no structure to preview.", 400);
  }

  const filePath = getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path.", 404);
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

// Placeholder variant: renders the compiled structure with
// "[<LABEL>]" markers instead of real or sample values.
async function previewPlaceholderTemplate(id, { structure: clientStructure } = {}) {
  const template = await findTemplateById(id);
  const structure = resolvePreviewStructure(template, clientStructure);

  if (!hasTemplateStructure(structure)) {
    const raw = await renderRawTemplatePdf(template, "template");
    if (raw) return raw;
    throw new AppError("Template has no structure to preview", 400);
  }

  const { buffer } = await generateTemplateDocument(
    id,
    buildPlaceholderContents(structure),
    {
      structure: hasTemplateStructure(clientStructure) ? clientStructure : undefined,
    },
  );

  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${template.name.replace(/\s+/g, "_")}-template.pdf`,
  };
}

async function previewCompiledTemplate(
  id,
  { structure: clientStructure } = {},
) {
  const template = await findTemplateById(id);
  const structure = resolvePreviewStructure(template, clientStructure);

  if (structure) {
    const { buffer } = await generateTemplateDocument(
      id,
      buildSampleContents(structure, template.lockedFields ?? {}),
      { structure },
    );
    return {
      buffer: await convertDocxBufferToPdf(buffer),
      filename: `${template.name.replace(/\s+/g, "_")}-preview.pdf`,
    };
  }

  const filePath = template.originalPath || getTemplateActivePath(template);
  if (!filePath) {
    throw new AppError("Template has no associated file path", 404);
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
  findLockedFields,
  findStructureAndLockedFields,
  configureStructure,
  updateLockedFields,
  previewSampleTemplate,
  previewPlaceholderTemplate,
  previewCompiledTemplate,
  getTemplateDefaultFont,
  getTemplateLayoutReport,
  fixTemplateLayout,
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
