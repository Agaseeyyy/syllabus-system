const { AppError } = require("../../utils/app-error.utils");
const repositoryService = require("./repository.service");
const syllabusService = require("../syllabus/syllabus.service");
const {
  CONTENT_TYPE_HEADER,
  DOCX_MIME_TYPE,
  PDF_MIME_TYPE,
} = require("../../constants/http");

async function list(req, res, next) {
  const repository = await repositoryService.listRepository();
  res.json(repository);
}

async function findById(req, res, next) {
  const repository = await repositoryService.findRepositoryById(req.params.id);
  res.json(repository);
}

async function preview(req, res, next) {
  const repository = await repositoryService.previewRepositoryById(
    req.params.id,
  );
  res.json(repository);
}

async function destroy(req, res, next) {
  try {
    const deleted = await syllabusService.deleteSyllabus({
      ids: [req.params.id],
    });
    res.json({ message: "Repository deleted successfully", resource: deleted });
  } catch (error) {
    console.error(error);
    next(error);
  }
}

async function exportRepository(req, res, next) {
  try {
    const buffer = await repositoryService.exportRepository({
      format: req.query.format,
      id: req.params.id,
    });
    if (req.query.format === "pdf") {
      res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
      res.setHeader("Content-Disposition", "attachment; filename=export.pdf");
      return res.send(buffer);
    }

    req.query.format === "docx";
    res.setHeader(
      CONTENT_TYPE_HEADER,
      DOCX_MIME_TYPE,
    );
    res.setHeader("Content-Disposition", "attachment; filename=export.docx");
    return res.send(buffer);
  } catch (error) {
    console.error(error);
    next(error);
  }
}

async function addToArchive(req, res, next) {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    if (!ids.length) throw new AppError("No ids provided", 400);

    console.log("test b ", ids);

    await repositoryService.addToArchive(ids);
    res.json({ message: "Repository archived successfully" });
  } catch (error) {
    console.error(error);
    next(error);
  }
}

module.exports = {
  list,
  findById,
  preview,
  destroy,
  exportRepository,
  addToArchive,
};
