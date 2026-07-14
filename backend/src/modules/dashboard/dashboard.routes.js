const { Router } = require('express');
const dashboardController = require('./dashboard.controller');

const router = Router();

router.route('/').get(dashboardController.instructorDashboard);

module.exports = router;
