const repositoryService = require("./repository.service");
const {
  CONTENT_TYPE_HEADER,
  DOCX_MIME_TYPE,
  PDF_MIME_TYPE,
} = require("../../shared/constants/http");

async function list(req, res, next) {
  try {
    const repository = await repositoryService.listRepository({
      ...req.query,
      actor: req.user,
    });
    res.json(repository);
  } catch (err) {
    next(err);
  }
}

async function facets(req, res, next) {
  try {
    const data = await repositoryService.getRepositoryFacets(req.user);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

async function findById(req, res, next) {
  try {
    const repository = await repositoryService.findRepositoryById(req.params.id);
    res.json(repository);
  } catch (err) {
    next(err);
  }
}

// `?annotations=` is a string; convert it at the transport boundary so the
// service only ever sees a real boolean. Only an explicit "false" turns the
// layer off; absent or unrecognised values stay undefined, which the export
// funnel reads as the staff default (on).
function readAnnotationsFlag(value) {
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

async function preview(req, res, next) {
  try {
    const repository = await repositoryService.previewRepositoryById(
      req.params.id,
      { annotations: readAnnotationsFlag(req.query.annotations) },
    );
    res.json(repository);
  } catch (err) {
    next(err);
  }
}

async function destroy(req, res, next) {
  try {
    const deleted = await repositoryService.deleteRepository(req.params.id, req.user);
    res.json({ message: "Repository deleted successfully", resource: deleted });
  } catch (err) {
    next(err);
  }
}

async function exportRepository(req, res, next) {
  try {
    const buffer = await repositoryService.exportRepository({
      format: req.query.format,
      id: req.params.id,
      annotations: readAnnotationsFlag(req.query.annotations),
    });
    if (req.query.format === "pdf") {
      res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
      res.setHeader("Content-Disposition", "attachment; filename=export.pdf");
      return res.send(buffer);
    }

    res.setHeader(CONTENT_TYPE_HEADER, DOCX_MIME_TYPE);
    res.setHeader("Content-Disposition", "attachment; filename=export.docx");
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
}

async function addToArchive(req, res, next) {
  try {
    await repositoryService.addToArchive(req.body.ids, req.user.id);
    res.json({ message: "Repository archived successfully" });
  } catch (err) {
    next(err);
  }
}

async function termCount(req, res, next) {
  try {
    const count = await repositoryService.countTermSyllabi({
      academicYear: req.query.academicYear,
      semester: req.query.semester,
    });
    res.json({ count });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  facets,
  findById,
  preview,
  destroy,
  exportRepository,
  addToArchive,
  termCount,
};
