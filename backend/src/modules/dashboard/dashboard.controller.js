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

async function programChairDashboard(req, res, next) {
  try {
    const dashboard = await dashboardService.programChairDashboard();

    res.json(dashboard);
  } catch (err) {
    next(err);
  }
}

async function deanStaffDashboard(req, res, next) {
  try {
    const dashboard = await dashboardService.deanStaffDashboard();

    res.json(dashboard);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  instructorDashboard,
  programChairDashboard,
  deanStaffDashboard,
};
