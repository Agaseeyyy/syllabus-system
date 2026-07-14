const syllabusService = require("./syllabus.service");
const { CONTENT_TYPE_HEADER, PDF_MIME_TYPE } = require("../../constants/http");

async function listSyllabus(req, res, next) {
  try {
    const syllabus = await syllabusService.listSyllabus({
      userId: req.user.id,
      role: req.user.role,
      courseId: req.query.courseId,
      curriculumId: req.query.curriculumId,
      academicYear: req.query.academicYear,
    });
    res.json(syllabus);
  } catch (err) {
    next(err);
  }
}

async function createDraft(req, res, next) {
  try {
    const syllabus = await syllabusService.createDraft({
      ...req.body,
      creatorId: req.user.id,
    });

    res.json({
      message: "Draft syllabus created successfully",
      resources: syllabus,
    });
  } catch (err) {
    next(err);
  }
}

async function updateDraft(req, res, next) {
  try {
    const syllabus = await syllabusService.updateDraft(req.params.id, {
      ...req.body,
      userId: req.user.id,
    });

    res.json({
      message: "Draft syllabus updated successfully",
      resources: syllabus,
    });
  } catch (err) {
    console.error(err);
    next(err);
  }
}

async function findSyllabusById(req, res, next) {
  try {
    const syllabus = await syllabusService.findSyllabusById(req.params.id);

    res.json(syllabus);
  } catch (err) {
    next(err);
  }
}

async function previewPdf(req, res, next) {
  try {
    const { buffer, filename } =
      await syllabusService.generateSyllabusPdfPreview(
        req.params.id,
        req.body.contents,
      );

    res.setHeader(CONTENT_TYPE_HEADER, PDF_MIME_TYPE);
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.end(buffer);
  } catch (err) {
    next(err);
  }
}

async function deleteSyllabus(req, res, next) {
  try {
    const deleted = await syllabusService.deleteSyllabus({ ids: req.body });

    res.json({
      message: "Syllabus deleted successfully",
      resources: deleted,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listSyllabus,
  createDraft,
  updateDraft,
  findSyllabusById,
  previewPdf,
  deleteSyllabus,
};
