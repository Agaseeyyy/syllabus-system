const dashboardService = require("./dashboard.service");

async function instructorDashboard(req, res, next) {
  try {
    const recentSyllabus = await dashboardService.instructorDashboard({
      userId: req.user.id,
    });

    res.json(recentSyllabus);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  instructorDashboard,
};
