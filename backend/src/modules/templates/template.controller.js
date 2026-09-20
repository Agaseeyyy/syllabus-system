const { AppError } = require("../../shared/utils/AppError");
function sanitizeFilename(name){ return String(name).replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,80) || "download"; }
const { templateService } = require("./index.js");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { convertDocxBufferToPdf } = require("../../shared/lib/document-converter");
const { CONTENT_TYPE_HEADER, DOCX_MIME_TYPE } = require("../../shared/constants/http");
const { resolveTemplateFilePath } = require("./utils/template-paths");

async function list(req, res, next) {
  try {
    const templates = await templateService.listTemplates({ user: req.user });
    res.json(templates);
  } catch (err) {
    next(err);
  }
}

async function getTemplateById(req, res, next) {
  try {
    const template = await templateService.findTemplateById(req.params.id);
    res.json(template);
  } catch (err) {
    next(err);
  }
}

async function store(req, res, next) {
  let template;

  try {
    if (req.params.id || req.method === "PUT" || req.method === "PATCH") {
      template = await templateService.updateTemplate(req.params.id, {
        ...req.body,
        path: req.file?.path,
      });
    } else {
      template = await templateService.createTemplate({
        ...req.body,
        path: req.file?.path,
      });
    }

    res.json({
      message: "Template uploaded successfully",
      resource: template,
    });
  } catch (err) {
    setTimeout(() => {
      if (!req.file || !req.file.path) return;

      fs.unlink(req.file.path, (unlinkErr) => {
        if (unlinkErr) {
          console.error("Error deleting file:", unlinkErr);
        }
      });
    }, 200);

    next(err);
  }
}

async function destroy(req, res, next) {
  try {
    const template = await templateService.deleteTemplate(req.params.id);
    res.json({
      message: "Template deleted successfully",
      resource: template,
    });
  } catch (err) {
    next(err);
  }
}

async function getLockedFields(req, res, next) {
  try {
    const lockedFields = await templateService.findLockedFields(req.params.id);
    res.json({ lockedFields });
  } catch (err) {
    next(err);
  }
}

async function getStructureAndLockedFields(req, res, next) {
  try {
    const { structure, lockedFields, defaultFields, fileHasStructure } =
      await templateService.findStructureAndLockedFields(req.params.id);
    res.json({ structure, lockedFields, defaultFields, fileHasStructure });
  } catch (err) {
    next(err);
  }
}

async function getTemplateFont(req, res, next) {
  try {
    const fontFamily = await templateService.getTemplateDefaultFont(req.params.id);
    res.json({ fontFamily });
  } catch (err) {
    next(err);
  }
}

// PATCH /:id/structure
// Admin sets which fields are locked and provides initial values for locked ones.
async function configureStructure(req, res, next) {
  try {
    const { structure, lockedFields } = req.body;
    const template = await templateService.configureStructure(req.params.id, {
      structure,
      lockedFields: lockedFields ?? {},
    });
    res.json({ message: "Structure configured", resource: template });
  } catch (err) {
    next(err);
  }
}

// PATCH /:id/locked-fields
// Admin updates the stored values for locked fields without touching the structure config.
async function updateLockedFields(req, res, next) {
  try {
    const template = await templateService.updateLockedFields(
      req.params.id,
      req.body,
    );
    res.json({ message: "Locked fields updated", resource: template });
  } catch (err) {
    next(err);
  }
}

async function exportSyllabus(req, res, next) {
  try {
    const { id } = req.params;
    const { syllabus } = req.body;

    if (!syllabus || typeof syllabus !== "object") {
      throw new AppError("Invalid syllabus data.", 400);
    }

    const { buffer, template } = await templateService.generateTemplateDocument(
      id,
      syllabus,
    );

    const filename = `export-${template.name.replace(/\s+/g, "_")}-${Date.now()}.docx`;

    res.setHeader(
      CONTENT_TYPE_HEADER,
      DOCX_MIME_TYPE,
    );
    const _safe = sanitizeFilename(filename); res.setHeader("Content-Disposition", `attachment; filename="${_safe}"; filename*=UTF-8''${encodeURIComponent(_safe)}`);
    res.end(Buffer.from(buffer));
  } catch (err) {
    next(err);
  }
}

/**
 * POST /analyze
 * Upload a clean DOCX for AI analysis.
 * Returns semantic structure + AI classification.
 */
async function analyze(req, res, next) {
  try {
    if (req.params.id) {
      const result = await templateService.analyzeTemplateById(req.params.id);
      return res.json({
        message: "Template analyzed successfully",
        semanticStructure: result.semanticStructure,
        classification: result.classification,
      });
    }

    if (!req.file?.path) {
      throw new AppError("No DOCX file was uploaded.", 400);
    }

    const result = await templateService.analyzeTemplate(req.file.path);

    console.log("[Controller] semanticStructure sections:", result.semanticStructure?.sections?.length);
    console.log("[Controller] tables in sections:", result.semanticStructure?.sections?.filter(s => s.type === "table")?.length);

    res.json({
      message: "Template analyzed successfully",
      semanticStructure: result.semanticStructure,
      classification: result.classification,
    });
  } catch (err) {
    next(err);
  } finally {
    if (!req.params.id && req.file?.path) {
      fs.unlink(req.file.path, () => {});
    }
  }
}

async function compile(req, res, next) {
  try {
    const classification = req.body?.classification ?? req.body;
    const template = await templateService.compileTemplate(
      req.params.id,
      classification,
    );

    res.json({
      message: "Template compiled successfully",
      resource: template,
    });
  } catch (err) {
    next(err);
  }
}

async function spotClassify(req, res, next) {
  try {
    const { blockId, tableData, semanticStructure } = req.body;
    const result = await templateService.spotClassifyTemplateBlock(req.params.id, {
      blockId,
      tableData,
      semanticStructure,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function previewTemplate(req, res, next) {
  try {
    const { id } = req.params;
    const { variant = "compiled" } = req.query;
    const { structure } = req.body ?? {};

    // Placeholder variant: every mapped field renders as an
    // [<LABEL>] marker for faculty clarity.
    if (variant === "template") {
      const result = await templateService.previewPlaceholderTemplate(id, {
        structure,
      });
      return res.json({
        buffer: result.buffer,
        filename: result.filename,
      });
    }

    // filled/sample must render SAMPLE content (the compiled DOCX on disk
    // carries {{s__tag}} SDT display text, which is not a "filled" view).
    // Without a client structure the service falls back to the stored one.
    if (
      ["filled", "sample"].includes(variant) ||
      (structure && variant === "compiled")
    ) {
      const result = await templateService.previewCompiledTemplate(id, {
        structure,
      });
      return res.json({
        buffer: result.buffer,
        filename: result.filename,
      });
    }

    const template = await templateService.findTemplateById(id);
    const filePath =
      variant === "original"
        ? template.originalPath || template.path
        : template.path || template.originalPath;

    const absolutePath = resolveTemplateFilePath(filePath);

    if (!fs.existsSync(absolutePath)) {
      throw new AppError("Template file was not found on disk.", 404);
    }

    const { mtimeMs } = fs.statSync(absolutePath);
    const cacheDir = path.join(os.tmpdir(), "syllabus-template-previews");
    // v2: keep-together pagination changed converter output — bust old caches.
    const cachePath = path.join(
      cacheDir,
      `${id}-${variant}-v2-${Math.round(mtimeMs)}.pdf`,
    );

    let pdfBuffer;
    if (fs.existsSync(cachePath)) {
      pdfBuffer = fs.readFileSync(cachePath);
    } else {
      pdfBuffer = await convertDocxBufferToPdf(fs.readFileSync(absolutePath));
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(cachePath, pdfBuffer);
    }

    res.json({
      buffer: pdfBuffer,
      filename: `${template.name.replace(/\s+/g, "_")}-${variant}.pdf`,
    });
  } catch (err) {
    next(err);
  }
}

async function previewSample(req, res, next) {
  try {
    const { id } = req.params;
    const rawLocked = req.body?.lockedFields;
    const lockedFields =
      rawLocked && typeof rawLocked === "object" && !Array.isArray(rawLocked)
        ? rawLocked
        : {};
    const rawDefaults = req.body?.defaultFields;
    const defaultFields =
      rawDefaults && typeof rawDefaults === "object" && !Array.isArray(rawDefaults)
        ? rawDefaults
        : {};
    const structure = req.body?.structure;

    const result = await templateService.previewSampleTemplate(id, {
      lockedFields,
      defaultFields,
      structure,
    });

    res.json({ buffer: result.buffer, filename: result.filename });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /:id/download
 * Download the active template DOCX file.
 */
async function downloadTemplate(req, res, next) {
  try {
    const { id } = req.params;
    const template = await templateService.findTemplateById(id);
    const filePath = template.path || template.originalPath;

    if (!filePath) {
      throw new AppError("Template has no associated file.", 404);
    }

    const path = require("path");
    const absolutePath = path.resolve(filePath);

    if (!fs.existsSync(absolutePath)) {
      throw new AppError("Template file was not found on disk.", 404);
    }

    const filename = `${template.name.replace(/\s+/g, "_")}.docx`;

    res.setHeader(
      CONTENT_TYPE_HEADER,
      DOCX_MIME_TYPE,
    );
    const _safe = sanitizeFilename(filename); res.setHeader("Content-Disposition", `attachment; filename="${_safe}"; filename*=UTF-8''${encodeURIComponent(_safe)}`);
    // send defaults to 404 when any path segment starts with "." — upload
    // dirs under dotfile roots (e.g. git worktrees in .qoder/) must still
    // serve. The path comes from the DB row, never from the request, so the
    // traversal guard this option relaxes does not apply here.
    res.sendFile(absolutePath, { dotfiles: "allow" });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  getTemplateById,
  store,
  destroy,
  getLockedFields,
  getStructureAndLockedFields,
  getTemplateFont,
  configureStructure,
  updateLockedFields,
  exportSyllabus,
  analyze,
  compile,
  spotClassify,
  previewTemplate,
  previewSample,
  downloadTemplate,
};
