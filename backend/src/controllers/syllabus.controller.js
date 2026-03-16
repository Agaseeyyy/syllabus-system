const syllabusService = require("../service/syllabus.service");

async function listSyllabus(req, res, next) {
  const syllabus = await syllabusService.listSyllabus();
  res.json(syllabus);
}

module.exports = {
  listSyllabus,
};
