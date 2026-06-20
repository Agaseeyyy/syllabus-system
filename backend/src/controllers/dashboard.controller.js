const dashboardService = require("../service/dashboard.service");

async function instructorDashboard(req, res, next) {
  const recentSyllabus = await dashboardService.instructorDashboard({
    userId: req.user.id,
  });

  res.json(recentSyllabus);
}

module.exports = {
  instructorDashboard,
};
