const standards = require("./standards.service");

async function listPrograms(req, res, next) {
  try { res.json(await standards.listPrograms(req.user)); } catch (error) { next(error); }
}
async function getProgramSettings(req, res, next) {
  try { res.json(await standards.readProgramSettings(req.params.programId, req.user)); } catch (error) { next(error); }
}
async function updateProgramSettings(req, res, next) {
  try { res.json(await standards.updateProgramSettings(req.params.programId, req.body, req.user)); } catch (error) { next(error); }
}
async function listChoiceCatalogs(req, res, next) {
  try { res.json(await standards.listChoiceCatalogs(req.user, req.query.programId)); } catch (error) { next(error); }
}
async function saveChoiceCatalog(req, res, next) {
  try { res.json(await standards.saveChoiceCatalog(req.params.id, req.body, req.user)); } catch (error) { next(error); }
}
async function listCourseOutcomeCatalogs(req, res, next) {
  try { res.json(await standards.listCourseOutcomeCatalogs(req.user)); } catch (error) { next(error); }
}
async function saveCourseOutcomeCatalog(req, res, next) {
  try { res.json(await standards.saveCourseOutcomeCatalog(req.body, req.user)); } catch (error) { next(error); }
}

module.exports = {
  listPrograms,
  getProgramSettings,
  updateProgramSettings,
  listChoiceCatalogs,
  saveChoiceCatalog,
  listCourseOutcomeCatalogs,
  saveCourseOutcomeCatalog,
};
