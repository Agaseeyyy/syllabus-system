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
    const dashboard = await dashboardService.programChairDashboard(req.user);

    res.json(dashboard);
  } catch (err) {
    next(err);
  }
}

async function deanStaffDashboard(req, res, next) {
  try {
    const dashboard = await dashboardService.deanStaffDashboard(req.user);

    res.json(dashboard);
  } catch (err) {
    next(err);
  }
}

async function deanStaffQueue(req, res, next) {
  try {
    const queue = await dashboardService.deanStaffQueuePage({
      page: Number(req.query.page) || 1,
      pageSize: Math.min(Number(req.query.pageSize) || 5, 100),
      query: req.query.q,
      faculty: req.query.faculty,
      program: req.query.program,
      status: req.query.status,
    }, req.user);
    res.json(queue);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  instructorDashboard,
  programChairDashboard,
  deanStaffDashboard,
  deanStaffQueue,
};
