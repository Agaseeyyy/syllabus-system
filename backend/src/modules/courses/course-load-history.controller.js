const courseLoadHistoryService = require("./course-load-history.service");

async function listCourseLoadHistory(req, res, next) {
  try {
    res.json(
      await courseLoadHistoryService.listCourseLoadHistory(
        req.user,
        req.query,
      ),
    );
  } catch (err) {
    next(err);
  }
}

module.exports = { listCourseLoadHistory };
