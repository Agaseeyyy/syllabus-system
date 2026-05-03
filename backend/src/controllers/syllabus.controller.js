const syllabusService = require("../service/syllabus.service");

async function listSyllabus(req, res, next) {
  const syllabus = await syllabusService.listSyllabus();
  res.json(syllabus);
}

async function createDraft(req, res, next) {
  try {
    console.log(req.body);

    const syllabus = await syllabusService.createDraft(req.body);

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
    const syllabus = await syllabusService.updateDraft(req.params.id, req.body);

    res.json({
      message: "Draft syllabus updated successfully",
      resources: syllabus,
    });
  } catch (err) {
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

module.exports = {
  listSyllabus,
  createDraft,
  updateDraft,
  findSyllabusById,
};
