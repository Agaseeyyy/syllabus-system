const { Router } = require('express');
const dashboardController = require('./dashboard.controller');
const requireRole = require('../../shared/middlewares/requireRole');
const { ROLES } = require('../../shared/constants/roles');

const router = Router();

router.route('/').get(dashboardController.instructorDashboard);
router
  .route('/pc')
  .get(requireRole(ROLES.PC, ROLES.STAFF), dashboardController.programChairDashboard);
router
  .route('/dean-staff')
  .get(requireRole(ROLES.STAFF, ROLES.PC), dashboardController.deanStaffDashboard);
// DB-side paginated print queue for the dean-staff queue page
router
  .route('/dean-staff/queue')
  .get(requireRole(ROLES.STAFF, ROLES.PC), dashboardController.deanStaffQueue);

module.exports = router;
