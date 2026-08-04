const { Router } = require('express');
const dashboardController = require('./dashboard.controller');
const requireRole = require('../../middlewares/requireRole');
const { ROLES } = require('../../constants/roles');

const router = Router();

router.route('/').get(dashboardController.instructorDashboard);
router
  .route('/pc')
  .get(requireRole(ROLES.PC, ROLES.STAFF), dashboardController.programChairDashboard);
router
  .route('/dean-staff')
  .get(requireRole(ROLES.STAFF, ROLES.PC), dashboardController.deanStaffDashboard);

module.exports = router;
